from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from datetime import date, datetime, timedelta
from typing import List, Optional
from ..database import get_db
from ..models.operations import Operation
from ..models.operation_items import OperationItem
from ..models.products import Product
from ..models.customers import Customer, CustomerDefaultPurchase
from ..models.service_records import ServiceRecord
from ..models.notifications import Notification
from ..models.settings import AppSettings
from ..models.expenses import Expense
from ..schemas.operations import OperationCreate, OperationResponse, OperationItemResponse
from ..services.event_logger import log_event

router = APIRouter(prefix="/operations", tags=["operations"])

TYPE_LABELS = {"SALE": "بيع", "EXTINGUISHER_INSPECTION": "فحص طفاية", "EXTINGUISHER_REFILL": "إعادة شحن"}
INSPECTION_PRICE = 25
REFILL_PRICE = 60


def create_service_record(customer_id: int, operation_id: int, service_type: str, db: Session,
                          interval_days: Optional[int] = None, commit: bool = True):
    """Create a service record without automatic notification.

    ``interval_days`` defaults to the product's ``service_tracking_interval``
    or 180 when not specified. When ``commit`` is False, only ``db.flush()``
    is used so the caller can batch multiple changes into a single commit.
    """
    if interval_days is None or interval_days <= 0:
        interval_days = 180
    next_service = date.today() + timedelta(days=interval_days)
    record = ServiceRecord(
        customer_id=customer_id,
        operation_id=operation_id,
        service_type=service_type,
        service_date=date.today(),
        next_service_date=next_service,
        reminder_status="pending"
    )
    db.add(record)
    if commit:
        db.commit()
        db.refresh(record)
    else:
        db.flush()
    return record


def create_operation_notification(customer_id: int, message: str, db: Session):
    """Create an immediate notification (status=pending) for the customer.

    The background SMS worker will pick it up and send it automatically.
    """
    customer = db.query(Customer).filter(Customer.id == customer_id).first()
    if not customer or not customer.phone:
        return None

    settings_dict = {s.setting_key: s.setting_value for s in db.query(AppSettings).all()}
    notification = Notification(
        customer_id=customer_id,
        phone_number=customer.phone,
        title="إشعار عملية",
        message=message,
        status="pending",
        retry_count=0,
        max_retries=int(settings_dict.get("retry_max_attempts", "3")),
        provider=settings_dict.get("default_provider", "sms_gateway")
    )
    db.add(notification)
    db.commit()
    db.refresh(notification)
    return notification

@router.get("/", response_model=dict)
def get_operations(page: int = 1, size: int = 25, search: Optional[str] = None,
                   customer_id: Optional[int] = None, operation_type: Optional[str] = None,
                   db: Session = Depends(get_db)):
    from sqlalchemy import or_, func, cast, String as SAString
    query = db.query(Operation)
    if customer_id is not None:
        query = query.filter(Operation.customer_id == customer_id)
    if operation_type:
        query = query.filter(Operation.operation_type == operation_type)
    if search and search.strip():
        q = search.strip().lstrip('#')
        like = f"%{q.lower()}%"
        type_hits = [k for k, v in TYPE_LABELS.items() if q in v]
        short_number = q.isdigit() and len(q) < 6  # رقم قصير = رقم عملية
        cust_filter = func.lower(Customer.full_name).like(like)
        if not short_number:
            cust_filter = or_(cust_filter, Customer.phone.like(f"%{q}%"))
        cust_ids = [c.id for c in db.query(Customer.id).filter(cust_filter).all()]
        conds = [Operation.customer_id.in_(cust_ids)] if cust_ids else []
        if q.isdigit():
            conds.append(Operation.id == int(q))
        if type_hits:
            conds.append(Operation.operation_type.in_(type_hits))
        if '-' in q and len(q) >= 4:  # تاريخ مثل 2026-12
            conds.append(cast(Operation.created_at, SAString).like(f"{q}%"))
        if not conds:
            conds.append(Operation.id == -1)
        query = query.filter(or_(*conds))
    total = query.count()
    total_pages = max(1, (total + size - 1) // size)
    page = max(1, min(page, total_pages))
    skip = (page - 1) * size
    # الأحدث أولاً
    operations = query.order_by(Operation.id.desc()).offset(skip).limit(size).all()
    ids = {o.customer_id for o in operations if o.customer_id}
    customers = db.query(Customer).filter(Customer.id.in_(ids)).all() if ids else []
    customer_map = {c.id: (c.full_name or c.phone) for c in customers}
    result = [OperationResponse(
        id=o.id, customer_id=o.customer_id, operation_type=o.operation_type,
        total_amount=float(o.total_amount), created_at=o.created_at,
        customer_name=customer_map.get(o.customer_id), items=None) for o in operations]
    return {"items": result, "total": total, "page": page, "size": size, "total_pages": total_pages}

@router.get("/{operation_id}")
def get_operation(operation_id: int, db: Session = Depends(get_db)):
    operation = db.query(Operation).filter(Operation.id == operation_id).first()
    if not operation:
        raise HTTPException(status_code=404, detail="Operation not found")
    
    customer = db.query(Customer).filter(Customer.id == operation.customer_id).first()
    customer_name = (customer.full_name or customer.phone) if customer else None
    
    items = db.query(OperationItem).filter(OperationItem.operation_id == operation_id).all()
    items_data = [
        {
            "id": item.id,
            "operation_id": item.operation_id,
            "product_id": item.product_id,
            "quantity": item.quantity,
            "unit_price": float(item.unit_price),
            "total_price": float(item.total_price)
        }
        for item in items
    ]
    
    return {
        "id": operation.id,
        "customer_id": operation.customer_id,
        "operation_type": operation.operation_type,
        "total_amount": float(operation.total_amount),
        "created_at": operation.created_at.isoformat() if hasattr(operation.created_at, 'isoformat') else str(operation.created_at),
        "customer_name": customer_name,
        "items": items_data
    }


# ─── منطق مشترك لإنشاء/تعديل/حذف العمليات ───────────────────────────────────
# أنواع العمليات التي تُخرج سلعاً من المخزون (البيع والشحن يستهلكان منتجات).
STOCK_OUT_TYPES = ("SALE", "EXTINGUISHER_REFILL")
SERVICE_TYPES = ("EXTINGUISHER_INSPECTION", "EXTINGUISHER_REFILL")


def _validate_customer(op: OperationCreate, db: Session):
    if op.customer_id is None and op.operation_type in SERVICE_TYPES:
        raise HTTPException(status_code=400, detail="هذا النوع من العمليات يتطلب اختيار عميل")
    if op.customer_id is None:
        return None
    customer = db.query(Customer).filter(Customer.id == op.customer_id).first()
    if not customer:
        raise HTTPException(status_code=404, detail="العميل غير موجود")
    return customer


def _restore_stock(operation: Operation, db: Session):
    """يعيد كميات بنود العملية إلى المخزون (عند الحذف أو قبل التعديل)."""
    if operation.operation_type not in STOCK_OUT_TYPES:
        return
    for it in db.query(OperationItem).filter(OperationItem.operation_id == operation.id).all():
        product = db.query(Product).filter(Product.id == it.product_id).first()
        if product:
            product.quantity = (product.quantity or 0) + (it.quantity or 0)


def _build_items(op: OperationCreate, db: Session):
    """يتحقق من البنود، يخصم المخزون، ويرجع (البنود, المجموع, تكلفة الشراء, المنتجات)."""
    items_data = op.items or []
    if not items_data:
        raise HTTPException(status_code=400, detail="يجب إضافة منتج واحد على الأقل")
    total, cost, saved, products = 0.0, 0.0, [], []
    for item in items_data:
        product = db.query(Product).filter(Product.id == item.product_id).first()
        if not product:
            raise HTTPException(status_code=404, detail=f"المنتج #{item.product_id} غير موجود")
        qty = item.quantity if item.quantity and item.quantity > 0 else 1
        # السعر 0 مسموح (هدية/خصم كامل) — نرجع لسعر المنتج فقط إذا لم يُرسل سعر
        price = float(item.unit_price) if item.unit_price is not None else float(product.price or 0)
        if price < 0:
            raise HTTPException(status_code=400, detail="سعر الوحدة لا يمكن أن يكون سالباً")
        if op.operation_type in STOCK_OUT_TYPES:
            if (product.quantity or 0) < qty:
                raise HTTPException(status_code=400,
                                    detail=f"المخزون غير كافٍ لـ «{product.name}» (المتوفر: {product.quantity or 0})")
            product.quantity = (product.quantity or 0) - qty
        line = price * qty
        total += line
        cost += float(product.cost_price or 0) * qty
        saved.append(OperationItem(product_id=product.id, quantity=qty, unit_price=price, total_price=line))
        products.append(product)
    return saved, round(total, 2), round(cost, 2), products


def _service_interval(products) -> Optional[int]:
    days = [p.service_tracking_interval for p in products
            if p.requires_service_tracking and p.service_tracking_interval and p.service_tracking_interval > 0]
    return max(days) if days else None


def _create_service_records(op_type: str, customer_id: Optional[int], operation_id: int, products, db: Session):
    """أي عملية فيها منتج «يتطلب متابعة» تنشئ سجل صيانة → إشعار في وقته."""
    if customer_id is None:
        return
    interval = _service_interval(products)
    if op_type == "SALE":
        if interval is not None:
            create_service_record(customer_id, operation_id, "INSPECTION", db, interval_days=interval, commit=False)
    elif op_type == "EXTINGUISHER_INSPECTION":
        create_service_record(customer_id, operation_id, "INSPECTION", db, interval_days=interval, commit=False)
    elif op_type == "EXTINGUISHER_REFILL":
        create_service_record(customer_id, operation_id, "REFILL", db, interval_days=interval, commit=False)


def _sync_expense(operation_id: int, op_type: str, cost: float, n_items: int, db: Session):
    db.query(Expense).filter(Expense.operation_id == operation_id).delete(synchronize_session=False)
    if cost > 0:
        db.add(Expense(
            amount=cost, category="مشتريات",
            description=f"تكلفة شراء - عملية {TYPE_LABELS.get(op_type, op_type)} #{operation_id}",
            expense_date=datetime.now(), operation_id=operation_id, notes=f"عدد المنتجات: {n_items}"
        ))


def _response(operation: Operation, customer, db: Session) -> OperationResponse:
    items = db.query(OperationItem).filter(OperationItem.operation_id == operation.id).all()
    return OperationResponse(
        id=operation.id, customer_id=operation.customer_id, operation_type=operation.operation_type,
        total_amount=float(operation.total_amount), created_at=operation.created_at,
        customer_name=(customer.full_name or customer.phone) if customer else None,
        items=[OperationItemResponse(id=it.id, operation_id=it.operation_id, product_id=it.product_id,
                                     quantity=it.quantity, unit_price=float(it.unit_price),
                                     total_price=float(it.total_price)) for it in items]
    )


def _customer_label(customer):
    return ((customer.full_name or customer.phone) if customer else None) or "بدون عميل (بيع سريع)"


@router.post("/", response_model=OperationResponse)
def create_operation(op: OperationCreate, db: Session = Depends(get_db)):
    customer = _validate_customer(op, db)
    try:
        saved, total, cost, products = _build_items(op, db)
        db_op = Operation(customer_id=op.customer_id, operation_type=op.operation_type, total_amount=total)
        db.add(db_op)
        db.flush()
        for it in saved:
            it.operation_id = db_op.id
            db.add(it)
        db.flush()
        _create_service_records(op.operation_type, op.customer_id, db_op.id, products, db)
        _sync_expense(db_op.id, op.operation_type, cost, len(saved), db)
        log_event(db, "operations", "operation_created",
                  f"تم إنشاء عملية {TYPE_LABELS.get(op.operation_type, op.operation_type)} #{db_op.id} للعميل {_customer_label(customer)} بقيمة {total} دج",
                  metadata={"operation_id": db_op.id, "operation_type": op.operation_type, "total": total, "customer_id": op.customer_id},
                  related_id=db_op.id, commit=False)
        db.commit()
    except HTTPException:
        db.rollback()
        raise
    db.refresh(db_op)
    return _response(db_op, customer, db)


@router.put("/{operation_id}", response_model=OperationResponse)
def update_operation(operation_id: int, op: OperationCreate, db: Session = Depends(get_db)):
    operation = db.query(Operation).filter(Operation.id == operation_id).first()
    if not operation:
        raise HTTPException(status_code=404, detail="العملية غير موجودة")
    customer = _validate_customer(op, db)
    try:
        if op.items is not None:
            # نعيد المخزون القديم ثم نطبّق البنود الجديدة → المخزون يبقى صحيحاً
            _restore_stock(operation, db)
            db.query(OperationItem).filter(OperationItem.operation_id == operation_id).delete(synchronize_session=False)
            saved, total, cost, products = _build_items(op, db)
            for it in saved:
                it.operation_id = operation_id
                db.add(it)
            operation.total_amount = total
            _sync_expense(operation_id, op.operation_type, cost, len(saved), db)
        elif op.operation_type != operation.operation_type and (
                (op.operation_type in STOCK_OUT_TYPES) != (operation.operation_type in STOCK_OUT_TYPES)):
            raise HTTPException(status_code=400, detail="لتغيير نوع العملية أرسل البنود أيضاً")
        operation.customer_id = op.customer_id
        operation.operation_type = op.operation_type
        # إذا تغيّر العميل، ننقل سجلات الصيانة المرتبطة إليه
        if op.customer_id is not None:
            db.query(ServiceRecord).filter(ServiceRecord.operation_id == operation_id).update(
                {"customer_id": op.customer_id}, synchronize_session=False)
        log_event(db, "operations", "operation_updated",
                  f"تم تحديث العملية #{operation.id} للعميل {_customer_label(customer)} - {operation.operation_type} - {float(operation.total_amount)} دج",
                  metadata={"operation_id": operation.id, "customer_id": operation.customer_id, "operation_type": operation.operation_type, "total_amount": float(operation.total_amount)},
                  related_id=operation.id, commit=False)
        db.commit()
    except HTTPException:
        db.rollback()
        raise
    db.refresh(operation)
    return _response(operation, customer, db)


@router.delete("/{operation_id}")
def delete_operation(operation_id: int, db: Session = Depends(get_db)):
    operation = db.query(Operation).filter(Operation.id == operation_id).first()
    if not operation:
        raise HTTPException(status_code=404, detail="العملية غير موجودة")
    try:
        _restore_stock(operation, db)  # إرجاع الكميات للمخزون
        db.query(OperationItem).filter(OperationItem.operation_id == operation_id).delete(synchronize_session=False)
        for sr in db.query(ServiceRecord).filter(ServiceRecord.operation_id == operation_id).all():
            db.query(Notification).filter(Notification.service_record_id == sr.id).delete(synchronize_session=False)
            db.delete(sr)
        db.query(Expense).filter(Expense.operation_id == operation_id).delete(synchronize_session=False)
        db.flush()
        op_id, op_customer, op_type, op_total = operation.id, operation.customer_id, operation.operation_type, float(operation.total_amount)
        db.delete(operation)
        log_event(db, "operations", "operation_deleted",
                  f"تم حذف العملية #{op_id} للعميل {op_customer if op_customer else 'بدون عميل (بيع سريع)'} - {op_type} - {op_total} دج",
                  metadata={"operation_id": op_id, "customer_id": op_customer, "operation_type": op_type, "total_amount": op_total},
                  related_id=op_id, commit=False)
        db.commit()
        return {"message": "deleted"}
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"خطأ في حذف العملية: {str(e)}")


@router.post("/quick-sale/{customer_id}", response_model=OperationResponse)
def quick_sale_from_defaults(customer_id: int, db: Session = Depends(get_db)):
    """عملية بيع سريعة من قائمة المشتريات الافتراضية للعميل."""
    defaults = db.query(CustomerDefaultPurchase).filter(CustomerDefaultPurchase.customer_id == customer_id).all()
    if not defaults:
        raise HTTPException(status_code=400, detail="لا توجد قائمة مشتريات افتراضية لهذا العميل")
    from ..schemas.operations import OperationItemCreate
    op = OperationCreate(customer_id=customer_id, operation_type="SALE", items=[
        OperationItemCreate(product_id=d.product_id, quantity=d.quantity or 1,
                            unit_price=float(d.unit_price) if d.unit_price is not None else None)
        for d in defaults])
    return create_operation(op, db)
