from datetime import datetime
from pydantic import BaseModel
from typing import Optional

class ExpenseBase(BaseModel):
    amount: float
    category: str
    description: str
    expense_date: datetime
    notes: Optional[str] = None
    operation_id: Optional[int] = None

class ExpenseCreate(ExpenseBase):
    pass

class ExpenseUpdate(BaseModel):
    amount: Optional[float] = None
    category: Optional[str] = None
    description: Optional[str] = None
    expense_date: Optional[datetime] = None
    notes: Optional[str] = None
    operation_id: Optional[int] = None

class ExpenseResponse(ExpenseBase):
    id: int
    created_at: datetime
    updated_at: Optional[datetime] = None

    class Config:
        from_attributes = True
