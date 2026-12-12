from datetime import datetime
from sqlalchemy import Column, Integer, String, DateTime, Numeric, ForeignKey
from ..database import Base

class Operation(Base):
    __tablename__ = "operations"

    id = Column(Integer, primary_key=True, autoincrement=True)
    # Nullable on purpose: quick walk-in sales (e.g. selling a single item)
    # don't need a customer record at all.
    customer_id = Column(Integer, ForeignKey("customers.id"), nullable=True)
    operation_type = Column(String(20), nullable=False)
    total_amount = Column(Numeric(10, 2), nullable=False)
    created_at = Column(DateTime, default=datetime.now)