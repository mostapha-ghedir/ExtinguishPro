from sqlalchemy import Column, Integer, ForeignKey
from ..database import Base

class Stock(Base):
    __tablename__ = "stock"

    id = Column(Integer, primary_key=True, autoincrement=True)
    product_id = Column(Integer, ForeignKey("products.id"), nullable=False)
    quantity = Column(Integer, nullable=False, default=0)
    minimum_quantity = Column(Integer, nullable=False, default=0)

    def __repr__(self):
        return f"<Stock(product_id={self.product_id}, quantity={self.quantity})>"