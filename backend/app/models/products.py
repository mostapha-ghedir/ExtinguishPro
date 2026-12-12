from datetime import datetime
from sqlalchemy import Column, Integer, String, DateTime, Numeric
from ..database import Base

class Product(Base):
    __tablename__ = "products"

    id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(String(255), nullable=False)
    category = Column(String(50), nullable=False)
    price = Column(Numeric(10, 2), nullable=False)
    cost_price = Column(Numeric(10, 2), nullable=False)
    quantity = Column(Integer, nullable=False, default=0)
    min_quantity = Column(Integer, nullable=False, default=0)
    image = Column(String(500))
    emoji = Column(String(10), nullable=False, default='🧯')
    requires_service_tracking = Column(Integer, default=0)
    service_tracking_interval = Column(Integer, default=0)
    created_at = Column(DateTime, default=datetime.now)

    def __repr__(self):
        return f"<Product(id={self.id}, name='{self.name}')>"