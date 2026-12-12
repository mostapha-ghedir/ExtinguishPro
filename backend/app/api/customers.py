from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import or_, func
from typing import List
from ..database import get_db
from ..models.customers import Customer, CustomerDefaultPurchase
from ..models.products import Product
from ..schemas.customers import CustomerCreate, CustomerResponse, CustomerUpdate, CustomerDefaultPurchaseCreate, CustomerDefaultPurchaseResponse
from ..services.event_logger import log_event

router = APIRouter(prefix="/customers", tags=["customers"])

@router.get("/", response_model=dict)
def get_customers(search: str = None, customer_type: str = None, page: int = 1, size: int = 25, db: Session = Depends(get_db)):
    query = db.query(Customer)
    if search:
        search_lower = f"%{search.lower()}%"
        query = query.filter(
            or_(
                func.lower(Customer.full_name).like(search_lower),
                func.lower(Customer.phone).like(search_lower),
                func.lower(Customer.nis).like(search_lower),
                func.lower(Customer.nif).like(search_lower),
                func.lower(Customer.commercial_register).like(search_lower),
            )
        )
    if customer_type:
        query = query.filter(Customer.customer_type == customer_type)
    total = query.count()
    total_pages = max(1, (total + size - 1) // size)
    page = min(page, total_pages)
    skip = (page - 1) * size
    customers = query.order_by(Customer.id).offset(skip).limit(size).all()
    return {
        "items": [CustomerResponse(
            id=c.id,
            full_name=c.full_name,
            phone=c.phone,
            customer_type=c.customer_type,
            address=c.address,
            nis=c.nis,
            nif=c.nif,
            commercial_register=c.commercial_register,
            bank_account=c.bank_account,
            created_at=c.created_at
        ) for c in customers],
        "total": total,
        "page": page,
        "size": size,
        "total_pages": total_pages
    }

@router.post("/", response_model=CustomerResponse)
def create_customer(customer: CustomerCreate, db: Session = Depends(get_db)):
    if customer.phone:
        existing = db.query(Customer).filter(Customer.phone == customer.phone).first()
        if existing:
            raise HTTPException(status_code=400, detail="رقم الهاتف مستعمل من طرف عميل آخر")
    db_customer = Customer(
        full_name=customer.full_name,
        phone=customer.phone,
        customer_type=customer.customer_type,
        address=customer.address,
        nis=customer.nis,
        nif=customer.nif,
        commercial_register=customer.commercial_register,
        bank_account=customer.bank_account
    )
    db.add(db_customer)
    db.commit()
    db.refresh(db_customer)
    display_name = db_customer.full_name or db_customer.phone or f"#{db_customer.id}"
    log_event(db, "customers", "customer_created",
              f"تم إنشاء عميل جديد: {display_name}",
              metadata={"customer_id": db_customer.id, "customer_name": display_name, "customer_type": db_customer.customer_type},
              related_id=db_customer.id)
    return CustomerResponse(
        id=db_customer.id,
        full_name=db_customer.full_name,
        phone=db_customer.phone,
        customer_type=db_customer.customer_type,
        address=db_customer.address,
        nis=db_customer.nis,
        nif=db_customer.nif,
        commercial_register=db_customer.commercial_register,
        bank_account=db_customer.bank_account,
        created_at=db_customer.created_at
    )

@router.delete("/{customer_id}")
def delete_customer(customer_id: int, db: Session = Depends(get_db)):
    customer = db.query(Customer).filter(Customer.id == customer_id).first()
    if not customer:
        raise HTTPException(status_code=404, detail="العميل غير موجود")
    display_name = customer.full_name or customer.phone or f"#{customer.id}"
    db.query(CustomerDefaultPurchase).filter(CustomerDefaultPurchase.customer_id == customer_id).delete(synchronize_session=False)
    # نحتفظ بالعمليات (تاريخ المبيعات والمالية) لكن نفصلها عن العميل المحذوف،
    # ونحذف سجلات الصيانة والإشعارات الخاصة به حتى لا تبقى إشعارات يتيمة.
    from ..models.operations import Operation
    from ..models.service_records import ServiceRecord
    from ..models.notifications import Notification
    db.query(Operation).filter(Operation.customer_id == customer_id).update({"customer_id": None}, synchronize_session=False)
    sr_ids = [r.id for r in db.query(ServiceRecord.id).filter(ServiceRecord.customer_id == customer_id).all()]
    if sr_ids:
        db.query(Notification).filter(Notification.service_record_id.in_(sr_ids)).delete(synchronize_session=False)
    db.query(Notification).filter(Notification.customer_id == customer_id).delete(synchronize_session=False)
    db.query(ServiceRecord).filter(ServiceRecord.customer_id == customer_id).delete(synchronize_session=False)
    db.flush()
    db.delete(customer)
    db.commit()
    log_event(db, "customers", "customer_deleted",
              f"تم حذف العميل: {display_name}",
              metadata={"customer_id": customer.id, "customer_name": display_name},
              related_id=customer.id)
    return {"message": "Customer deleted"}

@router.get("/{customer_id}", response_model=CustomerResponse)
def get_customer(customer_id: int, db: Session = Depends(get_db)):
    customer = db.query(Customer).filter(Customer.id == customer_id).first()
    if not customer:
        raise HTTPException(status_code=404, detail="العميل غير موجود")
    return CustomerResponse(
        id=customer.id,
        full_name=customer.full_name,
        phone=customer.phone,
        customer_type=customer.customer_type,
        address=customer.address,
        nis=customer.nis,
        nif=customer.nif,
        commercial_register=customer.commercial_register,
        bank_account=customer.bank_account,
        created_at=customer.created_at
    )

@router.put("/{customer_id}", response_model=CustomerResponse)
def update_customer(customer_id: int, customer_update: CustomerUpdate, db: Session = Depends(get_db)):
    customer = db.query(Customer).filter(Customer.id == customer_id).first()
    if not customer:
        raise HTTPException(status_code=404, detail="العميل غير موجود")
    
    if customer_update.phone is not None:
        customer_update.phone = customer_update.phone.strip() or None
    if customer_update.phone:
        existing = db.query(Customer).filter(Customer.phone == customer_update.phone, Customer.id != customer_id).first()
        if existing:
            raise HTTPException(status_code=400, detail="رقم الهاتف مستعمل من طرف عميل آخر")
    
    data = customer_update.model_dump(exclude_unset=True)
    for field, value in data.items():
        setattr(customer, field, value)

    final_name = (customer.full_name or "").strip()
    final_phone = (customer.phone or "").strip()
    if not final_name and not final_phone:
        raise HTTPException(status_code=400, detail="أدخل الاسم أو رقم الهاتف على الأقل")
    customer.full_name = final_name or None
    customer.phone = final_phone or None

    db.commit()
    db.refresh(customer)
    display_name = customer.full_name or customer.phone or f"#{customer.id}"
    log_event(db, "customers", "customer_updated",
              f"تم تحديث بيانات العميل: {display_name}",
              metadata={"customer_id": customer.id, "customer_name": display_name, "customer_type": customer.customer_type},
              related_id=customer.id)
    return CustomerResponse(
        id=customer.id,
        full_name=customer.full_name,
        phone=customer.phone,
        customer_type=customer.customer_type,
        address=customer.address,
        nis=customer.nis,
        nif=customer.nif,
        commercial_register=customer.commercial_register,
        bank_account=customer.bank_account,
        created_at=customer.created_at
    )

# ── DEFAULT PURCHASES (قائمة المشتريات الافتراضية) ──
@router.get("/{customer_id}/default-purchases", response_model=List[CustomerDefaultPurchaseResponse])
def get_customer_default_purchases(customer_id: int, db: Session = Depends(get_db)):
    customer = db.query(Customer).filter(Customer.id == customer_id).first()
    if not customer:
        raise HTTPException(status_code=404, detail="العميل غير موجود")
    items = db.query(CustomerDefaultPurchase).filter(CustomerDefaultPurchase.customer_id == customer_id).all()
    return [CustomerDefaultPurchaseResponse(
        id=p.id,
        customer_id=p.customer_id,
        product_id=p.product_id,
        quantity=p.quantity,
        unit_price=float(p.unit_price),
        created_at=p.created_at
    ) for p in items]

@router.post("/{customer_id}/default-purchases", response_model=CustomerDefaultPurchaseResponse)
def add_customer_default_purchase(customer_id: int, purchase: CustomerDefaultPurchaseCreate, db: Session = Depends(get_db)):
    customer = db.query(Customer).filter(Customer.id == customer_id).first()
    if not customer:
        raise HTTPException(status_code=404, detail="العميل غير موجود")
    product = db.query(Product).filter(Product.id == purchase.product_id).first()
    if not product:
        raise HTTPException(status_code=404, detail=f"المنتج #{purchase.product_id} غير موجود")
    
    price = purchase.unit_price if purchase.unit_price is not None else float(product.price or 0)
    
    db_purchase = CustomerDefaultPurchase(
        customer_id=customer_id,
        product_id=purchase.product_id,
        quantity=purchase.quantity,
        unit_price=price
    )
    db.add(db_purchase)
    db.commit()
    db.refresh(db_purchase)
    return CustomerDefaultPurchaseResponse(
        id=db_purchase.id,
        customer_id=db_purchase.customer_id,
        product_id=db_purchase.product_id,
        quantity=db_purchase.quantity,
        unit_price=float(db_purchase.unit_price),
        created_at=db_purchase.created_at
    )

@router.put("/{customer_id}/default-purchases/{purchase_id}", response_model=CustomerDefaultPurchaseResponse)
def update_customer_default_purchase(customer_id: int, purchase_id: int, purchase: CustomerDefaultPurchaseCreate, db: Session = Depends(get_db)):
    db_purchase = db.query(CustomerDefaultPurchase).filter(
        CustomerDefaultPurchase.id == purchase_id,
        CustomerDefaultPurchase.customer_id == customer_id
    ).first()
    if not db_purchase:
        raise HTTPException(status_code=404, detail="Default purchase not found")
    
    product = db.query(Product).filter(Product.id == purchase.product_id).first()
    if not product:
        raise HTTPException(status_code=404, detail=f"المنتج #{purchase.product_id} غير موجود")
    
    db_purchase.product_id = purchase.product_id
    db_purchase.quantity = purchase.quantity
    db_purchase.unit_price = purchase.unit_price if purchase.unit_price is not None else float(product.price or 0)
    
    db.commit()
    db.refresh(db_purchase)
    return CustomerDefaultPurchaseResponse(
        id=db_purchase.id,
        customer_id=db_purchase.customer_id,
        product_id=db_purchase.product_id,
        quantity=db_purchase.quantity,
        unit_price=float(db_purchase.unit_price),
        created_at=db_purchase.created_at
    )

@router.delete("/{customer_id}/default-purchases/{purchase_id}")
def delete_customer_default_purchase(customer_id: int, purchase_id: int, db: Session = Depends(get_db)):
    db_purchase = db.query(CustomerDefaultPurchase).filter(
        CustomerDefaultPurchase.id == purchase_id,
        CustomerDefaultPurchase.customer_id == customer_id
    ).first()
    if not db_purchase:
        raise HTTPException(status_code=404, detail="Default purchase not found")
    db.delete(db_purchase)
    db.commit()
    return {"message": "deleted"}