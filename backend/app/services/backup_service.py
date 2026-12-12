import os
import shutil
import json
import zipfile
from datetime import datetime
from sqlalchemy.orm import Session
from ..models.settings import AppSettings
from ..config import BACKUPS_DIR


DEFAULT_BACKUP_FILENAME = "fireforce_backup.zip"
os.makedirs(BACKUPS_DIR, exist_ok=True)


def _get_backup_path(settings: dict) -> str:
    backup_path = settings.get("backup_path")
    if backup_path:
        backup_path = os.path.abspath(backup_path)
        if os.path.isdir(backup_path):
            backup_path = os.path.join(backup_path, DEFAULT_BACKUP_FILENAME)
        elif not backup_path.lower().endswith('.zip'):
            backup_path = backup_path + '.zip'
        return backup_path
    return os.path.join(BACKUPS_DIR, DEFAULT_BACKUP_FILENAME)


def get_backup_settings(db: Session) -> dict:
    settings = {s.setting_key: s.setting_value for s in db.query(AppSettings).all()}
    backup_path = settings.get("backup_path")
    if not backup_path:
        backup_path = os.path.join(BACKUPS_DIR, DEFAULT_BACKUP_FILENAME)
    return {
        "auto_backup_enabled": settings.get("auto_backup_enabled", "false") == "true",
        "auto_backup_frequency": settings.get("auto_backup_frequency", "daily"),
        "auto_backup_retention": int(settings.get("auto_backup_retention", "1")),
        "backup_path": _get_backup_path({"backup_path": backup_path}),
        "last_backup_at": settings.get("last_backup_at"),
        "last_backup_size": settings.get("last_backup_size"),
    }


def save_backup_settings(db: Session, **kwargs):
    for key, value in kwargs.items():
        if value is not None:
            if isinstance(value, bool):
                stored = "true" if value else "false"
            else:
                stored = str(value)
            existing = db.query(AppSettings).filter(AppSettings.setting_key == key).first()
            if existing:
                existing.setting_value = stored
            else:
                db.add(AppSettings(setting_key=key, setting_value=stored))
    db.commit()


def _write_backup_zip(backup_path: str) -> int:
    """The slow part of a backup: zip the DB file + uploads folder to disk.

    Deliberately takes no DB session - it's pure file I/O so it can be
    safely off-loaded to a worker thread (see create_backup_async below)
    without touching a SQLAlchemy session from the wrong thread.
    """
    from ..database import DATABASE_PATH
    os.makedirs(os.path.dirname(backup_path), exist_ok=True)

    # قاعدة البيانات تعمل بنمط WAL: كثير من البيانات الحديثة تبقى في ملف app.db-wal ولا توجد في app.db.
    # نسخ app.db وحده كان ينتج نسخة ناقصة/قديمة! لذلك نأخذ لقطة متسقة عبر واجهة النسخ في SQLite.
    import sqlite3, tempfile
    snap = None
    if os.path.exists(DATABASE_PATH):
        fd, snap = tempfile.mkstemp(suffix=".db")
        os.close(fd)
        src = sqlite3.connect(DATABASE_PATH, timeout=30)
        dst = sqlite3.connect(snap)
        try:
            src.backup(dst)
        finally:
            dst.close()
            src.close()

    with zipfile.ZipFile(backup_path, 'w', zipfile.ZIP_DEFLATED) as zf:
        if snap:
            zf.write(snap, arcname="app.db")

        uploads_dir = os.path.join(os.path.dirname(DATABASE_PATH), "..", "uploads")
        uploads_dir = os.path.abspath(uploads_dir)
        if os.path.exists(uploads_dir):
            for root, dirs, files in os.walk(uploads_dir):
                for file in files:
                    file_path = os.path.join(root, file)
                    arcname = os.path.relpath(file_path, uploads_dir)
                    zf.write(file_path, arcname=f"uploads/{arcname}")
    if snap:
        try:
            os.remove(snap)
        except OSError:
            pass

    return os.path.getsize(backup_path)


def create_backup(db: Session, manual: bool = False) -> dict:
    settings = get_backup_settings(db)
    backup_path = _get_backup_path(settings)

    try:
        backup_size = _write_backup_zip(backup_path)
        created_at = datetime.now().isoformat()
        backup_filename = os.path.basename(backup_path)

        save_backup_settings(db, last_backup_at=created_at, last_backup_size=str(backup_size))

        return {
            "success": True,
            "filename": backup_filename,
            "path": backup_path,
            "size": backup_size,
            "created_at": created_at,
            "manual": manual
        }
    except Exception as e:
        return {"success": False, "error": str(e)}


async def create_backup_async(db: Session, manual: bool = False) -> dict:
    """Same as create_backup(), but for use from an `async def` context
    (e.g. the background auto-backup task) where blocking the whole
    FastAPI event loop for the duration of the zip would freeze every
    other request the app is handling.

    The DB reads/writes (fast) stay on the calling thread/session; only
    the slow zip-file I/O is off-loaded to a worker thread.
    """
    import asyncio
    settings = get_backup_settings(db)
    backup_path = _get_backup_path(settings)

    try:
        backup_size = await asyncio.to_thread(_write_backup_zip, backup_path)
        created_at = datetime.now().isoformat()
        backup_filename = os.path.basename(backup_path)

        save_backup_settings(db, last_backup_at=created_at, last_backup_size=str(backup_size))

        return {
            "success": True,
            "filename": backup_filename,
            "path": backup_path,
            "size": backup_size,
            "created_at": created_at,
            "manual": manual
        }
    except Exception as e:
        return {"success": False, "error": str(e)}


def get_backups_list(db: Session) -> list:
    try:
        s = get_backup_settings(db)
        backup_path = _get_backup_path(s)
        if os.path.exists(backup_path):
            stat = os.stat(backup_path)
            return [{
                "filename": os.path.basename(backup_path),
                "size": stat.st_size,
                "created_at": datetime.fromtimestamp(stat.st_mtime).isoformat(),
                "path": backup_path
            }]
    except Exception:
        pass
    return []


def restore_backup(filename: str, db: Session) -> dict:
    settings = get_backup_settings(db)
    backup_path = _get_backup_path(settings)
    if os.path.basename(backup_path) != filename and not os.path.exists(os.path.join(os.path.dirname(backup_path), filename)):
        backup_path = os.path.join(BACKUPS_DIR, filename)
    if not os.path.exists(backup_path):
        return {"success": False, "error": "Backup file not found"}

    from ..database import DATABASE_PATH

    try:
        import sqlite3, tempfile
        with zipfile.ZipFile(backup_path, 'r') as zf:
            if "app.db" in zf.namelist():
                # لا نكتب فوق ملف القاعدة وهي مفتوحة (يفسد WAL/SHM). نستعيد عبر واجهة النسخ في SQLite داخل القاعدة الحية.
                tmpdir = tempfile.mkdtemp()
                extracted = zf.extract("app.db", tmpdir)
                # فحص سلامة الملف قبل أي استبدال
                chk = sqlite3.connect(extracted)
                try:
                    ok = chk.execute("PRAGMA integrity_check").fetchone()[0]
                finally:
                    chk.close()
                if ok != "ok":
                    return {"success": False, "error": "ملف النسخة الاحتياطية تالف: " + str(ok)}
                src = sqlite3.connect(extracted)
                dst = sqlite3.connect(DATABASE_PATH, timeout=60)
                try:
                    src.backup(dst)
                finally:
                    dst.close()
                    src.close()
                try:
                    from ..database import engine
                    engine.dispose()
                except Exception:
                    pass

            uploads_dir = os.path.abspath(os.path.join(os.path.dirname(DATABASE_PATH), "..", "uploads"))
            for member in zf.namelist():
                if member.startswith("uploads/"):
                    zf.extract(member, uploads_dir)

        return {"success": True, "message": f"Backup {filename} restored successfully"}
    except Exception as e:
        return {"success": False, "error": str(e)}


def delete_backup(filename: str, db: Session) -> dict:
    try:
        s = get_backup_settings(db)
        backup_path = _get_backup_path(s)
        if os.path.basename(backup_path) != filename:
            backup_path = os.path.join(BACKUPS_DIR, filename)
        if not os.path.exists(backup_path):
            return {"success": False, "error": "Backup file not found"}

        os.remove(backup_path)
        return {"success": True, "message": f"Backup {filename} deleted"}
    except Exception as e:
        return {"success": False, "error": str(e)}


def get_database_info(db: Session) -> dict:
    from ..database import DATABASE_PATH, engine

    info = {
        "filename": os.path.basename(DATABASE_PATH),
        "path": DATABASE_PATH,
        "exists": os.path.exists(DATABASE_PATH),
        "size_bytes": 0,
        "size_mb": 0,
        "last_backup_at": None,
        "backup_count": 0
    }

    if os.path.exists(DATABASE_PATH):
        size = os.path.getsize(DATABASE_PATH)
        info["size_bytes"] = size
        info["size_mb"] = round(size / (1024 * 1024), 2)

    settings = get_backup_settings(db)
    info["last_backup_at"] = settings.get("last_backup_at")
    info["last_backup_size"] = settings.get("last_backup_size")
    info["backup_path"] = settings.get("backup_path")

    backups = get_backups_list(db)
    info["backup_count"] = len(backups)
    if backups:
        info["latest_backup"] = backups[0]["created_at"]

    return info
