from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from .database import init_db, get_db
from .api.customers import router as customers_router
from .api.products import router as products_router
from .api.notifications import router as notifications_router
from .api.operations import router as operations_router
from .api.service_records import router as service_records_router
from .api.logs import router as logs_router
from .api.events import router as events_router
from .api.backup import router as backup_router
from .api.expenses import router as expenses_router
from .api.finance import router as finance_router
from .services.reminder_generator import generate_reminders
from .services.notification_providers import close_session
from .services.backup_service import create_backup_async, get_backup_settings
from .config import UPLOADS_DIR
import os
import asyncio
import logging
from datetime import datetime, timedelta

logger = logging.getLogger("uvicorn.error")

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ─── أداء: إعادة كتابة المسار بدل تحويل 307 ───
# الواجهة تطلب /customers?... بدون "/" فكان الخادم يرد بتحويل 307 ثم يُعاد الطلب → كل طلب يصبح طلبين.
# فقط المسارات التي لها route على "/" (events و logs معرّفة بدون "/" فلا نلمسها)
_COLLECTIONS = {"/customers", "/products", "/operations", "/service-records", "/notifications", "/expenses"}

import time as _time
from .config import LOGS_DIR as _LOGS_DIR  # noqa: E402
_slow_log_path = os.path.join(str(_LOGS_DIR), "slow_requests.log")


class _PerfMiddleware:
    """ASGI middleware: يصحح المسار ويسجّل الطلبات البطيئة (أكثر من 500ms) في ملف للتشخيص."""
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope.get("type") != "http":
            return await self.app(scope, receive, send)
        path = scope.get("path", "")
        if path in _COLLECTIONS:
            scope = dict(scope)
            scope["path"] = path + "/"
            scope["raw_path"] = (path + "/").encode()
        t0 = _time.perf_counter()
        try:
            return await self.app(scope, receive, send)
        finally:
            ms = (_time.perf_counter() - t0) * 1000
            if ms > 500:
                try:
                    os.makedirs(os.path.dirname(_slow_log_path), exist_ok=True)
                    with open(_slow_log_path, "a", encoding="utf-8") as f:
                        f.write(f"{datetime.now().isoformat(timespec='seconds')} {scope.get('method')} {path}?{scope.get('query_string', b'').decode(errors='ignore')} {ms:.0f}ms\n")
                except Exception:
                    pass


app.add_middleware(_PerfMiddleware)

os.makedirs(UPLOADS_DIR, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=str(UPLOADS_DIR)), name="uploads")

app.include_router(customers_router)
app.include_router(products_router)
app.include_router(notifications_router)
app.include_router(operations_router)
app.include_router(service_records_router)
app.include_router(logs_router)
app.include_router(events_router)
app.include_router(backup_router)
app.include_router(expenses_router)
app.include_router(finance_router)

# Global shutdown event
shutdown_event = asyncio.Event()

async def sms_queue_worker():
    while not shutdown_event.is_set():
        try:
            pass
        except Exception as e:
            logger.error(f"[Reminder Generator] Error: {e}", exc_info=True)
        try:
            await asyncio.wait_for(shutdown_event.wait(), timeout=60)
            break
        except asyncio.TimeoutError:
            continue

async def auto_backup_worker():
    while not shutdown_event.is_set():
        try:
            db = next(get_db())
            try:
                settings = get_backup_settings(db)
                if settings.get("auto_backup_enabled") and settings.get("auto_backup_frequency") != "on_exit":
                    frequency = settings.get("auto_backup_frequency", "daily")
                    interval = timedelta(days=7) if frequency == "weekly" else timedelta(days=1)
                    last_backup_at = settings.get("last_backup_at")
                    due = True
                    if last_backup_at:
                        try:
                            last_dt = datetime.fromisoformat(last_backup_at)
                            due = (datetime.now() - last_dt) >= interval
                        except ValueError:
                            due = True
                    if due:
                        # PERFORMANCE: this used to call the blocking create_backup()
                        # directly on the event loop, freezing every API request
                        # (and therefore the whole UI) for as long as zipping the
                        # database + uploads folder took - easily 30-90+ seconds.
                        # create_backup_async() offloads the slow zip step to a
                        # worker thread so the app stays responsive while it runs.
                        await create_backup_async(db, manual=False)
            finally:
                db.close()
        except Exception as e:
            logger.error(f"[Auto Backup] Error: {e}", exc_info=True)
        try:
            # Check hourly whether a backup is due, instead of only once every
            # 24h - this lets the "daily"/"weekly" interval above actually be
            # respected instead of drifting to "once per app restart".
            await asyncio.wait_for(shutdown_event.wait(), timeout=60 * 60)
            break
        except asyncio.TimeoutError:
            continue

@app.on_event("startup")
def on_startup():
    init_db()
    asyncio.create_task(sms_queue_worker())
    asyncio.create_task(auto_backup_worker())

@app.on_event("shutdown")
async def on_shutdown():
    logger.info("[Shutdown] Starting graceful shutdown")
    shutdown_event.set()
    await close_session()
    try:
        db = next(get_db())
        try:
            settings = get_backup_settings(db)
            if settings.get("auto_backup_enabled") and settings.get("auto_backup_frequency") == "on_exit":
                await create_backup_async(db, manual=False)
        finally:
            db.close()
    except Exception as e:
        logger.error(f"[Auto Backup on Exit] Error: {e}", exc_info=True)
    logger.info("[Shutdown] Graceful shutdown complete")

@app.get("/")
def root():
    return {"message": "FireForce API"}

@app.get("/ping-logs")
def ping_logs():
    return {"pong": True, "file": __file__, "cwd": __import__('os').getcwd()}

@app.post("/shutdown")
def shutdown_backend():
    logger.info("[Shutdown] Shutdown requested via API")
    import threading
    def shutdown():
        import time
        time.sleep(1)
        os._exit(0)
    threading.Thread(target=shutdown, daemon=True).start()
    return {"status": "shutting_down"}
