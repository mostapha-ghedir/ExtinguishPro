from datetime import datetime
from pydantic import BaseModel
from typing import Optional, List

class NotificationBase(BaseModel):
    customer_id: Optional[int] = None
    service_record_id: Optional[int] = None
    phone_number: Optional[str] = None
    title: Optional[str] = None
    message: str
    status: Optional[str] = "pending"
    retry_count: Optional[int] = 0
    max_retries: Optional[int] = 3
    provider: Optional[str] = "sms_gateway"

class NotificationCreate(NotificationBase):
    pass

class NotificationUpdate(BaseModel):
    status: Optional[str] = None
    retry_count: Optional[int] = None
    last_error: Optional[str] = None

class NotificationResponse(NotificationBase):
    id: int
    provider: Optional[str] = "sms_gateway"
    scheduled_at: Optional[datetime] = None
    sent_at: Optional[datetime] = None
    failed_at: Optional[datetime] = None
    last_error: Optional[str] = None
    created_at: datetime
    confirmed_at: Optional[datetime] = None
    confirmation_status: Optional[str] = None
    confirmation_provider: Optional[str] = None
    customer_name: Optional[str] = None
    service_type: Optional[str] = None
    service_date: Optional[str] = None
    last_attempt_at: Optional[datetime] = None
    record_status: Optional[str] = None
    next_service_date: Optional[str] = None

    class Config:
        from_attributes = True

class ManualSendRequest(BaseModel):
    phone_number: str
    message: str
    provider: str = "sms_gateway"  # sms_gateway only
    customer_id: Optional[int] = None
    scheduled_at: Optional[datetime] = None

class ResendRequest(BaseModel):
    api_key: str
    sender_phone: str
    recipient_phone: str
    message: Optional[str] = None  # defaults to the notification's message
    server_url: Optional[str] = None  # defaults to http://localhost:8080

class SendAllRequest(BaseModel):
    providers: Optional[List[str]] = None  # None => all enabled providers

class ConfirmDeliveryRequest(BaseModel):
    notification_id: int
    confirmation_status: str
    confirmation_provider: Optional[str] = None

class SettingsResponse(BaseModel):
    sms_api_key: Optional[str] = None
    sms_phone_number: Optional[str] = None
    sms_server_url: Optional[str] = None
    sms_enabled: bool = True
    default_provider: str = "sms_gateway"
    sms_gateway_url: Optional[str] = None
    sms_gateway_username: Optional[str] = None
    sms_gateway_password: Optional[str] = None
    # ---- إعدادات المحل (للطباعة على الفاتورة) ----
    shop_name: Optional[str] = None
    shop_owner: Optional[str] = None
    shop_activity: Optional[str] = None
    shop_address: Optional[str] = None
    shop_commercial_register: Optional[str] = None
    shop_tax_number: Optional[str] = None
    shop_statistical_number: Optional[str] = None
    shop_bank_account: Optional[str] = None
    default_reminder_template: Optional[str] = None
    reminder_delay_months: int = 6
    notification_lead_days: int = 10
    delay_between_messages_seconds: int = 7
    max_messages_per_hour: int = 30
    max_messages_per_day: int = 200
    retry_enabled: bool = True
    retry_max_attempts: int = 3
    retry_delay_minutes: int = 5
    auto_backup_enabled: bool = False
    auto_backup_frequency: str = "daily"
    auto_backup_retention: int = 20
    backup_path: Optional[str] = None

class TestSMSRequest(BaseModel):
    phone_number: str
    message: str
    provider: Optional[str] = None