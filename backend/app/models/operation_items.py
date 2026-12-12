from sqlalchemy import Column, Integer, Numeric, ForeignKey
from ..database import Base

class OperationItem(Base):
    __tablename__ = "operation_items"

    id = Column(Integer, primary_key=True, autoincrement=True)
    operation_id = Column(Integer, ForeignKey("operations.id"), nullable=False)
    product_id = Column(Integer, ForeignKey("products.id"), nullable=False)
    quantity = Column(Integer, nullable=False)
    unit_price = Column(Numeric(10, 2), nullable=False)
    total_price = Column(Numeric(10, 2), nullable=False)

    def __repr__(self):
        return f"<OperationItem(operation_id={self.operation_id}, product_id={self.product_id})>"