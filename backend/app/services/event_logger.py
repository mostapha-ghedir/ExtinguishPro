from datetime import datetime
from sqlalchemy import Column, Integer, String, Text, DateTime, ForeignKey
from sqlalchemy.orm import Session
from ..models.event_logs import EventLog


def log_event(db: Session, category: str, event_type: str, message: str, metadata: dict = None, related_id: int = None, commit: bool = True):
    event = EventLog(
        category=category,
        event_type=event_type,
        message=message,
        event_metadata=str(metadata) if metadata else None,
        related_id=related_id,
        timestamp=datetime.now()
    )
    db.add(event)
    if commit:
        db.commit()
    else:
        db.flush()
