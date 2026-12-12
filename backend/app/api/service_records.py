from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import text, exists
from datetime import date, datetime, timedelta
from typing import List, Optional
from ..database import get_db
from ..models.service_records import ServiceRecord
from ..models.customers import Customer
from ..models.products import Product
from ..models.operations import Operation
from ..models.operation_items import OperationItem
from ..models.notifications import Notification
from ..models.notification_logs import NotificationLog
from ..models.settings import AppSettings
from ..schemas.service_records import ServiceRecordCreate, ServiceRecordResponse
from ..services.event_logger import log_event

router = APIRouter(prefix="/service-records", tags=["service-records"])

@router.post("/", response_model=ServiceRecordResponse)
def create_service_record(record: ServiceRecordCreate, db: Session = Depends(get_db)):
    customer = db.query(Customer).filter(Customer.id == record.customer_id).first()
    if not customer:
        raise HTTPException(status_code=404, detail="Customer not found")
    db_record = ServiceRecord(
        customer_id=record.customer_id,
        operation_id=record.operation_id,
        service_type=record.service_type,
        service_date=record.service_date,
        next_service_date=record.next_service_date,
        notes=record.notes,
        reminder_status=record.reminder_status or "pending"
    )
    db.add(db_record)
    db.commit()
    db.refresh(db_record)
    log_event(db, "service_records", "service_record_created",
              f"تم إنشاء سجل صيانة #{db_record.id} للعميل {customer.full_name if customer else '#' + str(db_record.customer_id)} - {db_record.service_type}",
              metadata={"service_record_id": db_record.id, "customer_id": db_record.customer_id, "service_type": db_record.service_type, "next_service_date": db_record.next_service_date.isoformat() if db_record.next_service_date else None},
              related_id=db_record.id)
    return ServiceRecordResponse(
        id=db_record.id,
        customer_id=db_record.customer_id,
        operation_id=db_record.operation_id,
        service_type=db_record.service_type,
        service_date=db_record.service_date,
        next_service_date=db_record.next_service_date,
        notes=db_record.notes,
        reminder_status=db_record.reminder_status,
        created_at=db_record.created_at,
        customer_name=customer.full_name if customer else None
    )

@router.get("/", response_model=dict)
def get_service_records(page: int = 1, size: int = 25, filter: str = None, db: Session = Depends(get_db)):
    skip = (page - 1) * size
    query = db.query(ServiceRecord)
    
    if filter == 'upcoming':
        query = query.filter(ServiceRecord.reminder_status == 'pending')
    elif filter == 'completed':
        query = query.filter(ServiceRecord.reminder_status == 'completed')
    elif filter == 'no-notification':
        subquery = db.query(Notification.service_record_id).filter(Notification.service_record_id == ServiceRecord.id).exists()
        query = query.filter(~subquery)
    elif filter == 'has-notification':
        subquery = db.query(Notification.service_record_id).filter(Notification.service_record_id == ServiceRecord.id).exists()
        query = query.filter(subquery)
    
    total = query.count()
    total_pages = max(1, (total + size - 1) // size)
    page = min(page, total_pages)
    records = query.order_by(ServiceRecord.id).offset(skip).limit(size).all()
    return {
        "items": _enrich_records(records, db),
        "total": total,
        "page": page,
        "size": size,
        "total_pages": total_pages
    }

@router.get("/stats")
def get_service_records_stats(db: Session = Depends(get_db)):
    total = db.query(ServiceRecord).count()
    upcoming = db.query(ServiceRecord).filter(ServiceRecord.reminder_status == "pending").count()
    completed = db.query(ServiceRecord).filter(ServiceRecord.reminder_status == "completed").count()
    
    # استعلام واحد بدل استعلام لكل سجل (كان يأخذ أكثر من ثانية مع آلاف السجلات)
    from sqlalchemy import func
    has_notification = db.query(func.count(func.distinct(Notification.service_record_id))).filter(
        Notification.service_record_id.isnot(None),
        Notification.service_record_id.in_(db.query(ServiceRecord.id))).scalar() or 0
    no_notification = max(0, total - has_notification)

    return {
        "total": total,
        "upcoming": upcoming,
        "completed": completed,
        "no_notification": no_notification,
        "has_notification": has_notification
    }

@router.get("/upcoming", response_model=List[ServiceRecordResponse])
def get_upcoming_records(db: Session = Depends(get_db)):
    thirty_days_from_now = date.today() + timedelta(days=30)
    records = db.query(ServiceRecord).filter(
        ServiceRecord.next_service_date <= thirty_days_from_now,
        ServiceRecord.reminder_status == "pending"
    ).all()
    return _enrich_records(records, db)

@router.get("/completed", response_model=List[ServiceRecordResponse])
def get_completed_records(db: Session = Depends(get_db)):
    records = db.query(ServiceRecord).filter(
        ServiceRecord.reminder_status == "completed"
    ).all()
    return _enrich_records(records, db)

def _enrich_records(records: List[ServiceRecord], db: Session) -> List[ServiceRecordResponse]:
    customer_ids = {r.customer_id for r in records}
    customers = db.query(Customer).filter(Customer.id.in_(customer_ids)).all()
    customer_map = {c.id: c.full_name for c in customers}
    
    result = []
    for r in records:
        result.append(ServiceRecordResponse(
            id=r.id,
            customer_id=r.customer_id,
            operation_id=r.operation_id,
            service_type=r.service_type,
            service_date=r.service_date,
            next_service_date=r.next_service_date,
            notes=r.notes,
            reminder_status=r.reminder_status,
            created_at=r.created_at,
            customer_name=customer_map.get(r.customer_id)
        ))
    return result

@router.get("/customer/{customer_id}", response_model=List[ServiceRecordResponse])
def get_customer_history(customer_id: int, db: Session = Depends(get_db)):
    records = db.query(ServiceRecord).filter(
        ServiceRecord.customer_id == customer_id
    ).order_by(ServiceRecord.service_date.desc()).all()
    customer = db.query(Customer).filter(Customer.id == customer_id).first()
    return [ServiceRecordResponse(
        id=r.id,
        customer_id=r.customer_id,
        operation_id=r.operation_id,
        service_type=r.service_type,
        service_date=r.service_date,
        next_service_date=r.next_service_date,
        notes=r.notes,
        reminder_status=r.reminder_status,
        created_at=r.created_at,
        customer_name=customer.full_name if customer else None
    ) for r in records]

@router.get("/{service_record_id}", response_model=ServiceRecordResponse)
def get_service_record(service_record_id: int, db: Session = Depends(get_db)):
    record = db.query(ServiceRecord).filter(ServiceRecord.id == service_record_id).first()
    if not record:
        raise HTTPException(status_code=404, detail="Service record not found")
    customer = db.query(Customer).filter(Customer.id == record.customer_id).first()
    return ServiceRecordResponse(
        id=record.id,
        customer_id=record.customer_id,
        operation_id=record.operation_id,
        service_type=record.service_type,
        service_date=record.service_date,
        next_service_date=record.next_service_date,
        notes=record.notes,
        reminder_status=record.reminder_status,
        created_at=record.created_at,
        customer_name=customer.full_name if customer else None
    )

@router.put("/{service_record_id}", response_model=ServiceRecordResponse)
def update_service_record(service_record_id: int, record: ServiceRecordCreate, db: Session = Depends(get_db)):
    db_record = db.query(ServiceRecord).filter(ServiceRecord.id == service_record_id).first()
    if not db_record:
        raise HTTPException(status_code=404, detail="Service record not found")
    customer = db.query(Customer).filter(Customer.id == record.customer_id).first()
    if not customer:
        raise HTTPException(status_code=404, detail="Customer not found")
    db_record.customer_id = record.customer_id
    db_record.operation_id = record.operation_id
    db_record.service_type = record.service_type
    db_record.service_date = record.service_date
    db_record.next_service_date = record.next_service_date
    db_record.notes = record.notes
    db_record.reminder_status = record.reminder_status or db_record.reminder_status
    db.commit()
    db.refresh(db_record)
    log_event(db, "service_records", "service_record_updated",
              f"تم تحديث سجل الصيانة #{db_record.id} للعميل {customer.full_name if customer else '#' + str(db_record.customer_id)} - {db_record.service_type}",
              metadata={"service_record_id": db_record.id, "customer_id": db_record.customer_id, "service_type": db_record.service_type, "next_service_date": db_record.next_service_date.isoformat() if db_record.next_service_date else None},
              related_id=db_record.id)
    return ServiceRecordResponse(
        id=db_record.id,
        customer_id=db_record.customer_id,
        operation_id=db_record.operation_id,
        service_type=db_record.service_type,
        service_date=db_record.service_date,
        next_service_date=db_record.next_service_date,
        notes=db_record.notes,
        reminder_status=db_record.reminder_status,
        created_at=db_record.created_at,
        customer_name=customer.full_name if customer else None
    )

@router.put("/{service_record_id}/status", response_model=ServiceRecordResponse)
def update_service_status(service_record_id: int, status: str, db: Session = Depends(get_db)):
    record = db.query(ServiceRecord).filter(ServiceRecord.id == service_record_id).first()
    if not record:
        raise HTTPException(status_code=404, detail="Service record not found")
    record.reminder_status = status
    db.commit()
    db.refresh(record)
    customer = db.query(Customer).filter(Customer.id == record.customer_id).first()
    return ServiceRecordResponse(
        id=record.id,
        customer_id=record.customer_id,
        operation_id=record.operation_id,
        service_type=record.service_type,
        service_date=record.service_date,
        next_service_date=record.next_service_date,
        notes=record.notes,
        reminder_status=record.reminder_status,
        created_at=record.created_at,
        customer_name=customer.full_name if customer else None
    )

@router.post("/{service_record_id}/renew")
def renew_service_record(service_record_id: int, db: Session = Depends(get_db)):
    from ..services.event_logger import log_event
    record = db.query(ServiceRecord).filter(ServiceRecord.id == service_record_id).first()
    if not record:
        raise HTTPException(status_code=404, detail="Service record not found")
    
    record.service_date = date.today()
    record.next_service_date = date.today() + timedelta(days=180)
    record.reminder_status = "pending"
    db.commit()
    db.refresh(record)
    
    notification = db.query(Notification).filter(
        Notification.service_record_id == service_record_id,
        Notification.status.in_(["pending", "scheduled", "manual_required", "failed"])
    ).first()
    
    if notification:
        reminder_date = record.next_service_date - timedelta(days=7)
        notification.status = "scheduled"
        notification.scheduled_at = datetime.combine(reminder_date, datetime.min.time())
        notification.retry_count = 0
        notification.last_error = None
        db.commit()
    
    customer = db.query(Customer).filter(Customer.id == record.customer_id).first()
    log_event(db, "service_records", "service_renewed",
              f"تم تجديد سجل صيانة #{record.id} للعميل {customer.full_name if customer else '#' + str(record.customer_id)}",
              metadata={"service_record_id": record.id, "next_service_date": record.next_service_date.isoformat() if record.next_service_date else None},
              related_id=record.id)
    return ServiceRecordResponse(
        id=record.id,
        customer_id=record.customer_id,
        operation_id=record.operation_id,
        service_type=record.service_type,
        service_date=record.service_date,
        next_service_date=record.next_service_date,
        notes=record.notes,
        reminder_status=record.reminder_status,
        created_at=record.created_at,
        customer_name=customer.full_name if customer else None
    )

@router.post("/generate-notifications")
def generate_maintenance_notifications(db: Session = Depends(get_db)):
    settings = {s.setting_key: s.setting_value for s in db.query(AppSettings).all()}
    lead_days = int(settings.get("notification_lead_days", "10"))
    reminder_template = settings.get("default_reminder_template", "تذكير: صيانة {service_type} للعميل {customer_name} بتاريخ {date}")
    default_provider = settings.get("default_provider", "sms_gateway")
    max_retries = int(settings.get("retry_max_attempts", "3"))

    records = db.query(ServiceRecord).filter(ServiceRecord.reminder_status != "completed").all()
    now = date.today()

    checked = 0
    qualified = 0
    created = 0
    skipped_existing = 0
    skipped_no_phone = 0
    errors = []

    for record in records:
        checked += 1
        try:
            customer = db.query(Customer).filter(Customer.id == record.customer_id).first()
            if not customer or not customer.phone:
                skipped_no_phone += 1
                continue

            existing = db.query(Notification).filter(
                Notification.service_record_id == record.id,
                Notification.status.in_(["pending", "scheduled", "processing"])
            ).first()
            if existing:
                skipped_existing += 1
                continue

            next_date = record.next_service_date
            if not next_date:
                if record.operation_id:
                    operation = db.query(Operation).filter(Operation.id == record.operation_id).first()
                    if operation:
                        item = db.query(OperationItem).filter(OperationItem.operation_id == operation.id).first()
                        if item:
                            product = db.query(Product).filter(Product.id == item.product_id).first()
                            if product and product.service_tracking_interval and product.service_tracking_interval > 0:
                                next_date = record.service_date + timedelta(days=product.service_tracking_interval)
                if not next_date:
                    continue

            days_remaining = (next_date - now).days

            if days_remaining < 0:
                continue

            if days_remaining > lead_days:
                continue

            qualified += 1

            message = reminder_template.format(
                customer_name=customer.full_name or "",
                date=next_date.isoformat(),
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
                max_retries=max_retries,
                provider=default_provider,
                scheduled_at=None
            )
            db.add(notification)
            db.flush()
            db.refresh(notification)

            log_entry = NotificationLog(
                notification_id=notification.id,
                attempt_number=0,
                provider=notification.provider,
                phone_number=notification.phone_number,
                status_before=None,
                status_after="pending",
                success=True,
                error_message=None,
                api_response="Maintenance notification generated manually",
                created_at=datetime.now()
            )
            db.add(log_entry)
            created += 1

        except Exception as e:
            errors.append(f"Record #{record.id}: {str(e)}")
            continue

    if created > 0:
        db.commit()

    log_event(db, "notifications", "maintenance_notifications_generated",
              f"تم إنشاء {created} إشعار صيانة تلقائي",
              metadata={
                  "checked": checked,
                  "qualified": qualified,
                  "created": created,
                  "skipped_existing": skipped_existing,
                  "skipped_no_phone": skipped_no_phone,
                  "errors": errors
              })

    return {
        "checked": checked,
        "qualified": qualified,
        "created": created,
        "skipped_existing": skipped_existing,
        "skipped_no_phone": skipped_no_phone,
        "errors": errors
    }
@router.delete("/{service_record_id}")
def delete_service_record(service_record_id: int, db: Session = Depends(get_db)):
    record = db.query(ServiceRecord).filter(ServiceRecord.id == service_record_id).first()
    if not record:
        raise HTTPException(status_code=404, detail="Service record not found")
    try:
        db.query(Notification).filter(Notification.service_record_id == service_record_id).delete(synchronize_session=False)
        
        sr_id = record.id
        sr_customer = record.customer_id
        sr_type = record.service_type
        
        db.delete(record)
        db.commit()
        
        log_event(db, "service_records", "service_record_deleted",
                  f"تم حذف سجل الصيانة #{sr_id} للعميل {sr_customer} - {sr_type}",
                  metadata={"service_record_id": sr_id, "customer_id": sr_customer, "service_type": sr_type},
                  related_id=sr_id)
        
        return {"message": "Service record deleted"}
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Error deleting service record: {str(e)}")