import asyncio
from datetime import datetime, timedelta
from sqlalchemy.orm import Session
from ..database import get_db
from ..models.service_records import ServiceRecord
from ..models.notifications import Notification
from ..models.settings import AppSettings
from ..models.customers import Customer
from ..models.notification_logs import NotificationLog
from .event_logger import log_event

REMINDER_WINDOW_DAYS = 7


def get_settings_dict(db: Session) -> dict:
    settings = db.query(AppSettings).all()
    return {s.setting_key: s.setting_value for s in settings}


def generate_reminders_sync():
    """Generate reminder notifications for service records with upcoming dates.

    Logic:
       1. Find all service records whose next_service_date is within REMINDER_WINDOW_DAYS.
       2. For each record, check if a notification already exists:
          - pending/scheduled/processing → skip
          - sent with sent_at <= next_service_date → skip (already sent for this cycle)
          - no notification → create new pending notification
    """
    db = next(get_db())
    try:
        now = datetime.now()
        reminder_window = now + timedelta(days=REMINDER_WINDOW_DAYS)
        settings = get_settings_dict(db)

        service_records = db.query(ServiceRecord).filter(
            ServiceRecord.next_service_date <= reminder_window.date(),
            ServiceRecord.reminder_status.notin_(["sent", "completed"])
        ).all()

        created = 0
        skipped = 0
        reactivated = 0

        for record in service_records:
            existing = db.query(Notification).filter(
                Notification.service_record_id == record.id,
                Notification.status.in_(["pending", "scheduled", "processing"])
            ).first()

            if existing:
                skipped += 1
                continue

            customer = db.query(Customer).filter(Customer.id == record.customer_id).first()
            if not customer or not customer.phone:
                skipped += 1
                continue

            template = settings.get("default_reminder_template",
                "تذكير: صيانة {service_type} للعميل {customer_name} بتاريخ {date}")

            message = template.format(
                customer_name=customer.full_name or "",
                date=record.next_service_date.isoformat() if record.next_service_date else "",
                service_type="فحص" if record.service_type == "INSPECTION" else "إعادة شحن"
            )

            notification = Notification(
                customer_id=record.customer_id,
                service_record_id=record.id,
                phone_number=customer.phone,
                title="تذكير صيانة",
                message=message,
                status="pending",
                retry_count=0,
                max_retries=int(settings.get("retry_max_attempts", "3")),
                provider=settings.get("default_provider", "sms_gateway"),
                scheduled_at=None
            )
            db.add(notification)
            db.flush()
            db.refresh(notification)

            record.reminder_status = "pending"

            log_entry = NotificationLog(
                notification_id=notification.id,
                attempt_number=0,
                provider=notification.provider,
                phone_number=notification.phone_number,
                status_before=None,
                status_after="pending",
                success=True,
                error_message=None,
                api_response="Reminder auto-generated",
                created_at=datetime.now()
            )
            db.add(log_entry)
            created += 1

        if created > 0:
            db.commit()

        log_event(db, "notifications", "reminders_generated",
                  f"تم إنشاء {created} إشعار تذكير صيانة",
                  metadata={"created": created, "skipped": skipped, "total_checked": len(service_records)})

        return {"created": created, "reactivated": reactivated, "skipped": skipped, "total_checked": len(service_records)}
    finally:
        db.close()

async def generate_reminders():
    """Async wrapper for generate_reminders_sync"""
    loop = asyncio.get_running_loop()
    return await loop.run_in_executor(None, generate_reminders_sync)