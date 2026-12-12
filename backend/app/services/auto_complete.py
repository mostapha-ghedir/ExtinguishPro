"""إكمال سجل الصيانة تلقائياً عند التأكد من إرسال إشعاره.

القاعدة: عندما تصبح حالة إشعار مرتبط بسجل صيانة «تم الإرسال/تم التأكيد/أُرسل يدوياً»
تتحول حالة السجل إلى «منجز» (completed) دون تدخل المستخدم، وإذا تراجعت حالة الإشعار
(لم يصل مثلاً) ولم يوجد إشعار ناجح آخر لنفس السجل يعود السجل إلى «قادم».

نستعمل حدث before_flush حتى تعمل القاعدة في كل المسارات (إرسال تلقائي، يدوي، تأكيد، تعديل حالة...)
دون الحاجة لتعديل كل دالة على حدة.
"""
from sqlalchemy import event, inspect
from sqlalchemy.orm import Session

DONE = {"sent", "confirmed", "manual_sent"}


def _is_done(status, confirmation_status):
    """إرسال مؤكد: تأكيد/إرسال يدوي، أو إرسال ناجح غير معلّق بانتظار تأكيد الوصول."""
    if status in ("confirmed", "manual_sent"):
        return True
    return status == "sent" and confirmation_status != "pending"


def _old_new(n, attr):
    h = inspect(n).attrs[attr].history
    new = h.added[0] if h.added else getattr(n, attr)
    old = h.deleted[0] if h.deleted else new
    return old, new


def register():
    from ..models.notifications import Notification
    from ..models.service_records import ServiceRecord

    @event.listens_for(Session, "before_flush")
    def _auto_complete(session, flush_context, instances):
        for obj in list(session.new) + list(session.dirty):
            if not isinstance(obj, Notification) or not obj.service_record_id:
                continue
            os_, ns = _old_new(obj, "status")
            oc, nc = _old_new(obj, "confirmation_status")
            is_new = obj in session.new
            if not is_new and os_ == ns and oc == nc:
                continue
            sr = session.get(ServiceRecord, obj.service_record_id)
            if sr is None:
                continue
            now_done = _is_done(ns, nc)
            was_done = False if is_new else _is_done(os_, oc)
            if now_done:
                if sr.reminder_status != "completed":
                    sr.reminder_status = "completed"
            elif was_done and sr.reminder_status == "completed":
                # تراجع الإشعار (لم يصل مثلاً): نعيد السجل «قادم» إلا إذا وُجد إشعار مؤكد آخر
                others = session.query(Notification).filter(
                    Notification.service_record_id == sr.id, Notification.id != obj.id,
                    Notification.status.in_(list(DONE))).all()
                if not any(_is_done(o.status, o.confirmation_status) for o in others):
                    sr.reminder_status = "pending"
