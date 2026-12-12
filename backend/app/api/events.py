from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response
from sqlalchemy.orm import Session
from sqlalchemy import or_
from datetime import datetime, timedelta
from typing import Optional, List
from ..database import get_db
from ..models.event_logs import EventLog

router = APIRouter()

# أحداث تقنية (إرسال جماعي، توليد تلقائي...) تُخفى افتراضياً لأنها تملأ السجل بضجيج لا يهم صاحب المحل
TECHNICAL_TYPES = [
    "send_all_started", "send_all_completed", "reminders_generated", "maintenance_notifications_generated",
    "send_pending_confirmation", "retry_failed", "send_failed_retry", "backup_scheduled",
]


def _apply_filters(query, category, event_type, search, start_date, end_date, include_technical):
    if category:
        query = query.filter(EventLog.category == category)
    if event_type:
        query = query.filter(EventLog.event_type == event_type)
    if search:
        query = query.filter(EventLog.message.ilike(f"%{search}%"))
    if not include_technical and not event_type:
        query = query.filter(EventLog.event_type.notin_(TECHNICAL_TYPES))
    if start_date:
        try:
            query = query.filter(EventLog.timestamp >= datetime.fromisoformat(start_date))
        except ValueError:
            pass
    if end_date:
        try:
            ed = datetime.fromisoformat(end_date)
            if len(end_date) <= 10:  # تاريخ بدون ساعة → نهاية ذلك اليوم
                ed = ed + timedelta(days=1) - timedelta(seconds=1)
            query = query.filter(EventLog.timestamp <= ed)
        except ValueError:
            pass
    return query


@router.get("/events/categories")
def event_categories(search: Optional[str] = None, start_date: Optional[str] = None, end_date: Optional[str] = None,
                     include_technical: bool = False, db: Session = Depends(get_db)):
    """عدد الأحداث لكل تصنيف (لأزرار التصفية) ضمن نفس الفترة والبحث."""
    from sqlalchemy import func
    q = _apply_filters(db.query(EventLog.category, func.count(EventLog.id)), None, None, search, start_date, end_date, include_technical)
    return {k or "other": v for k, v in q.group_by(EventLog.category).all()}

@router.get("/events")
def get_events(
    category: Optional[str] = None,
    event_type: Optional[str] = None,
    search: Optional[str] = None,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    page: int = 1,
    size: int = 25,
    include_technical: bool = False,
    db: Session = Depends(get_db)
):
    query = _apply_filters(db.query(EventLog), category, event_type, search, start_date, end_date, include_technical)

    total = query.count()
    total_pages = max(1, (total + size - 1) // size)
    page = max(1, min(page, total_pages))
    skip = (page - 1) * size
    events = query.order_by(EventLog.timestamp.desc(), EventLog.id.desc()).offset(skip).limit(size).all()

    return {
        "items": [{
            "id": e.id,
            "timestamp": e.timestamp.isoformat() if e.timestamp else None,
            "category": e.category,
            "event_type": e.event_type,
            "message": e.message,
            "metadata": e.event_metadata
        } for e in events],
        "total": total,
        "page": page,
        "size": size,
        "total_pages": total_pages
    }


@router.get("/events/export")
def export_events_csv(
    category: Optional[str] = None,
    event_type: Optional[str] = None,
    search: Optional[str] = None,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    include_technical: bool = False,
    db: Session = Depends(get_db)
):
    query = _apply_filters(db.query(EventLog), category, event_type, search, start_date, end_date, include_technical)
    events = query.order_by(EventLog.timestamp.desc(), EventLog.id.desc()).limit(50000).all()
    q = lambda v: '"' + str(v if v is not None else "").replace('"', '""') + '"'
    lines = ["التاريخ,التصنيف,الوصف"]
    for e in events:
        ts = e.timestamp.strftime("%Y-%m-%d %H:%M") if e.timestamp else ""
        lines.append(",".join([q(ts), q(e.category), q(e.message)]))
    content = "\ufeff" + "\r\n".join(lines)  # BOM ليفتح Excel العربية بشكل صحيح
    return Response(content=content, media_type="text/csv; charset=utf-8", headers={
        "Content-Disposition": f"attachment; filename=events_{datetime.now().strftime('%Y%m%d_%H%M')}.csv"
    })
