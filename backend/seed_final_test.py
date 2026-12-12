#!/usr/bin/env python3
"""
Seed script for final manual testing.
Creates a moderate amount of test data.
"""

import os
import sys
import random
import string
from datetime import datetime, timedelta
from decimal import Decimal

backend_dir = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, backend_dir)

from app.database import SessionLocal, engine, Base
from app.models.customers import Customer
from app.models.products import Product
from app.models.operations import Operation
from app.models.operation_items import OperationItem
from app.models.service_records import ServiceRecord
from app.models.notifications import Notification

Base.metadata.create_all(bind=engine)

db = SessionLocal()

try:
    print("Starting final test data seeding...")
    
    # ─── CUSTOMERS ─────────────────────────────────────────────────────────────
    print("Creating customers...")
    customers = []
    for i in range(50):
        if i < 25:
            name = f"شركة اختبار {i+1}"
            ctype = 'company'
        else:
            name = f"عميل فرد {i+1}"
            ctype = 'individual'
        
        phone = f"05{random.randint(10000000, 99999999)}"
        address = f"الرياض، حي {random.choice(['النخيل', 'الورود', 'الملقا'])}، شارع {random.randint(1, 20)}"
        
        customer = Customer(
            full_name=name,
            phone=phone,
            customer_type=ctype,
            address=address,
            created_at=datetime.utcnow() - timedelta(days=random.randint(1, 60))
        )
        customers.append(customer)
    
    db.add_all(customers)
    db.commit()
    print(f"  Created {len(customers)} customers")
    
    # Reload customers
    customers = db.query(Customer).all()
    
    # ─── PRODUCTS ──────────────────────────────────────────────────────────────
    print("Creating products...")
    products_data = [
        ("طفاية مسحوق ABC", "fire_extinguisher", 150, 80),
        ("طفاية CO2", "fire_extinguisher", 300, 150),
        ("طفاية رغوة", "fire_extinguisher", 200, 100),
        ("بودرة ABC", "powder", 50, 25),
        ("معدات سلامة", "equipment", 200, 100),
    ]
    
    products = []
    for i in range(20):
        base = products_data[i % len(products_data)]
        product = Product(
            name=f"{base[0]} {i+1}",
            category=base[1],
            price=base[2] + random.randint(-10, 30),
            cost_price=base[3] + random.randint(-5, 15),
            quantity=random.randint(5, 100),
            min_quantity=random.randint(5, 20),
            emoji=random.choice(["🧯", "🔥", "💨", "🛡️"]),
            requires_service_tracking=random.choice([0, 1]),
            service_tracking_interval=random.choice([0, 6, 12]),
            created_at=datetime.utcnow() - timedelta(days=random.randint(1, 60))
        )
        products.append(product)
    
    db.add_all(products)
    db.commit()
    print(f"  Created {len(products)} products")
    
    # Reload products
    products = db.query(Product).all()
    
    # ─── OPERATIONS ────────────────────────────────────────────────────────────
    print("Creating operations...")
    operations = []
    operation_items = []
    
    for i in range(30):
        customer = random.choice(customers)
        op_type = random.choice(['SALE', 'EXTINGUISHER_INSPECTION', 'EXTINGUISHER_REFILL'])
        total_amount = Decimal(random.randint(100, 2000))
        
        operation = Operation(
            customer_id=customer.id,
            operation_type=op_type,
            total_amount=total_amount,
            created_at=datetime.utcnow() - timedelta(days=random.randint(1, 30))
        )
        operations.append(operation)
    
    db.add_all(operations)
    db.commit()
    print(f"  Created {len(operations)} operations")
    
    # Create operation items
    for op in operations:
        num_items = random.randint(1, 3)
        for _ in range(num_items):
            product = random.choice(products)
            qty = random.randint(1, 5)
            unit_price = Decimal(product.price)
            total_price = unit_price * qty
            
            item = OperationItem(
                operation_id=op.id,
                product_id=product.id,
                quantity=qty,
                unit_price=unit_price,
                total_price=total_price
            )
            operation_items.append(item)
    
    db.add_all(operation_items)
    db.commit()
    print(f"  Created {len(operation_items)} operation items")
    
    # ─── SERVICE RECORDS ───────────────────────────────────────────────────────
    print("Creating service records...")
    service_records = []
    
    for i in range(40):
        customer = random.choice(customers)
        service_type = random.choice(['refill', 'inspection', 'hydrostatic'])
        
        # Mix of upcoming dates: some within 7 days, some after a month
        days_offset = random.choice([1, 2, 3, 5, 7, 30, 35, 40, 60])
        service_date = datetime.utcnow() - timedelta(days=random.randint(1, 30))
        next_service_date = datetime.utcnow() + timedelta(days=days_offset)
        
        reminder_status = 'pending' if next_service_date <= datetime.utcnow() + timedelta(days=7) else 'pending'
        
        record = ServiceRecord(
            customer_id=customer.id,
            service_type=service_type,
            service_date=service_date,
            next_service_date=next_service_date.date(),
            notes=f"سجل صيانة {i+1}",
            reminder_status=reminder_status,
            created_at=service_date
        )
        service_records.append(record)
    
    db.add_all(service_records)
    db.commit()
    print(f"  Created {len(service_records)} service records")
    
    # Reload service records
    service_records = db.query(ServiceRecord).all()
    
    # ─── NOTIFICATIONS ─────────────────────────────────────────────────────────
    print("Creating notifications...")
    notifications = []
    
    # Create notifications for records due within 7 days
    upcoming_records = [r for r in service_records if r.next_service_date <= (datetime.utcnow() + timedelta(days=7)).date()]
    
    for record in upcoming_records[:15]:  # Limit to 15 for testing
        customer = db.query(Customer).filter(Customer.id == record.customer_id).first()
        if not customer or not customer.phone:
            continue
        
        notification = Notification(
            customer_id=record.customer_id,
            service_record_id=record.id,
            phone_number=customer.phone,
            title=f"تذكير صيانة",
            message=f"تذكير بموعد صيانة {record.service_type} للعميل {customer.full_name} بتاريخ {record.next_service_date}",
            status="pending",
            retry_count=0,
            max_retries=3,
            provider="sms_gateway",
            scheduled_at=None,
            sent_at=None,
            failed_at=None,
            last_error=None,
            created_at=datetime.utcnow()
        )
        notifications.append(notification)
    
    # Add some pending notifications for future dates
    for i in range(10):
        customer = random.choice(customers)
        notification = Notification(
            customer_id=customer.id,
            service_record_id=None,
            phone_number=customer.phone,
            title=f"تذكير مستقبلي {i+1}",
            message=f"تذكير مستقبلي للعميل {customer.full_name}",
            status="pending",
            retry_count=0,
            max_retries=3,
            provider="sms_gateway",
            scheduled_at=datetime.utcnow() + timedelta(days=random.randint(10, 30)),
            sent_at=None,
            failed_at=None,
            last_error=None,
            created_at=datetime.utcnow()
        )
        notifications.append(notification)
    
    db.add_all(notifications)
    db.commit()
    print(f"  Created {len(notifications)} notifications")
    
    # ─── SUMMARY ───────────────────────────────────────────────────────────────
    print("\n" + "="*60)
    print("FINAL TEST DATA SEEDING COMPLETED!")
    print("="*60)
    
    tables = {
        'customers': Customer,
        'products': Product,
        'operations': Operation,
        'operation_items': OperationItem,
        'service_records': ServiceRecord,
        'notifications': Notification
    }
    
    for table_name, model in tables.items():
        count = db.query(model).count()
        print(f"  {table_name:20s}: {count:>5} records")
    
    print("="*60)
    print("\nYou can now test the system manually!")
    print("- Go to http://127.0.0.1:8000/docs for API testing")
    print("- Or open the Electron app for UI testing")
    
except Exception as e:
    print(f"ERROR: {e}")
    import traceback
    traceback.print_exc()
    db.rollback()
finally:
    db.close()
