"""Seed database with test data for FireForce."""
import random
import sys
from datetime import datetime, timedelta, date

sys.path.insert(0, r"D:\extinguisher\backend")

from app.database import SessionLocal, engine
from app.models.customers import Customer
from app.models.products import Product
from app.models.operations import Operation
from app.models.operation_items import OperationItem
from app.models.service_records import ServiceRecord
from app.models.settings import AppSettings

Base = __import__("app.models.customers", fromlist=["Base"]).Base
Base.metadata.drop_all(engine)
Base.metadata.create_all(engine)

db = SessionLocal()
try:
    # Settings
    settings = [
        AppSettings(setting_key="sms_enabled", setting_value="true"),
        AppSettings(setting_key="default_provider", setting_value="sms_gateway"),
        AppSettings(setting_key="delay_between_messages_seconds", setting_value="3"),
        AppSettings(setting_key="max_messages_per_hour", setting_value="999"),
        AppSettings(setting_key="max_messages_per_day", setting_value="999"),
        AppSettings(setting_key="retry_enabled", setting_value="true"),
        AppSettings(setting_key="retry_max_attempts", setting_value="3"),
        AppSettings(setting_key="retry_delay_minutes", setting_value="5"),
    ]
    db.add_all(settings)

    # Customers
    algerian_prefixes = ["065", "066", "067", "068", "069", "070", "071", "072", "073", "074", "075", "076", "077", "078", "079", "055", "056", "057", "058", "059"]
    customers = []
    for i in range(400):
        prefix = random.choice(algerian_prefixes)
        number = prefix + ''.join([str(random.randint(0, 9)) for _ in range(7)])
        customer_type = random.choice(["individual", "company"])
        if customer_type == "individual":
            name = f"عميل فرد {i+1}"
        else:
            name = f"شركة {i+1}"
        customers.append(Customer(
            full_name=name,
            phone=number,
            customer_type=customer_type,
            address=f"عنوان العميل {i+1}"
        ))
    db.add_all(customers)
    db.flush()

    # Products
    products = [
        Product(name="طفاية حريق 1 كجم", category="fire_extinguisher", price=1200, cost_price=800, quantity=50, min_quantity=10, requires_service_tracking=1, service_tracking_interval=12),
        Product(name="طفاية حريق 2 كجم", category="fire_extinguisher", price=1800, cost_price=1200, quantity=40, min_quantity=10, requires_service_tracking=1, service_tracking_interval=12),
        Product(name="طفاية حريق 4 كجم", category="fire_extinguisher", price=2500, cost_price=1700, quantity=30, min_quantity=10, requires_service_tracking=1, service_tracking_interval=12),
        Product(name="طفاية حريق 6 كجم", category="fire_extinguisher", price=3200, cost_price=2200, quantity=20, min_quantity=5, requires_service_tracking=1, service_tracking_interval=12),
        Product(name="طفاية حريق 9 كجم", category="fire_extinguisher", price=4500, cost_price=3000, quantity=15, min_quantity=5, requires_service_tracking=1, service_tracking_interval=12),
        Product(name="صيانة سنوية", category="service", price=800, cost_price=300, quantity=999, min_quantity=0, requires_service_tracking=0, service_tracking_interval=0),
        Product(name="صيانة نصف سنوية", category="service", price=500, cost_price=200, quantity=999, min_quantity=0, requires_service_tracking=0, service_tracking_interval=0),
        Product(name="إعادة تعبئة", category="refill", price=600, cost_price=250, quantity=999, min_quantity=0, requires_service_tracking=0, service_tracking_interval=0),
    ]
    db.add_all(products)
    db.flush()

    # Service records and operations
    today = date.today()
    service_records = []
    operations = []
    operation_items = []

    for i, customer in enumerate(customers):
        # Create service record with next_service_date within next 7 days
        next_service = today + timedelta(days=random.randint(1, 7))
        service_type = random.choice(["INSPECTION", "REFILL"])
        sr = ServiceRecord(
            customer_id=customer.id,
            service_type=service_type,
            service_date=today - timedelta(days=random.randint(30, 365)),
            next_service_date=next_service,
            notes=f"سجل صيانة للعميل {customer.full_name}",
            reminder_status="pending"
        )
        service_records.append(sr)
        db.add(sr)
        db.flush()

        # Create operation
        op = Operation(
            customer_id=customer.id,
            operation_type=random.choice(["sale", "service", "refill"]),
            total_amount=random.randint(1000, 5000),
            created_at=datetime.utcnow() - timedelta(days=random.randint(1, 60))
        )
        operations.append(op)
        db.add(op)
        db.flush()

        # Add 1-3 items per operation
        for _ in range(random.randint(1, 3)):
            product = random.choice(products)
            qty = random.randint(1, 5)
            op_item = OperationItem(
                operation_id=op.id,
                product_id=product.id,
                quantity=qty,
                unit_price=product.price,
                total_price=product.price * qty
            )
            operation_items.append(op_item)

    db.add_all(operation_items)
    db.commit()
    print(f"Seeded {len(customers)} customers, {len(products)} products, {len(service_records)} service records, {len(operations)} operations")
    print(f"Total possible notifications: {len(service_records)}")
finally:
    db.close()
