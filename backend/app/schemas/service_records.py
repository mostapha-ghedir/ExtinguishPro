from datetime import date, datetime
from pydantic import BaseModel
from typing import Optional

class ServiceRecordBase(BaseModel):
    customer_id: int
    operation_id: Optional[int] = None
    service_type: str
    service_date: Optional[date] = None
    next_service_date: Optional[date] = None
    notes: Optional[str] = None
    reminder_status: Optional[str] = "pending"

class ServiceRecordCreate(ServiceRecordBase):
    pass

class ServiceRecordResponse(ServiceRecordBase):
    id: int
    created_at: datetime
    customer_name: Optional[str] = None

    class Config:
        from_attributes = True