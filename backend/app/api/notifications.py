from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import text, or_
from datetime import datetime, timedelta
from typing import List, Optional
from ..database import get_db
from ..models.notifications import Notification
from ..models.notification_logs import NotificationLog
from ..models.customers import Customer
from ..models.settings import AppSettings
from ..models.service_records import ServiceRecord
from ..schemas.notifications import NotificationResponse, NotificationUpdate, SettingsResponse, TestSMSRequest, ManualSendRequest, ResendRequest, SendAllRequest, ConfirmDeliveryRequest, NotificationCreate
from ..services.event_logger import log_event
from ..services.backup_service import get_backup_settings
from ..services.sms_provider import _log_attempt

router = APIRouter(prefix="/notifications", tags=["notifications"])


def _enrich_notification(db: Session, notification: Notification) -> dict:
    customer_name = db.query(Customer.full_name).filter(Customer.id == notification.customer_id).scalar() if notification.customer_id else None

    service_type = None
    service_date = None
    if notification.service_record_id:
        record = db.query(ServiceRecord).filter(ServiceRecord.id == notification.service_record_id).first()
        if record:
            service_type = record.service_type
            service_date = record.service_date.isoformat() if record.service_date else None

    last_log = db.query(NotificationLog).filter(
        NotificationLog.notification_id == notification.id
    ).order_by(NotificationLog.created_at.desc()).first()
    last_attempt_at = last_log.created_at if last_log else None

    return {
        "customer_name": customer_name,
        "service_type": service_type,
        "service_date": service_date,
        "last_attempt_at": last_attempt_at,
    }

@router.get("/settings", response_model=SettingsResponse)
def get_settings(db: Session = Depends(get_db)):
    settings = {s.setting_key: s.setting_value for s in db.query(AppSettings).all()}
    backup_settings = get_backup_settings(db)
    return SettingsResponse(
        sms_api_key=settings.get("sms_api_key"),
        sms_phone_number=settings.get("sms_phone_number"),
        sms_server_url=settings.get("sms_server_url", "http://localhost:8080"),
        sms_enabled=settings.get("sms_enabled", "true") == "true",
        default_provider=settings.get("default_provider", "sms_gateway"),
        sms_gateway_url=settings.get("sms_gateway_url"),
        sms_gateway_username=settings.get("sms_gateway_username"),
        sms_gateway_password=settings.get("sms_gateway_password"),
        # إعدادات المحل
        shop_name=settings.get("shop_name"),
        shop_owner=settings.get("shop_owner"),
        shop_activity=settings.get("shop_activity"),
        shop_address=settings.get("shop_address"),
        shop_commercial_register=settings.get("shop_commercial_register"),
        shop_tax_number=settings.get("shop_tax_number"),
        shop_statistical_number=settings.get("shop_statistical_number"),
        shop_bank_account=settings.get("shop_bank_account"),
        default_reminder_template=settings.get("default_reminder_template"),
        reminder_delay_months=int(settings.get("reminder_delay_months", "6")),
        notification_lead_days=int(settings.get("notification_lead_days", "10")),
        delay_between_messages_seconds=int(settings.get("delay_between_messages_seconds", "7")),
        max_messages_per_hour=int(settings.get("max_messages_per_hour", "30")),
        max_messages_per_day=int(settings.get("max_messages_per_day", "200")),
        retry_enabled=settings.get("retry_enabled", "true") == "true",
        retry_max_attempts=int(settings.get("retry_max_attempts", "3")),
        retry_delay_minutes=int(settings.get("retry_delay_minutes", "5")),
        auto_backup_enabled=backup_settings.get("auto_backup_enabled", False),
        auto_backup_frequency=backup_settings.get("auto_backup_frequency", "daily"),
        auto_backup_retention=backup_settings.get("auto_backup_retention", 20),
        backup_path=backup_settings.get("backup_path")
    )

@router.put("/settings")
def update_settings(settings: SettingsResponse, db: Session = Depends(get_db)):
    for key, value in settings.model_dump(exclude_unset=True).items():
        if value is not None:
            if isinstance(value, bool):
                stored_value = "true" if value else "false"
            elif not isinstance(value, str):
                stored_value = str(value)
            else:
                stored_value = value
            existing = db.query(AppSettings).filter(AppSettings.setting_key == key).first()
            if existing:
                existing.setting_value = stored_value
            else:
                db.add(AppSettings(setting_key=key, setting_value=stored_value))
    db.commit()
    log_event(db, "settings", "settings_updated",
              "تم تحديث إعدادات النظام",
              metadata={k: str(v) for k, v in settings.model_dump(exclude_unset=True).items() if v is not None})
    return {"status": "saved"}

@router.put("/backup-settings")
def update_backup_settings(settings: dict, db: Session = Depends(get_db)):
    from ..services.backup_service import save_backup_settings
    save_backup_settings(
        db,
        auto_backup_enabled=settings.get("auto_backup_enabled"),
        auto_backup_frequency=settings.get("auto_backup_frequency"),
        auto_backup_retention=settings.get("auto_backup_retention")
    )
    return {"status": "saved"}

@router.get("/queue", response_model=dict)
def get_eligible_notifications(page: int = 1, size: int = 25, db: Session = Depends(get_db)):
    from datetime import timedelta, datetime
    from ..models.service_records import ServiceRecord
    
    now = datetime.now()
    reminder_window = now + timedelta(days=7)
    
    due_scheduled = db.query(Notification).filter(
        Notification.status == "scheduled",
        Notification.scheduled_at <= now
    ).all()
    for n in due_scheduled:
        n.status = "pending"
        n.scheduled_at = None
        n.last_error = None
    if due_scheduled:
        db.commit()
    
    eligible_service_ids = db.query(ServiceRecord.id).filter(
        ServiceRecord.next_service_date <= reminder_window,
        ServiceRecord.reminder_status.in_(["pending", "scheduled"])
    ).all()
    eligible_ids = {r[0] for r in eligible_service_ids}
    
    skip = (page - 1) * size
    
    records_query = db.query(Notification).filter(
        Notification.status.in_(["pending", "failed", "manual_required"])
    )
    
    all_filtered = []
    for r in records_query.all():
        if r.scheduled_at and r.scheduled_at > reminder_window:
            continue
        if r.service_record_id and r.service_record_id not in eligible_ids:
            continue
        all_filtered.append(r)
    
    paginated = all_filtered[skip:skip + size]
    
    customer_ids = {r.customer_id for r in paginated if r.customer_id}
    service_record_ids = {r.service_record_id for r in paginated if r.service_record_id}
    notification_ids = {r.id for r in paginated}
    
    customers = db.query(Customer).filter(Customer.id.in_(customer_ids)).all()
    customer_map = {c.id: c.full_name for c in customers}
    
    service_records = db.query(ServiceRecord).filter(ServiceRecord.id.in_(service_record_ids)).all()
    service_record_map = {sr.id: sr for sr in service_records}
    
    last_logs = db.query(NotificationLog).filter(
        NotificationLog.notification_id.in_(notification_ids)
    ).order_by(NotificationLog.created_at.desc()).all()
    last_log_map = {}
    for log in last_logs:
        if log.notification_id not in last_log_map:
            last_log_map[log.notification_id] = log.created_at
    
    result = []
    for r in paginated:
        customer_name = customer_map.get(r.customer_id)
        service_type = None
        service_date = None
        if r.service_record_id and r.service_record_id in service_record_map:
            sr = service_record_map[r.service_record_id]
            service_type = sr.service_type
            service_date = sr.service_date.isoformat() if sr.service_date else None
        
        result.append(NotificationResponse(
            id=r.id, customer_id=r.customer_id, service_record_id=r.service_record_id,
            phone_number=r.phone_number, title=r.title, message=r.message,
            status=r.status, retry_count=r.retry_count, max_retries=r.max_retries,
            provider=r.provider,
            scheduled_at=r.scheduled_at, sent_at=r.sent_at, failed_at=r.failed_at,
            last_error=r.last_error, created_at=r.created_at,
            confirmed_at=r.confirmed_at,
            confirmation_status=r.confirmation_status,
            confirmation_provider=r.confirmation_provider,
            customer_name=customer_name,
            service_type=service_type,
            service_date=service_date,
            last_attempt_at=last_log_map.get(r.id),
        ))
    return {
        "items": result,
        "total": len(all_filtered),
        "page": page,
        "size": size,
        "total_pages": max(1, (len(all_filtered) + size - 1) // size)
    }

TAB_STATUSES = {
    "pending": ["pending"],
    "scheduled": ["scheduled"],
    "sent": ["sent", "confirmed", "manual_sent"],
    "failed": ["failed"],
    "manual": ["manual_required"],
}


@router.get("/counts")
def notification_counts(db: Session = Depends(get_db)):
    """أعداد حقيقية لكل تبويب (من قاعدة البيانات كلها وليس الصفحة الحالية فقط)."""
    from sqlalchemy import func
    raw = dict(db.query(Notification.status, func.count(Notification.id)).group_by(Notification.status).all())
    out = {tab: sum(raw.get(st, 0) for st in sts) for tab, sts in TAB_STATUSES.items()}
    # «بانتظار الإرسال» تشمل المجدولة التي حان وقتها
    due = db.query(func.count(Notification.id)).filter(
        Notification.status == "scheduled", Notification.scheduled_at <= datetime.now()).scalar() or 0
    out["pending"] += due
    out["scheduled"] -= due
    out["all"] = sum(raw.values())
    return out


@router.get("/list", response_model=dict)
def list_notifications(tab: str = "pending", search: Optional[str] = None, page: int = 1, size: int = 25,
                       db: Session = Depends(get_db)):
    """قائمة موحدة للتبويبات مع بحث (اسم العميل/الهاتف/نص الرسالة) وحالة سجل الصيانة المرتبط."""
    from sqlalchemy import or_, func
    now = datetime.now()
    # المجدولة التي حان وقتها تصبح «بانتظار الإرسال»
    due = db.query(Notification).filter(Notification.status == "scheduled", Notification.scheduled_at <= now).all()
    for n in due:
        n.status = "pending"; n.scheduled_at = None
    if due:
        db.commit()

    q = db.query(Notification).outerjoin(Customer, Customer.id == Notification.customer_id)
    if tab in TAB_STATUSES:
        q = q.filter(Notification.status.in_(TAB_STATUSES[tab]))
    if search and search.strip():
        like = f"%{search.strip().lower()}%"
        q = q.filter(or_(func.lower(Customer.full_name).like(like), Notification.phone_number.like(f"%{search.strip()}%"),
                         func.lower(Notification.message).like(like)))
    total = q.count()
    total_pages = max(1, (total + size - 1) // size)
    page = max(1, min(page, total_pages))
    order = Notification.id.asc() if tab == "pending" else Notification.id.desc()
    records = q.order_by(order).offset((page - 1) * size).limit(size).all()

    cust_ids = {r.customer_id for r in records if r.customer_id}
    sr_ids = {r.service_record_id for r in records if r.service_record_id}
    cmap = {c.id: (c.full_name or c.phone) for c in db.query(Customer).filter(Customer.id.in_(cust_ids)).all()} if cust_ids else {}
    srmap = {sr.id: sr for sr in db.query(ServiceRecord).filter(ServiceRecord.id.in_(sr_ids)).all()} if sr_ids else {}
    items = []
    for r in records:
        sr = srmap.get(r.service_record_id)
        items.append(NotificationResponse(
            id=r.id, customer_id=r.customer_id, service_record_id=r.service_record_id,
            phone_number=r.phone_number, title=r.title, message=r.message, status=r.status,
            retry_count=r.retry_count, max_retries=r.max_retries, provider=r.provider,
            scheduled_at=r.scheduled_at, sent_at=r.sent_at, failed_at=r.failed_at, last_error=r.last_error,
            created_at=r.created_at, confirmed_at=r.confirmed_at, confirmation_status=r.confirmation_status,
            confirmation_provider=r.confirmation_provider, customer_name=cmap.get(r.customer_id),
            service_type=sr.service_type if sr else None,
            service_date=sr.service_date.isoformat() if sr and sr.service_date else None,
            record_status=sr.reminder_status if sr else None,
            next_service_date=sr.next_service_date.isoformat() if sr and sr.next_service_date else None))
    return {"items": items, "total": total, "page": page, "size": size, "total_pages": total_pages}


@router.get("/health")
def health_check(db: Session = Depends(get_db)):
    settings = {s.setting_key: s.setting_value for s in db.query(AppSettings).all()}
    provider = settings.get("default_provider", "sms_gateway")
    sms_enabled = settings.get("sms_enabled", "true") == "true"

    if provider == "sms_gateway":
        if not sms_enabled:
            return {
                "status": "down",
                "provider": provider,
                "reason": "SMS Gateway disabled"
            }
        return {
            "status": "healthy",
            "provider": provider,
            "phone_number": settings.get("sms_gateway_url"),
            "reason": "SMS Gateway configured"
        }

    if not sms_enabled or not settings.get("sms_api_key"):
        return {
            "status": "down",
            "provider": provider,
            "reason": "SMS disabled or API key missing"
        }

    return {
        "status": "healthy",
        "provider": provider,
        "phone_number": settings.get("sms_phone_number"),
        "reason": "Provider configured"
    }

@router.post("/health/test")
async def health_test(db: Session = Depends(get_db)):
    from ..services.notification_providers import get_sms_provider_by_name
    settings = {s.setting_key: s.setting_value for s in db.query(AppSettings).all()}
    provider_name = settings.get("default_provider", "sms_gateway")
    
    try:
        provider = get_sms_provider_by_name(settings, provider_name)
        valid = await provider.validate()
        return {
            "status": "healthy" if valid else "degraded",
            "provider": provider_name,
            "phone_number": settings.get("sms_phone_number") or settings.get("sms_gateway_url"),
            "reason": "Connection successful" if valid else "Validation failed"
        }
    except Exception as e:
        return {
            "status": "down",
            "provider": provider_name,
            "reason": str(e)
        }

@router.get("/", response_model=dict)
def get_all_notifications(created_after: Optional[str] = None, page: int = 1, size: int = 25, db: Session = Depends(get_db)):
    query = db.query(Notification)
    if created_after:
        try:
            after_date = datetime.fromisoformat(created_after)
            query = query.filter(Notification.created_at >= after_date)
        except (ValueError, TypeError):
            pass
    
    skip = (page - 1) * size
    records = query.order_by(Notification.id.desc()).offset(skip).limit(size).all()
    
    customer_ids = {r.customer_id for r in records if r.customer_id}
    service_record_ids = {r.service_record_id for r in records if r.service_record_id}
    notification_ids = {r.id for r in records}
    
    customers = db.query(Customer).filter(Customer.id.in_(customer_ids)).all()
    customer_map = {c.id: c.full_name for c in customers}
    
    service_records = db.query(ServiceRecord).filter(ServiceRecord.id.in_(service_record_ids)).all()
    service_record_map = {sr.id: sr for sr in service_records}
    
    last_logs = db.query(NotificationLog).filter(
        NotificationLog.notification_id.in_(notification_ids)
    ).order_by(NotificationLog.created_at.desc()).all()
    last_log_map = {}
    for log in last_logs:
        if log.notification_id not in last_log_map:
            last_log_map[log.notification_id] = log.created_at
    
    result = []
    for r in records:
        customer_name = customer_map.get(r.customer_id)
        service_type = None
        service_date = None
        if r.service_record_id and r.service_record_id in service_record_map:
            sr = service_record_map[r.service_record_id]
            service_type = sr.service_type
            service_date = sr.service_date.isoformat() if sr.service_date else None
        
        result.append(NotificationResponse(
            id=r.id, customer_id=r.customer_id, service_record_id=r.service_record_id,
            phone_number=r.phone_number, title=r.title, message=r.message,
            status=r.status, retry_count=r.retry_count, max_retries=r.max_retries,
            provider=r.provider,
            scheduled_at=r.scheduled_at, sent_at=r.sent_at, failed_at=r.failed_at,
            last_error=r.last_error, created_at=r.created_at,
            confirmed_at=r.confirmed_at,
            confirmation_status=r.confirmation_status,
            confirmation_provider=r.confirmation_provider,
            customer_name=customer_name,
            service_type=service_type,
            service_date=service_date,
            last_attempt_at=last_log_map.get(r.id),
        ))
    total = query.count()
    total_pages = max(1, (total + size - 1) // size)
    return {
        "items": result,
        "total": total,
        "page": page,
        "size": size,
        "total_pages": total_pages
    }

@router.post("/", response_model=NotificationResponse)
def create_notification(payload: NotificationCreate, db: Session = Depends(get_db)):
    notification = Notification(
        customer_id=payload.customer_id,
        service_record_id=payload.service_record_id,
        phone_number=payload.phone_number,
        title=payload.title,
        message=payload.message,
        status=payload.status or "pending",
        retry_count=payload.retry_count or 0,
        max_retries=payload.max_retries or 3,
        provider=payload.provider or "sms_gateway",
    )
    db.add(notification)
    db.commit()
    db.refresh(notification)
    enriched = _enrich_notification(db, notification)
    return NotificationResponse(
        id=notification.id, customer_id=notification.customer_id, service_record_id=notification.service_record_id,
        phone_number=notification.phone_number, title=notification.title, message=notification.message,
        status=notification.status, retry_count=notification.retry_count, max_retries=notification.max_retries,
        provider=notification.provider,
        scheduled_at=notification.scheduled_at, sent_at=notification.sent_at, failed_at=notification.failed_at,
        last_error=notification.last_error, created_at=notification.created_at,
        confirmed_at=notification.confirmed_at,
        confirmation_status=notification.confirmation_status,
        confirmation_provider=notification.confirmation_provider,
        customer_name=enriched["customer_name"],
        service_type=enriched["service_type"],
        service_date=enriched["service_date"],
        last_attempt_at=enriched["last_attempt_at"],
    )

@router.get("/{status}", response_model=dict)
def get_notifications_by_status(status: str, created_after: Optional[str] = None, page: int = 1, size: int = 25, db: Session = Depends(get_db)):
    normalized_status = status.strip().lower()
    query = db.query(Notification).filter(Notification.status == normalized_status)
    if created_after:
        try:
            after_date = datetime.fromisoformat(created_after)
            query = query.filter(Notification.created_at >= after_date)
        except (ValueError, TypeError):
            pass
    
    skip = (page - 1) * size
    records = query.order_by(Notification.id).offset(skip).limit(size).all()
    
    customer_ids = {r.customer_id for r in records if r.customer_id}
    service_record_ids = {r.service_record_id for r in records if r.service_record_id}
    notification_ids = {r.id for r in records}
    
    customers = db.query(Customer).filter(Customer.id.in_(customer_ids)).all()
    customer_map = {c.id: c.full_name for c in customers}
    
    service_records = db.query(ServiceRecord).filter(ServiceRecord.id.in_(service_record_ids)).all()
    service_record_map = {sr.id: sr for sr in service_records}
    
    last_logs = db.query(NotificationLog).filter(
        NotificationLog.notification_id.in_(notification_ids)
    ).order_by(NotificationLog.created_at.desc()).all()
    last_log_map = {}
    for log in last_logs:
        if log.notification_id not in last_log_map:
            last_log_map[log.notification_id] = log.created_at
    
    result = []
    for r in records:
        customer_name = customer_map.get(r.customer_id)
        service_type = None
        service_date = None
        if r.service_record_id and r.service_record_id in service_record_map:
            sr = service_record_map[r.service_record_id]
            service_type = sr.service_type
            service_date = sr.service_date.isoformat() if sr.service_date else None
        
        result.append(NotificationResponse(
            id=r.id, customer_id=r.customer_id, service_record_id=r.service_record_id,
            phone_number=r.phone_number, title=r.title, message=r.message,
            status=r.status, retry_count=r.retry_count, max_retries=r.max_retries,
            provider=r.provider,
            scheduled_at=r.scheduled_at, sent_at=r.sent_at, failed_at=r.failed_at,
            last_error=r.last_error, created_at=r.created_at,
            confirmed_at=r.confirmed_at,
            confirmation_status=r.confirmation_status,
            confirmation_provider=r.confirmation_provider,
            customer_name=customer_name,
            service_type=service_type,
            service_date=service_date,
            last_attempt_at=last_log_map.get(r.id),
        ))
    total = query.count()
    total_pages = max(1, (total + size - 1) // size)
    return {
        "items": result,
        "total": total,
        "page": page,
        "size": size,
        "total_pages": total_pages
    }

@router.put("/{notification_id}/status")
def update_notification_status(notification_id: int, status: str, db: Session = Depends(get_db)):
    notification = db.query(Notification).filter(Notification.id == notification_id).first()
    if not notification:
        raise HTTPException(status_code=404, detail="الإشعار غير موجود")
    notification.status = status
    if status == "sent":
        notification.sent_at = datetime.now()
        notification.last_error = None
        notification.failed_at = None
        notification.retry_count = 0
        if notification.confirmation_status is None:
            notification.confirmation_status = "pending"
    elif status == "failed":
        notification.failed_at = datetime.now()
    elif status == "confirmed":
        notification.confirmed_at = datetime.now()
        notification.confirmation_status = "confirmed"
        notification.confirmation_provider = "manual"
    db.commit()
    log_event(db, "notifications", "status_changed",
              f"تغير حالة الإشعار #{notification_id} إلى {status}",
              metadata={"notification_id": notification_id, "new_status": status},
              related_id=notification_id)
    return {"status": "updated"}

@router.post("/{notification_id}/retry")
async def retry_notification(notification_id: int, db: Session = Depends(get_db)):
    from ..services.notification_providers import SMSGatewayProvider, get_sms_provider_by_name
    
    notification = db.query(Notification).filter(Notification.id == notification_id).first()
    if not notification:
        raise HTTPException(status_code=404, detail="الإشعار غير موجود")
    
    settings = {s.setting_key: s.setting_value for s in db.query(AppSettings).all()}
    provider_name = notification.provider or settings.get("default_provider", "sms_gateway")
    
    if provider_name == "sms_gateway":
        provider = SMSGatewayProvider(
            server_url=settings.get("sms_gateway_url", "http://localhost:8080"),
            username=settings.get("sms_gateway_username", ""),
            password=settings.get("sms_gateway_password", "")
        )
    else:
        provider = SMSGatewayProvider(
            server_url=settings.get("sms_gateway_url", "http://localhost:8080"),
            username=settings.get("sms_gateway_username", ""),
            password=settings.get("sms_gateway_password", "")
        )
    
    try:
        result = await provider.send(notification.phone_number, notification.message)
    except Exception as e:
        result = {"success": False, "error": str(e)}
    
    if result.get("awaiting_confirmation"):
        notification.status = "sent"
        notification.sent_at = datetime.now()
        notification.confirmation_status = "pending"
        notification.last_error = result.get("error", "تم الإرسال - بانتظار تأكيد الاستلام")
        notification.failed_at = None
        notification.retry_count = 0
        log_event(db, "notifications", "retry_success",
                  f"نجحت إعادة محاولة إرسال رسالة إلى {notification.phone_number} - بانتظار تأكيد",
                  metadata={"notification_id": notification.id, "provider": provider_name},
                  related_id=notification.id)
    elif result["success"]:
        notification.status = "sent"
        notification.sent_at = datetime.now()
        notification.confirmation_status = None
        notification.last_error = None
        notification.failed_at = None
        notification.retry_count = 0
        log_event(db, "notifications", "retry_success",
                  f"نجحت إعادة محاولة إرسال رسالة إلى {notification.phone_number}",
                  metadata={"notification_id": notification.id, "provider": provider_name},
                  related_id=notification.id)
    else:
        notification.retry_count += 1
        notification.last_error = result.get("error")
        notification.failed_at = datetime.now()
        if notification.retry_count >= notification.max_retries:
            notification.status = "manual_required"
            log_event(db, "notifications", "retry_failed_manual",
                      f"فشلت إعادة محاولة إرسال رسالة إلى {notification.phone_number} - يحتاج تدخل يدوي",
                      metadata={"notification_id": notification.id, "error": result.get("error")},
                      related_id=notification.id)
        else:
            notification.status = "pending"
            notification.failed_at = None
            log_event(db, "notifications", "retry_failed",
                      f"فشلت إعادة محاولة إرسال رسالة إلى {notification.phone_number}",
                      metadata={"notification_id": notification.id, "error": result.get("error"), "retry_count": notification.retry_count},
                      related_id=notification.id)
    
    db.commit()
    return {"status": notification.status, "error": notification.last_error}

@router.post("/{notification_id}/resend")
async def resend_notification(notification_id: int, request: ResendRequest, db: Session = Depends(get_db)):
    """Resend a specific notification using manually-provided credentials.

    Allows the user to enter a custom API key, sender phone, and recipient
    phone — useful when the default provider credentials fail or when the
    customer's phone number differs from what is stored.
    """
    from ..services.notification_providers import SMSGatewayProvider

    notification = db.query(Notification).filter(Notification.id == notification_id).first()
    if not notification:
        raise HTTPException(status_code=404, detail="الإشعار غير موجود")

    settings = {s.setting_key: s.setting_value for s in db.query(AppSettings).all()}
    server_url = request.server_url or settings.get("sms_gateway_url", "http://localhost:8080")
    provider = SMSGatewayProvider(
        server_url=server_url,
        username=settings.get("sms_gateway_username", ""),
        password=settings.get("sms_gateway_password", "")
    )

    message = request.message or notification.message
    now = datetime.now()

    result = await provider.send(request.recipient_phone, message)

    if result["success"]:
        notification.status = "sent"
        notification.sent_at = now
        notification.last_error = None
        notification.retry_count = 0
        notification.provider = "sms_gateway (manual resend)"
        log_event(db, "notifications", "resend_success",
                  f"تمت إعادة إرسال رسالة إلى {request.recipient_phone}",
                  metadata={"notification_id": notification.id, "recipient": request.recipient_phone},
                  related_id=notification.id)
    else:
        notification.retry_count += 1
        notification.last_error = result.get("error")
        notification.failed_at = now
        notification.status = "failed"

    db.commit()
    return {"status": "sent" if result["success"] else "failed", "error": result.get("error")}

@router.post("/test")
async def send_test_sms(request: TestSMSRequest, db: Session = Depends(get_db)):
    from ..services.notification_providers import SMSGatewayProvider
    settings = {s.setting_key: s.setting_value for s in db.query(AppSettings).all()}
    
    server_url = settings.get("sms_gateway_url", "http://localhost:8080")
    provider = SMSGatewayProvider(
        server_url=server_url,
        username=settings.get("sms_gateway_username", ""),
        password=settings.get("sms_gateway_password", "")
    )
    
    result = await provider.send(request.phone_number, request.message)
    if not result["success"]:
        raise HTTPException(status_code=400, detail=f"Send failed: {result['error']}")
    return {"status": "sent"}

@router.post("/reset-stuck")
def reset_stuck_notifications(db: Session = Depends(get_db)):
    stuck_threshold = datetime.now() - timedelta(minutes=10)
    stuck = db.query(Notification).filter(
        Notification.status == "processing",
        Notification.created_at < stuck_threshold
    ).all()
    count = 0
    for n in stuck:
        n.status = "pending"
        n.retry_count = 0
        n.last_error = None
        count += 1
    db.commit()
    return {"reset": count}

@router.post("/cleanup")
def cleanup_old_notifications(db: Session = Depends(get_db)):
    cutoff = datetime.now() - timedelta(days=30)
    old = db.query(Notification).filter(
        Notification.status.in_(["sent", "failed", "manual_required"]),
        Notification.created_at < cutoff
    ).delete(synchronize_session=False)
    db.commit()
    return {"deleted": old}

@router.post("/send-manual")
async def send_manual_notification(request: ManualSendRequest, db: Session = Depends(get_db)):
    from ..services.notification_providers import send_notification_with_confirmation
    settings = {s.setting_key: s.setting_value for s in db.query(AppSettings).all()}
    
    providers_to_send = ["sms_gateway"]
    
    from ..services.sms_provider import _is_valid_phone
    if not _is_valid_phone(request.phone_number or ""):
        raise HTTPException(status_code=400, detail="رقم هاتف غير صالح")
    
    result = await send_notification_with_confirmation(providers_to_send, request.phone_number, request.message, settings)
    
    if result.get("awaiting_confirmation"):
        status = "sent"
        sent_at = datetime.now()
        failed_at = None
        last_error = "; ".join([r["error"] for r in result["results"] if r.get("awaiting_confirmation") and r.get("error")])
    elif result["success"]:
        status = "sent"
        sent_at = datetime.now()
        failed_at = None
        last_error = None
    else:
        status = "failed"
        sent_at = None
        failed_at = datetime.now()
        last_error = "; ".join([r["error"] for r in result["results"] if not r["success"]])
    
    notification = Notification(
        customer_id=request.customer_id,
        phone_number=request.phone_number,
        message=request.message,
        status=status,
        provider=", ".join(providers_to_send),
        sent_at=sent_at,
        failed_at=failed_at,
        last_error=last_error,
        scheduled_at=request.scheduled_at
    )
    db.add(notification)
    db.commit()
    db.refresh(notification)

    log_event(db, "notifications", "manual_send",
              f"إرسال يدوي لرسالة إلى {request.phone_number}",
              metadata={"notification_id": notification.id, "status": status, "providers": providers_to_send},
              related_id=notification.id)
    
    return {
        "notification_id": notification.id,
        "results": result["results"],
        "status": status
    }

@router.post("/send-all")
async def send_all_notifications(request: SendAllRequest, db: Session = Depends(get_db)):
    from ..services.sms_provider import send_all_pending
    log_event(db, "notifications", "send_all_started", "بدأ إرسال جميع الإشعارات المعلقة",
              metadata={"providers": request.providers})
    result = await send_all_pending(db, request.providers)
    log_event(db, "notifications", "send_all_completed",
              f"انتهى الإرسال: {result.get('sent', 0)} نجاح، {result.get('failed', 0)} فشل",
              metadata={"sent": result.get("sent", 0), "failed": result.get("failed", 0), "total": result.get("total", 0)})
    return result

@router.post("/recover-scheduled")
def recover_scheduled_notifications(db: Session = Depends(get_db)):
    from datetime import date, timedelta
    from ..models.service_records import ServiceRecord
    
    updated = 0
    
    service_records_with_future = db.query(ServiceRecord).filter(
        ServiceRecord.next_service_date > date.today(),
        ServiceRecord.reminder_status.in_(["pending", "scheduled"])
    ).all()
    
    service_ids = [r.id for r in service_records_with_future]
    
    if not service_ids:
        return {"updated": 0, "message": "لا توجد سجلات صيانة مستقبلية"}
    
    future_dates = {r.id: r.next_service_date for r in service_records_with_future}
    
    for notification in db.query(Notification).filter(
        Notification.service_record_id.in_(service_ids),
        Notification.status.in_(["pending", "processing", "manual_required", "failed"])
    ).all():
        next_date = future_dates.get(notification.service_record_id)
        if next_date:
            reminder_date = next_date - timedelta(days=7)
            notification.status = "scheduled"
            notification.scheduled_at = datetime.combine(reminder_date, datetime.min.time())
            notification.retry_count = 0
            notification.last_error = None
            updated += 1
    
    db.commit()
    return {"updated": updated, "message": f"تم تحويل {updated} إشعار إلى مجدول"}

@router.post("/fix-old-notifications")
def fix_old_notifications(db: Session = Depends(get_db)):
    from datetime import date, timedelta, datetime
    from ..models.service_records import ServiceRecord
    
    updated = 0
    today = date.today()
    now = datetime.now()
    reminder_window = now + timedelta(days=8)
    
    for notification in db.query(Notification).filter(
        Notification.status.in_(["pending", "processing", "manual_required", "failed"]),
        Notification.service_record_id.is_not(None)
    ).all():
        if notification.scheduled_at and notification.scheduled_at > now:
            continue
        
        record = db.query(ServiceRecord).filter(ServiceRecord.id == notification.service_record_id).first()
        if not record:
            continue
        
        if record.next_service_date and record.next_service_date > reminder_window.date():
            reminder_date = record.next_service_date - timedelta(days=7)
            notification.status = "scheduled"
            notification.scheduled_at = datetime.combine(reminder_date, datetime.min.time())
            notification.retry_count = 0
            notification.last_error = None
            updated += 1
        elif record.next_service_date and record.next_service_date <= today:
            notification.status = "manual_required"
            notification.last_error = "تأخر الموعد، يحتاج تدخل يدوي"
            updated += 1
    
    db.commit()
    return {"updated": updated, "message": f"تم إصلاح {updated} إشعار قديم"}

@router.get("/scheduled", response_model=List[NotificationResponse])
def get_scheduled_notifications(db: Session = Depends(get_db)):
    now = datetime.now()
    records = db.query(Notification).filter(
        Notification.scheduled_at > now,
        Notification.status.in_(["pending", "scheduled"])
    ).order_by(Notification.scheduled_at).all()
    result = []
    for r in records:
        enriched = _enrich_notification(db, r)
        result.append(NotificationResponse(
            id=r.id,
            customer_id=r.customer_id,
            service_record_id=r.service_record_id,
            phone_number=r.phone_number,
            title=r.title,
            message=r.message,
            status=r.status,
            retry_count=r.retry_count,
            max_retries=r.max_retries,
            provider=r.provider,
            scheduled_at=r.scheduled_at,
            sent_at=r.sent_at,
            failed_at=r.failed_at,
            last_error=r.last_error,
            created_at=r.created_at,
            confirmed_at=r.confirmed_at,
            confirmation_status=r.confirmation_status,
            confirmation_provider=r.confirmation_provider,
            customer_name=enriched["customer_name"],
            service_type=enriched["service_type"],
            service_date=enriched["service_date"],
            last_attempt_at=enriched["last_attempt_at"],
        ))
    return result

@router.post("/{notification_id}/confirm-send")
def confirm_send(notification_id: int, db: Session = Depends(get_db)):
    notification = db.query(Notification).filter(Notification.id == notification_id).first()
    if not notification:
        raise HTTPException(status_code=404, detail="الإشعار غير موجود")
    notification.status = "confirmed"
    notification.sent_at = notification.sent_at or datetime.now()
    notification.confirmed_at = datetime.now()
    notification.confirmation_status = "confirmed"
    notification.confirmation_provider = "manual"
    notification.last_error = None
    db.commit()
    log_event(db, "notifications", "send_confirmed",
              f"تم تأكيد إرسال الإشعار #{notification_id}",
              metadata={"notification_id": notification_id},
              related_id=notification_id)
    return {"status": "confirmed"}

@router.post("/confirm-all")
def confirm_all_sent(db: Session = Depends(get_db)):
    updated = 0
    notifications = db.query(Notification).filter(Notification.status == "sent").all()
    for notification in notifications:
        notification.status = "confirmed"
        notification.confirmed_at = datetime.now()
        notification.confirmation_status = "confirmed"
        updated += 1
    db.commit()
    log_event(db, "notifications", "confirm_all",
              f"تم تأكيد {updated} إشعار",
              metadata={"updated": updated})
    return {"updated": updated, "message": f"تم تأكيد {updated} إشعار"}

@router.post("/confirm")
def confirm_delivery(request: ConfirmDeliveryRequest, db: Session = Depends(get_db)):
    notification = db.query(Notification).filter(Notification.id == request.notification_id).first()
    if not notification:
        raise HTTPException(status_code=404, detail="الإشعار غير موجود")
    notification.confirmed_at = datetime.now()
    notification.confirmation_status = request.confirmation_status
    notification.confirmation_provider = request.confirmation_provider or notification.provider
    db.commit()
    log_event(db, "notifications", "delivery_confirmed",
              f"تم تأكيد تسليم الإشعار #{request.notification_id}",
              metadata={"notification_id": request.notification_id, "status": request.confirmation_status},
              related_id=request.notification_id)
    return {"status": "confirmed"}

@router.get("/debug-logs")
def get_debug_notification_logs():
    return {"test": "hello"}

@router.get("/hello")
def hello():
    return {"hello": "world"}

@router.get("/sql-test")
def sql_test(db: Session = Depends(get_db)):
    from ..database import DATABASE_PATH
    import sqlite3
    conn = sqlite3.connect(DATABASE_PATH)
    cur = conn.cursor()
    cur.execute("SELECT COUNT(*) FROM notification_logs")
    count = cur.fetchone()[0]
    conn.close()
    return {"ok": True, "database_path": DATABASE_PATH, "count": count}

@router.get("/logs")
def get_notification_logs(
    notification_id: Optional[int] = None,
    page: int = 1,
    size: int = 25,
    db: Session = Depends(get_db)
):
    from ..database import DATABASE_PATH
    try:
        q = db.query(NotificationLog)
        if notification_id is not None:
            q = q.filter(NotificationLog.notification_id == notification_id)
        total = q.count()
        total_pages = max(1, (total + size - 1) // size)
        page = min(page, total_pages)
        skip = (page - 1) * size
        rows = q.order_by(NotificationLog.created_at.desc()).offset(skip).limit(size).all()
    except Exception as e:
        rows = []
        total = 0
        total_pages = 1
        page = 1
    return {
        "database_path": DATABASE_PATH,
        "items": [{
            "id": r.id,
            "notification_id": r.notification_id,
            "attempt_number": r.attempt_number,
            "provider": r.provider,
            "phone_number": r.phone_number,
            "status_before": r.status_before,
            "status_after": r.status_after,
            "success": r.success,
            "error_message": r.error_message,
            "api_response": r.api_response,
            "created_at": r.created_at.isoformat() if r.created_at else None
        } for r in rows],
        "total": total,
        "page": page,
        "size": size,
        "total_pages": total_pages
    }

@router.get("/id/{notification_id}", response_model=NotificationResponse)
def get_notification(notification_id: int, db: Session = Depends(get_db)):
    notification = db.query(Notification).filter(Notification.id == notification_id).first()
    if not notification:
        raise HTTPException(status_code=404, detail="الإشعار غير موجود")
    enriched = _enrich_notification(db, notification)
    return NotificationResponse(
        id=notification.id, customer_id=notification.customer_id, service_record_id=notification.service_record_id,
        phone_number=notification.phone_number, title=notification.title, message=notification.message,
        status=notification.status, retry_count=notification.retry_count, max_retries=notification.max_retries,
        provider=notification.provider,
        scheduled_at=notification.scheduled_at, sent_at=notification.sent_at, failed_at=notification.failed_at,
        last_error=notification.last_error, created_at=notification.created_at,
        confirmed_at=notification.confirmed_at,
        confirmation_status=notification.confirmation_status,
        confirmation_provider=notification.confirmation_provider,
        customer_name=enriched["customer_name"],
        service_type=enriched["service_type"],
        service_date=enriched["service_date"],
        last_attempt_at=enriched["last_attempt_at"],
    )

@router.put("/id/{notification_id}", response_model=NotificationResponse)
def update_notification(notification_id: int, payload: NotificationCreate, db: Session = Depends(get_db)):
    notification = db.query(Notification).filter(Notification.id == notification_id).first()
    if not notification:
        raise HTTPException(status_code=404, detail="الإشعار غير موجود")
    notification.phone_number = payload.phone_number
    notification.title = payload.title
    notification.message = payload.message
    db.commit()
    db.refresh(notification)
    enriched = _enrich_notification(db, notification)
    return NotificationResponse(
        id=notification.id, customer_id=notification.customer_id, service_record_id=notification.service_record_id,
        phone_number=notification.phone_number, title=notification.title, message=notification.message,
        status=notification.status, retry_count=notification.retry_count, max_retries=notification.max_retries,
        provider=notification.provider,
        scheduled_at=notification.scheduled_at, sent_at=notification.sent_at, failed_at=notification.failed_at,
        last_error=notification.last_error, created_at=notification.created_at,
        confirmed_at=notification.confirmed_at,
        confirmation_status=notification.confirmation_status,
        confirmation_provider=notification.confirmation_provider,
        customer_name=enriched["customer_name"],
        service_type=enriched["service_type"],
        service_date=enriched["service_date"],
        last_attempt_at=enriched["last_attempt_at"],
    )

@router.delete("/id/{notification_id}")
def delete_notification(notification_id: int, db: Session = Depends(get_db)):
    notification = db.query(Notification).filter(Notification.id == notification_id).first()
    if not notification:
        raise HTTPException(status_code=404, detail="الإشعار غير موجود")
    db.delete(notification)
    db.commit()
    return {"message": "Notification deleted"}

@router.get("/check-delivery/{notification_id}")
async def check_delivery_status(notification_id: int, db: Session = Depends(get_db)):
    from ..services.notification_providers import SMSGatewayProvider
    from ..models.settings import AppSettings
    
    notification = db.query(Notification).filter(Notification.id == notification_id).first()
    if not notification:
        raise HTTPException(status_code=404, detail="الإشعار غير موجود")
    
    settings = {s.setting_key: s.setting_value for s in db.query(AppSettings).all()}
    
    if notification.provider != "sms_gateway":
        raise HTTPException(status_code=400, detail="Delivery check only supported for SMS Gateway provider")
    
    # Try to extract message ID from last_error or logs
    message_id = None
    if notification.last_error:
        import re
        match = re.search(r'"id":\s*"([^"]+)"', notification.last_error)
        if match:
            message_id = match.group(1)
    
    if not message_id:
        # Check logs for message ID
        from ..models.notification_logs import NotificationLog
        log = db.query(NotificationLog).filter(
            NotificationLog.notification_id == notification_id,
            NotificationLog.api_response.contains('"id"')
        ).first()
        if log and log.api_response:
            match = re.search(r'"id":\s*"([^"]+)"', log.api_response)
            if match:
                message_id = match.group(1)
    
    if not message_id:
        raise HTTPException(status_code=400, detail="No message ID found for this notification")
    
    provider = SMSGatewayProvider(
        server_url=settings.get("sms_gateway_url", "http://localhost:8080"),
        username=settings.get("sms_gateway_username", ""),
        password=settings.get("sms_gateway_password", "")
    )
    
    result = await provider.check_delivery_status(message_id)
    
    if result.get("success"):
        data = result.get("data", {})
        state = data.get("state", "unknown")
        recipients = data.get("recipients", [])
        
        recipient_status = None
        if recipients:
            recipient_status = recipients[0].get("state", "unknown")
        
        return {
            "message_id": message_id,
            "overall_state": state,
            "recipient_state": recipient_status,
            "raw_response": data
        }
    else:
        raise HTTPException(status_code=500, detail=result.get("error", "Failed to check delivery status"))

@router.post("/{notification_id}/confirm-not-delivered")
def confirm_not_delivered(notification_id: int, db: Session = Depends(get_db)):
    from ..models.notification_logs import NotificationLog
    
    notification = db.query(Notification).filter(Notification.id == notification_id).first()
    if not notification:
        raise HTTPException(status_code=404, detail="الإشعار غير موجود")
    
    if notification.status not in ("sent", "pending"):
        raise HTTPException(status_code=400, detail="Can only mark sent/pending notifications as not delivered")
    
    notification.status = "failed"
    notification.failed_at = datetime.now()
    notification.last_error = "لم يتم تأكيد وصول الرسالة للهاتف"
    notification.retry_count += 1
    
    _log_attempt(db, notification, notification.status, "failed", False,
                 error_message="لم يتم تأكيد وصول الرسالة للهاتف", provider=notification.provider,
                 phone_number=notification.phone_number)
    
    log_event(db, "notifications", "confirm_not_delivered",
              f"تم تسجيل عدم وصول رسالة للهاتف: {notification.phone_number}",
              metadata={"notification_id": notification.id, "provider": notification.provider},
              related_id=notification.id)
    
    db.commit()
    return {"message": "Notification marked as not delivered", "status": "failed"}