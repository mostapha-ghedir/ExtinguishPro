from datetime import datetime
from pydantic import BaseModel, Field
from typing import Optional

class ProductBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=255)
    category: str = Field(..., pattern=r"^(fire_extinguisher|powder|equipment|other)$")
    price: float = Field(..., gt=0)
    cost_price: float = Field(..., gt=0)
    quantity: int = Field(..., ge=0)
    min_quantity: int = Field(..., ge=0)
    image: Optional[str] = Field(None, max_length=500)
    emoji: Optional[str] = Field('🧯', max_length=10)
    requires_service_tracking: Optional[int] = Field(0, ge=0)
    service_tracking_interval: Optional[int] = Field(0, ge=0)

class ProductCreate(ProductBase):
    pass

class ProductUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=255)
    category: Optional[str] = Field(None, pattern=r"^(fire_extinguisher|powder|equipment|other)$")
    price: Optional[float] = Field(None, gt=0)
    cost_price: Optional[float] = Field(None, gt=0)
    quantity: Optional[int] = Field(None, ge=0)
    quantity_increment: Optional[int] = Field(None, ge=0)
    min_quantity: Optional[int] = Field(None, ge=0)
    image: Optional[str] = Field(None, max_length=500)
    emoji: Optional[str] = Field(None, max_length=10)
    requires_service_tracking: Optional[int] = Field(None, ge=0)
    service_tracking_interval: Optional[int] = Field(None, ge=0)

class ProductResponse(ProductBase):
    id: int
    created_at: datetime

    class Config:
        from_attributes = True