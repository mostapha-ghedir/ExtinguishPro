from datetime import datetime
from sqlalchemy import Column, Integer, String, DateTime, Index, Numeric, ForeignKey
from ..database import Base

class Customer(Base):
    __tablename__ = "customers"

    id = Column(Integer, primary_key=True, autoincrement=True)
    full_name = Column(String(255), nullable=True)
    phone = Column(String(50))
    customer_type = Column(String(20), nullable=False)
    address = Column(String(500))
    nis = Column(String(50), nullable=True)
    nif = Column(String(50), nullable=True)
    commercial_register = Column(String(100), nullable=True)
    bank_account = Column(String(100), nullable=True)
    created_at = Column(DateTime, default=datetime.now)

    __table_args__ = (
        Index("ix_customers_phone", "phone", unique=True),
    )

    def __repr__(self):
        return f"<Customer(id={self.id}, full_name='{self.full_name}')>"

class CustomerDefaultPurchase(Base):
    __tablename__ = "customer_default_purchases"

    id = Column(Integer, primary_key=True, autoincrement=True)
    customer_id = Column(Integer, ForeignKey("customers.id"), nullable=False)
    product_id = Column(Integer, ForeignKey("products.id"), nullable=False)
    quantity = Column(Integer, nullable=False, default=1)
    unit_price = Column(Numeric(10, 2), nullable=False)
    created_at = Column(DateTime, default=datetime.now)

    def __repr__(self):
        return f"<CustomerDefaultPurchase(id={self.id}, customer_id={self.customer_id}, product_id={self.product_id})>"