from datetime import datetime
from sqlalchemy import Column, Integer, String, DateTime, ForeignKey, Text, Boolean
from ..database import Base

class NotificationLog(Base):
    __tablename__ = "notification_logs"

    id = Column(Integer, primary_key=True, autoincrement=True)
    notification_id = Column(Integer, ForeignKey("notifications.id"), nullable=False)
    attempt_number = Column(Integer, default=1)
    provider = Column(String(50), nullable=True)
    phone_number = Column(String(50), nullable=True)
    status_before = Column(String(20), nullable=True)
    status_after = Column(String(20), nullable=True)
    success = Column(Boolean, default=False)
    error_message = Column(Text, nullable=True)
    api_response = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.now)