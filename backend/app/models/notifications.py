from datetime import datetime
from sqlalchemy import Column, Integer, String, DateTime, ForeignKey, Text, Boolean, Index
from ..database import Base

class Notification(Base):
    __tablename__ = "notifications"

    id = Column(Integer, primary_key=True, autoincrement=True)
    customer_id = Column(Integer, ForeignKey("customers.id"), nullable=True)
    service_record_id = Column(Integer, ForeignKey("service_records.id"), nullable=True)
    phone_number = Column(String(50), nullable=True)
    title = Column(String(255), nullable=True)
    message = Column(Text, nullable=False)
    status = Column(String(20), default="pending")  # pending, sending, sent, confirmed, failed, manual_required, manual_sent, scheduled
    retry_count = Column(Integer, default=0)
    max_retries = Column(Integer, default=3)
    provider = Column(String(50), default="sms_gateway")  # sms_gateway only
    provider_message_id = Column(String(255), nullable=True)
    scheduled_at = Column(DateTime, nullable=True)
    sent_at = Column(DateTime, nullable=True)
    failed_at = Column(DateTime, nullable=True)
    last_error = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.now)
    confirmed_at = Column(DateTime, nullable=True)
    confirmation_status = Column(String(20), nullable=True)  # delivered, read, failed
    confirmation_provider = Column(String(50), nullable=True)
    
    __table_args__ = (
        Index("ix_notifications_status", "status"),
        Index("ix_notifications_service_record_id", "service_record_id"),
        Index("ix_notifications_scheduled_at", "scheduled_at"),
        Index("ix_notifications_sent_at", "sent_at"),
        Index("ix_notifications_created_at", "created_at"),
    )
    
    class Config:
        from_attributes = True

    def __repr__(self):
        return f"<Notification(id={self.id}, provider='{self.provider}', status='{self.status}')>"