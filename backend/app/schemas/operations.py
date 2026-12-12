from datetime import datetime
from pydantic import BaseModel
from typing import Optional, List

class OperationItemBase(BaseModel):
    product_id: int
    quantity: int = 1
    unit_price: Optional[float] = None

class OperationItemCreate(OperationItemBase):
    pass

class OperationItemResponse(OperationItemBase):
    id: int
    operation_id: int
    total_price: float

    class Config:
        from_attributes = True

class OperationBase(BaseModel):
    # Optional: quick walk-in "SALE" operations don't require a customer.
    customer_id: Optional[int] = None
    operation_type: str

class OperationCreate(OperationBase):
    items: Optional[List[OperationItemCreate]] = None
    total_amount: Optional[float] = None

class OperationResponse(OperationBase):
    id: int
    total_amount: float
    created_at: datetime
    customer_name: Optional[str] = None
    items: Optional[List[OperationItemResponse]] = None

    class Config:
        from_attributes = True

class OperationDetailResponse(OperationResponse):
    product_details: Optional[List[dict]] = None

    class Config:
        from_attributes = True