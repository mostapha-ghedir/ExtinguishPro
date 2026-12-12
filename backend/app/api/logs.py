from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from ..database import get_db
from ..models.notification_logs import NotificationLog

router = APIRouter()

@router.get("/logs")
def get_logs(notification_id: int = None, page: int = 1, size: int = 25, db: Session = Depends(get_db)):
    q = db.query(NotificationLog).order_by(NotificationLog.created_at.desc())
    if notification_id is not None:
        q = q.filter(NotificationLog.notification_id == notification_id)
    total = q.count()
    total_pages = max(1, (total + size - 1) // size)
    page = min(page, total_pages)
    skip = (page - 1) * size
    logs = q.offset(skip).limit(size).all()
    return {
        "items": [{
            "id": log.id,
            "notification_id": log.notification_id,
            "attempt_number": log.attempt_number,
            "provider": log.provider,
            "phone_number": log.phone_number,
            "status_before": log.status_before,
            "status_after": log.status_after,
            "success": log.success,
            "error_message": log.error_message,
            "api_response": log.api_response,
            "created_at": log.created_at.isoformat() if log.created_at else None
        } for log in logs],
        "total": total,
        "page": page,
        "size": size,
        "total_pages": total_pages
    }
