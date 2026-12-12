from datetime import datetime
from pydantic import BaseModel, Field, model_validator
from typing import Optional

class CustomerBase(BaseModel):
    full_name: Optional[str] = Field(None, max_length=255)
    phone: Optional[str] = Field(None, max_length=50)
    customer_type: str = Field(..., pattern=r"^(individual|company)$")
    address: Optional[str] = Field(None, max_length=500)
    nis: Optional[str] = Field(None, max_length=50)
    nif: Optional[str] = Field(None, max_length=50)
    commercial_register: Optional[str] = Field(None, max_length=100)
    bank_account: Optional[str] = Field(None, max_length=100)

    @model_validator(mode="after")
    def _require_name_or_phone(self):
        name = (self.full_name or "").strip()
        phone = (self.phone or "").strip()
        if not name and not phone:
            raise ValueError("أدخل الاسم أو رقم الهاتف على الأقل")
        self.full_name = name or None
        self.phone = phone or None
        return self

class CustomerCreate(CustomerBase):
    pass

class CustomerUpdate(BaseModel):
    full_name: Optional[str] = Field(None, max_length=255)
    phone: Optional[str] = Field(None, max_length=50)
    customer_type: Optional[str] = Field(None, pattern=r"^(individual|company)$")
    address: Optional[str] = Field(None, max_length=500)
    nis: Optional[str] = Field(None, max_length=50)
    nif: Optional[str] = Field(None, max_length=50)
    commercial_register: Optional[str] = Field(None, max_length=100)
    bank_account: Optional[str] = Field(None, max_length=100)

class CustomerResponse(CustomerBase):
    id: int
    created_at: datetime

    class Config:
        from_attributes = True

class CustomerDefaultPurchaseBase(BaseModel):
    product_id: int
    quantity: int = 1
    unit_price: Optional[float] = None

class CustomerDefaultPurchaseCreate(CustomerDefaultPurchaseBase):
    pass

class CustomerDefaultPurchaseResponse(CustomerDefaultPurchaseBase):
    id: int
    customer_id: int
    created_at: datetime

    class Config:
        from_attributes = True
