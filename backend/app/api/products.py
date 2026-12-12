from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session
from typing import List
import shutil
import os
import uuid

from ..database import get_db
from ..models.products import Product
from ..models.notifications import Notification
from ..schemas.products import ProductCreate, ProductUpdate, ProductResponse
from ..services.event_logger import log_event

router = APIRouter(prefix="/products", tags=["products"])
    
UPLOAD_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), "uploads")

@router.post("/upload-temp")
async def upload_temp_image(file: UploadFile = File(...)):
    os.makedirs(UPLOAD_DIR, exist_ok=True)
    
    ext = os.path.splitext(file.filename)[1]
    filename = f"{uuid.uuid4()}{ext}"
    file_path = os.path.join(UPLOAD_DIR, filename)
    
    with open(file_path, "wb") as f:
        shutil.copyfileobj(file.file, f)
    
    return {"url": f"/uploads/{filename}"}

@router.get("/", response_model=dict)
def get_products(page: int = 1, size: int = 25, category: str = None, db: Session = Depends(get_db)):
    skip = (page - 1) * size
    query = db.query(Product)
    if category:
        query = query.filter(Product.category == category)
    total = query.count()
    total_pages = max(1, (total + size - 1) // size)
    page = min(page, total_pages)
    products = query.order_by(Product.id).offset(skip).limit(size).all()
    result = []
    for p in products:
        result.append({
            "id": p.id,
            "name": p.name,
            "category": p.category,
            "price": float(p.price),
            "cost_price": float(p.cost_price),
            "quantity": p.quantity,
            "min_quantity": p.min_quantity,
            "image": p.image,
            "emoji": p.emoji or '🧯',
            "requires_service_tracking": p.requires_service_tracking if p.requires_service_tracking is not None else 0,
            "service_tracking_interval": p.service_tracking_interval if p.service_tracking_interval is not None else 0,
            "created_at": p.created_at
        })
    return {
        "items": result,
        "total": total,
        "page": page,
        "size": size,
        "total_pages": total_pages
    }

@router.post("/", response_model=ProductResponse)
def create_product(product: ProductCreate, db: Session = Depends(get_db)):
    db_product = Product(
        name=product.name,
        category=product.category,
        price=product.price,
        cost_price=product.cost_price,
        quantity=product.quantity,
        min_quantity=product.min_quantity,
        image=product.image,
        emoji=product.emoji or '🧯',
        requires_service_tracking=product.requires_service_tracking or 0,
        service_tracking_interval=product.service_tracking_interval or 0
    )
    db.add(db_product)
    db.commit()
    db.refresh(db_product)
    log_event(db, "products", "product_created",
              f"تم إنشاء منتج جديد: {db_product.name}",
              metadata={"product_id": db_product.id, "product_name": db_product.name, "category": db_product.category, "price": float(db_product.price)},
              related_id=db_product.id)
    return ProductResponse(
        id=db_product.id,
        name=db_product.name,
        category=db_product.category,
        price=float(db_product.price),
        cost_price=float(db_product.cost_price),
        quantity=db_product.quantity,
        min_quantity=db_product.min_quantity,
        image=db_product.image,
        emoji=db_product.emoji or '🧯',
        requires_service_tracking=db_product.requires_service_tracking if db_product.requires_service_tracking is not None else 0,
        service_tracking_interval=db_product.service_tracking_interval if db_product.service_tracking_interval is not None else 0,
        created_at=db_product.created_at
    )

@router.put("/{product_id}", response_model=ProductResponse)
def update_product(product_id: int, product_update: ProductUpdate, db: Session = Depends(get_db)):
    product = db.query(Product).filter(Product.id == product_id).first()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    
    data = product_update.model_dump(exclude_unset=True)
    
    if data.get("quantity_increment"):
        product.quantity += data["quantity_increment"]
        del data["quantity_increment"]
    
    for field, value in data.items():
        if field != "quantity_increment":
            setattr(product, field, value)
    
    db.commit()
    db.refresh(product)
    log_event(db, "products", "product_updated",
              f"تم تحديث المنتج: {product.name}",
              metadata={"product_id": product.id, "product_name": product.name, "quantity": product.quantity, "price": float(product.price)},
              related_id=product.id)
    return ProductResponse(
        id=product.id,
        name=product.name,
        category=product.category,
        price=float(product.price),
        cost_price=float(product.cost_price),
        quantity=product.quantity,
        min_quantity=product.min_quantity,
        image=product.image,
        emoji=product.emoji or '🧯',
        requires_service_tracking=product.requires_service_tracking if product.requires_service_tracking is not None else 0,
        service_tracking_interval=product.service_tracking_interval if product.service_tracking_interval is not None else 0,
        created_at=product.created_at
    )

@router.delete("/{product_id}")
def delete_product(product_id: int, db: Session = Depends(get_db)):
    product = db.query(Product).filter(Product.id == product_id).first()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    db.delete(product)
    db.commit()
    log_event(db, "products", "product_deleted",
              f"تم حذف المنتج: {product.name}",
              metadata={"product_id": product.id, "product_name": product.name},
              related_id=product.id)
    return {"message": "Product deleted"}

@router.patch("/{product_id}/decrease-stock")
def decrease_stock(product_id: int, amount: int = 1, db: Session = Depends(get_db)):
    product = db.query(Product).filter(Product.id == product_id).first()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    
    if amount <= 0:
        raise HTTPException(status_code=400, detail="Amount must be positive")
    
    if product.quantity < amount:
        raise HTTPException(status_code=400, detail="Insufficient stock")
    
    product.quantity -= amount
    db.commit()
    
    log_event(db, "products", "stock_decreased",
              f"تم إنقاص مخزون المنتج {product.name} بمقدار {amount} (المتبقي: {product.quantity})",
              metadata={"product_id": product.id, "product_name": product.name, "decreased_by": amount, "remaining_qty": product.quantity},
              related_id=product.id)
    
    if product.quantity <= product.min_quantity:
        notification = Notification(
            customer_id=None,
            service_record_id=None,
            message=f"Product {product.name} is below minimum stock (Qty: {product.quantity})",
            status="pending",
            retry_count=0
        )
        db.add(notification)
        db.commit()
    
    return {"message": "Stock decreased", "quantity": product.quantity}

@router.post("/{product_id}/upload-image")
async def upload_product_image(product_id: int, file: UploadFile = File(...), db: Session = Depends(get_db)):
    import shutil
    import os
    
    product = db.query(Product).filter(Product.id == product_id).first()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    
    upload_dir = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), "uploads")
    os.makedirs(upload_dir, exist_ok=True)
    
    file_path = os.path.join(upload_dir, f"product_{product_id}_{file.filename}")
    with open(file_path, "wb") as f:
        shutil.copyfileobj(file.file, f)
    
    product.image = f"/uploads/product_{product_id}_{file.filename}"
    db.commit()
    
    log_event(db, "products", "product_image_uploaded",
              f"تم رفع صورة للمنتج: {product.name}",
              metadata={"product_id": product.id, "product_name": product.name, "image_url": product.image},
              related_id=product.id)
    
    return {"image_url": product.image}