from datetime import datetime
from sqlalchemy import Column, Integer, String, DateTime, Date, ForeignKey
from ..database import Base

class ServiceRecord(Base):
    __tablename__ = "service_records"

    id = Column(Integer, primary_key=True, autoincrement=True)
    customer_id = Column(Integer, ForeignKey("customers.id"), nullable=False)
    operation_id = Column(Integer, ForeignKey("operations.id"))
    service_type = Column(String(20))
    service_date = Column(Date, default=datetime.now)
    next_service_date = Column(Date)
    notes = Column(String(500))
    reminder_status = Column(String(20), default="pending")
    created_at = Column(DateTime, default=datetime.now)