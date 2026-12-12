from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session
from typing import List, Optional
import os
from ..database import get_db
from ..models.settings import AppSettings
from ..services.backup_service import (
    create_backup,
    get_backups_list,
    restore_backup,
    delete_backup,
    get_database_info,
    get_backup_settings,
    save_backup_settings,
    _get_backup_path
)

router = APIRouter(prefix="/backup", tags=["backup"])

@router.get("/info")
def get_db_info(db: Session = Depends(get_db)):
    return get_database_info(db)

@router.get("/list")
def list_backups(db: Session = Depends(get_db)):
    return get_backups_list(db)

@router.post("/create")
def create_new_backup(db: Session = Depends(get_db)):
    result = create_backup(db, manual=True)
    if not result["success"]:
        raise HTTPException(status_code=500, detail=result.get("error", "Backup failed"))
    return result

@router.post("/restore/{filename}")
def restore_backup_file(filename: str, db: Session = Depends(get_db)):
    result = restore_backup(filename, db)
    if not result["success"]:
        raise HTTPException(status_code=500, detail=result.get("error", "Restore failed"))
    return result

@router.delete("/{filename}")
def delete_backup_file(filename: str, db: Session = Depends(get_db)):
    result = delete_backup(filename, db)
    if not result["success"]:
        raise HTTPException(status_code=404, detail=result.get("error", "File not found"))
    return result

@router.get("/download/{filename}")
def download_backup(filename: str, db: Session = Depends(get_db)):
    settings = get_backup_settings(db)
    backup_path = _get_backup_path(settings)
    if not os.path.exists(backup_path):
        raise HTTPException(status_code=404, detail="Backup file not found")
    return FileResponse(backup_path, filename=filename, media_type="application/zip")

@router.get("/settings")
def get_backup_settings_api(db: Session = Depends(get_db)):
    return get_backup_settings(db)

@router.put("/settings")
def update_backup_settings(settings: dict, db: Session = Depends(get_db)):
    save_backup_settings(
        db,
        auto_backup_enabled=settings.get("auto_backup_enabled"),
        auto_backup_frequency=settings.get("auto_backup_frequency"),
        auto_backup_retention=settings.get("auto_backup_retention"),
        backup_path=settings.get("backup_path")
    )
    return {"status": "saved"}
