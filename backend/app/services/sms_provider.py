import asyncio
import random
import threading
try:
    import aiohttp
except ImportError:
    aiohttp = None
from datetime import datetime, timedelta
from sqlalchemy import or_
from sqlalchemy.orm import Session
from typing import Optional, List
from ..database import get_db
from ..models.notifications import Notification
from ..models.notification_logs import NotificationLog
from ..models.customers import Customer
from ..models.settings import AppSettings
from ..models.service_records import ServiceRecord
from .event_logger import log_event
from .notification_providers import send_notification, BaseProvider, get_sms_provider_by_name
from .reminder_generator import generate_reminders

_sms_queue_lock = asyncio.Lock()

def _is_connection_error(error: str) -> bool:
    """Check if error is a network/connection error that should be retried."""
    if not error:
        return False
    error_lower = error.lower()
    connection_keywords = [
        "cannot connect to host",
        "connection refused",
        "connection error",
        "network is unreachable",
        "timed out",
        "timeout",
        "socket",
        "broken pipe",
        "connection reset",
        "name resolution",
        "nodename nor servname provided",
    ]
    return any(keyword in error_lower for keyword in connection_keywords)

def _is_valid_phone(phone: str) -> bool:
    """Validate phone number format for Algerian numbers."""
    if not phone:
        return False
    digits = ''.join(filter(str.isdigit, phone))
    if len(digits) == 10 and digits.startswith('0'):
        return True
    if len(digits) == 9 and digits.startswith('0'):
        return True
    return False

async def _send_with_retry(provider, to: str, message: str, max_retries: int = 3, base_delay: int = 2) -> dict:
    """Send with exponential backoff retry on connection errors."""
    last_error = None
    for attempt in range(max_retries):
        try:
            result = await provider.send(to, message)
            if result.get("success") or result.get("awaiting_confirmation") or result.get("pending"):
                return result
            last_error = result.get("error", "Unknown error")
            if not _is_connection_error(last_error):
                break
        except Exception as e:
            last_error = str(e)
            if not _is_connection_error(last_error):
                break
        
        if attempt < max_retries - 1:
            delay = base_delay * (2 ** attempt)
            await asyncio.sleep(delay)
    
    return {"success": False, "error": last_error or "Max retries exceeded", "retries_exhausted": True}

def get_settings_dict(db: Session) -> dict:
    """Get all settings as a dictionary."""
    settings = db.query(AppSettings).all()
    return {s.setting_key: s.setting_value for s in settings}

def get_sms_provider(db: Session) -> BaseProvider:
    """Get configured SMS provider based on settings (sms_gateway only)."""
    settings = get_settings_dict(db)
    provider_name = settings.get("default_provider", "sms_gateway")
    return get_sms_provider_by_name(settings, provider_name)

def _log_attempt(db: Session, notification: Notification, status_before: str, status_after: str,
                 success: bool, error_message: str = None, api_response: str = None,
                 provider: str = None, phone_number: str = None):
    """Record an attempt in the notification_logs table."""
    log_entry = NotificationLog(
        notification_id=notification.id,
        attempt_number=notification.retry_count + 1,
        provider=provider or notification.provider,
        phone_number=phone_number or notification.phone_number,
        status_before=status_before,
        status_after=status_after,
        success=success,
        error_message=error_message,
        api_response=api_response,
        created_at=datetime.now()
    )
    db.add(log_entry)


async def process_sms_queue():
    """Auto-mode queue processor.

    Processes ONE pending notification per 60-second cycle.
    This is the automatic mode — the system monitors the queue and
    sends notifications one by one with proper delay and rate limiting.
    """
    async with _sms_queue_lock:
        db = next(get_db())
        try:
            settings = get_settings_dict(db)
            now = datetime.now()

            if settings.get("sms_enabled", "true") != "true":
                return

            # --- Reset stuck notifications (processing for > 10 minutes) ---
            stuck_threshold = now - timedelta(minutes=10)
            stuck = db.query(Notification).filter(
                Notification.status == "processing",
                Notification.created_at < stuck_threshold
            ).all()
            for n in stuck:
                n.status = "pending"
                n.retry_count = 0
                n.last_error = None
            if stuck:
                db.commit()

            # --- Transition scheduled notifications that are due to pending ---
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

            # --- Process ONE pending notification ---
            # No limits for sms_gateway - free unlimited sending

            notification = db.query(Notification).filter(
                Notification.status == "pending",
                Notification.sent_at.is_(None),
                Notification.failed_at.is_(None)
            ).order_by(Notification.created_at).first()

            if not notification:
                return

            if not _is_valid_phone(notification.phone_number or ""):
                notification.status = "manual_required"
                notification.last_error = "رقم هاتف غير صالح"
                notification.failed_at = now
                _log_attempt(db, notification, "pending", "manual_required", False,
                             error_message="رقم هاتف غير صالح", provider=notification.provider,
                             phone_number=notification.phone_number)
                db.commit()
                return

            # Determine providers — sms_gateway only
            providers_to_use = []
            if notification.provider == "all" or not notification.provider:
                if settings.get("sms_enabled", "true") == "true":
                    if settings.get("sms_gateway_url") and settings.get("sms_gateway_username") and settings.get("sms_gateway_password"):
                        providers_to_use.append("sms_gateway")
            else:
                providers_to_use = [notification.provider]

            if not providers_to_use:
                return

            delay_seconds = int(settings.get("delay_between_messages_seconds", "7"))

            notification.status = "sending"
            db.commit()

            success = False
            last_error = None
            awaiting_confirmation = False

            for pname in providers_to_use:
                provider = get_sms_provider_by_name(settings, pname)
                if provider:
                    to = _get_recipient_for_provider(db, notification, pname)
                    retry_count = int(settings.get("send_retry_attempts", "3"))
                    base_delay = int(settings.get("send_retry_base_delay", "2"))
                    result = await _send_with_retry(provider, to, notification.message, max_retries=retry_count, base_delay=base_delay)
                    
                    if result.get("awaiting_confirmation"):
                        awaiting_confirmation = True
                        last_error = result.get("error", "تم الإرسال - بانتظار تأكيد الاستلام")
                        _log_attempt(db, notification, "sending", "sent", True,
                                     error_message=last_error, api_response=str(result), provider=pname,
                                     phone_number=to)
                        continue
                    
                    if result.get("pending"):
                        last_error = result.get("error", "Message queued")
                        _log_attempt(db, notification, "sending", "pending", False,
                                     error_message=last_error, api_response=str(result), provider=pname,
                                     phone_number=to)
                        continue
                    
                    _log_attempt(db, notification, "sending", "sending", result["success"],
                                 error_message=result.get("error") if not result["success"] else None,
                                 api_response=str(result), provider=pname,
                                 phone_number=to)
                    if result["success"]:
                        success = True
                        break
                    last_error = result.get("error")

            if success:
                notification.status = "sent"
                notification.sent_at = now
                notification.last_error = None
                notification.retry_count = 0
                notification.provider = ", ".join(providers_to_use)
                _log_attempt(db, notification, "sending", "sent", True, provider=notification.provider,
                             phone_number=notification.phone_number)
                if notification.service_record_id:
                    sr = db.query(ServiceRecord).filter(ServiceRecord.id == notification.service_record_id).first()
                    if sr:
                        sr.reminder_status = "completed"
            elif awaiting_confirmation:
                notification.status = "sent"
                notification.sent_at = now
                notification.confirmation_status = "pending"
                notification.last_error = last_error
                notification.retry_count = 0
                notification.provider = ", ".join(providers_to_use)
                _log_attempt(db, notification, "sending", "sent", True,
                             error_message=last_error, provider=notification.provider,
                             phone_number=notification.phone_number)
            else:
                notification.retry_count += 1
                notification.last_error = last_error
                notification.failed_at = now

                retry_enabled = settings.get("retry_enabled", "true") == "true"
                max_retries = int(settings.get("retry_max_attempts", "3"))

                if retry_enabled and notification.retry_count < max_retries:
                    notification.status = "pending"
                    notification.scheduled_at = now + timedelta(minutes=int(settings.get("retry_delay_minutes", "5")))
                    notification.failed_at = None
                    _log_attempt(db, notification, "sending", "pending", False,
                                 error_message=last_error, provider=notification.provider,
                                 phone_number=notification.phone_number)
                else:
                    notification.status = "manual_required"
                    _log_attempt(db, notification, "sending", "manual_required", False,
                                 error_message=last_error, provider=notification.provider,
                                 phone_number=notification.phone_number)

            db.commit()

            # Delay before next auto-process cycle
            await asyncio.sleep(delay_seconds)
        finally:
            db.close()

async def send_all_pending(db: Session, provider_filter: Optional[List[str]] = None):
    """Send notifications ONE BY ONE with delay between each to avoid overwhelming SMS Gateway"""
    async with _sms_queue_lock:
        settings = get_settings_dict(db)
        max_hourly = int(settings.get("max_messages_per_hour", "30"))
        max_daily = int(settings.get("max_messages_per_day", "200"))
        max_retries = int(settings.get("retry_max_attempts", "3"))
        retry_enabled = settings.get("retry_enabled", "true") == "true"
        delay_seconds = int(settings.get("delay_between_messages_seconds", "30"))
        
        now = datetime.now()
        
        # Reset stuck notifications first
        stuck_threshold = now - timedelta(minutes=10)
        stuck = db.query(Notification).filter(
            Notification.status == "processing",
            Notification.created_at < stuck_threshold
        ).all()
        for n in stuck:
            n.status = "pending"
            n.retry_count = 0
            n.last_error = None
        if stuck:
            db.commit()
        
        # Get all notifications that are ready to send:
        # 1. status = pending (from scheduled or manual)
        # 2. Either has no scheduled_at OR scheduled_at <= now
        # 3. Has not been sent yet (sent_at is null)
        eligible = db.query(Notification).filter(
            Notification.status == "pending",
            Notification.sent_at.is_(None),
            Notification.failed_at.is_(None),
            or_(
                Notification.scheduled_at <= now,
                Notification.scheduled_at.is_(None)
            )
        ).order_by(Notification.created_at).all()
        
        if not eligible:
            return {"sent": 0, "failed": 0, "total": 0, "message": "لا توجد إشعارات مؤهلة للإرسال"}
        
        # No limits for sms_gateway - free unlimited sending
        
        # Determine providers — sms_gateway only
        if provider_filter:
            providers_to_use = list(provider_filter)
        else:
            providers_to_use = []
            if settings.get("sms_enabled", "true") == "true":
                if settings.get("sms_gateway_url") and settings.get("sms_gateway_username") and settings.get("sms_gateway_password"):
                    providers_to_use.append("sms_gateway")

        if not providers_to_use:
            return {"sent": 0, "failed": 0, "total": 0, "message": "لا يوجد مزود sms_gateway مهيأ"}
        
        log_event(db, "notifications", "send_all_started",
                  f"بدأ إرسال تتابعي للإشعارات",
                  metadata={"providers": providers_to_use, "delay_seconds": delay_seconds})

        sent_count = 0
        failed_count = 0
        max_iterations = min(400, len(eligible))  # Process all notifications
        
        for iteration in range(max_iterations):
            
            notification = db.query(Notification).filter(
                Notification.status == "pending",
                Notification.sent_at.is_(None),
                Notification.failed_at.is_(None),
                or_(
                    Notification.scheduled_at <= now,
                    Notification.scheduled_at.is_(None)
                )
            ).order_by(Notification.created_at).first()
            
            if not notification:
                break
            
            if not _is_valid_phone(notification.phone_number or ""):
                notification.status = "manual_required"
                notification.last_error = "رقم هاتف غير صالح"
                notification.failed_at = now
                _log_attempt(db, notification, "pending", "manual_required", False,
                             error_message="رقم هاتف غير صالح", provider=notification.provider,
                             phone_number=notification.phone_number)
                db.commit()
                failed_count += 1
                continue
            
            print(f"[SMS] Sending notification {notification.id} to {notification.phone_number} ({iteration + 1}/{len(eligible)})")
            
            notification.status = "sending"
            db.commit()
            
            # Determine providers for this notification
            if provider_filter:
                notif_providers = list(provider_filter)
            elif notification.provider == "all" or not notification.provider:
                notif_providers = providers_to_use
            else:
                notif_providers = [notification.provider]
            
            results = []
            success = False
            awaiting_confirmation = False
            last_error = None

            for pname in notif_providers:
                provider = get_sms_provider_by_name(settings, pname)
                if provider:
                    retry_count = int(settings.get("send_retry_attempts", "3"))
                    base_delay = int(settings.get("send_retry_base_delay", "2"))
                    result = await _send_with_retry(provider, notification.phone_number, notification.message, max_retries=retry_count, base_delay=base_delay)
                    
                    if result.get("awaiting_confirmation"):
                        awaiting_confirmation = True
                        last_error = result.get("error", "تم الإرسال - بانتظار تأكيد الاستلام")
                        results.append({
                            "provider": pname,
                            "success": True,
                            "error": last_error,
                            "awaiting_confirmation": True
                        })
                        continue
                    
                    if result.get("pending"):
                        last_error = result.get("error", "Message queued")
                        results.append({
                            "provider": pname,
                            "success": False,
                            "error": last_error,
                            "pending": True
                        })
                        continue
                    
                    results.append({
                        "provider": pname,
                        "success": result["success"],
                        "error": result.get("error")
                    })
                    if result["success"]:
                        success = True
                        if not notification.provider_message_id:
                            provider_message_id = result.get("message_id") or result.get("id")
                            if provider_message_id:
                                notification.provider_message_id = str(provider_message_id)
            
            if success:
                notification.status = "sent"
                notification.sent_at = now
                notification.last_error = None
                notification.failed_at = None
                notification.provider = ", ".join(notif_providers)
                sent_count += 1
                _log_attempt(db, notification, "sending", "sent", True,
                             provider=notification.provider, phone_number=notification.phone_number)
                log_event(db, "notifications", "send_success",
                          f"تم إرسال رسالة إلى {notification.phone_number}",
                          metadata={"notification_id": notification.id, "provider": notification.provider},
                          related_id=notification.id)
                if notification.service_record_id:
                    sr = db.query(ServiceRecord).filter(ServiceRecord.id == notification.service_record_id).first()
                    if sr:
                        sr.reminder_status = "completed"
            elif awaiting_confirmation:
                notification.status = "sent"
                notification.sent_at = now
                notification.confirmation_status = "pending"
                notification.last_error = last_error
                notification.provider = ", ".join(notif_providers)
                sent_count += 1
                _log_attempt(db, notification, "sending", "sent", True,
                             error_message=last_error, provider=notification.provider,
                             phone_number=notification.phone_number)
                log_event(db, "notifications", "send_pending_confirmation",
                          f"تم إرسال رسالة إلى {notification.phone_number} - بانتظار تأكيد الاستلام",
                          metadata={"notification_id": notification.id, "provider": notification.provider, "error": last_error},
                          related_id=notification.id)
            else:
                notification.retry_count += 1
                notification.failed_at = now
                notification.last_error = "; ".join([r.get("error") for r in results if not r.get("success")])

                if retry_enabled and notification.retry_count < max_retries:
                    notification.status = "pending"
                    notification.scheduled_at = now + timedelta(minutes=int(settings.get("retry_delay_minutes", "5")))
                    notification.failed_at = None
                    _log_attempt(db, notification, "sending", "pending", False,
                                 error_message=notification.last_error, provider=notification.provider,
                                 phone_number=notification.phone_number)
                    log_event(db, "notifications", "send_failed_retry",
                              f"فشل إرسال رسالة إلى {notification.phone_number} - ستتم إعادة المحاولة",
                              metadata={"notification_id": notification.id, "error": notification.last_error, "retry_count": notification.retry_count},
                              related_id=notification.id)
                else:
                    notification.status = "manual_required"
                    _log_attempt(db, notification, "sending", "manual_required", False,
                                 error_message=notification.last_error, provider=notification.provider,
                                 phone_number=notification.phone_number)
                    log_event(db, "notifications", "send_failed_manual",
                              f"فشل إرسال رسالة إلى {notification.phone_number} - يحتاج تدخل يدوي",
                              metadata={"notification_id": notification.id, "error": notification.last_error},
                              related_id=notification.id)
                failed_count += 1
            
            db.commit()
            
            # Wait BEFORE next message - show progress
            remaining = len(eligible) - (sent_count + failed_count)
            if remaining > 0:
                print(f"[SMS] Sent {sent_count}, failed {failed_count}. Waiting {delay_seconds}s before next message... ({remaining} remaining)")
                await asyncio.sleep(delay_seconds)
        
        log_event(db, "notifications", "send_all_completed",
                  f"انتهى الإرسال: {sent_count} نجاح، {failed_count} فشل",
                  metadata={"sent": sent_count, "failed": failed_count, "total": sent_count + failed_count})

        return {
            "sent": sent_count,
            "failed": failed_count,
            "total": sent_count + failed_count
        }