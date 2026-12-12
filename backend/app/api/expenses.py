from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from sqlalchemy import or_, func
from datetime import datetime, timedelta
from typing import Optional, List
from ..database import get_db
from ..models.expenses import Expense
from ..schemas.expenses import ExpenseCreate, ExpenseUpdate, ExpenseResponse
from ..services.event_logger import log_event

router = APIRouter(prefix="/expenses", tags=["expenses"])

@router.post("/", response_model=ExpenseResponse)
def create_expense(expense: ExpenseCreate, db: Session = Depends(get_db)):
    db_expense = Expense(
        amount=expense.amount,
        category=expense.category,
        description=expense.description,
        expense_date=expense.expense_date,
        notes=expense.notes
    )
    db.add(db_expense)
    db.commit()
    db.refresh(db_expense)
    
    log_event(db, "expenses", "expense_created",
              f"تم إنشاء مصروف #{db_expense.id} - {db_expense.category} - {db_expense.amount}",
              metadata={"expense_id": db_expense.id, "category": db_expense.category, "amount": float(db_expense.amount)},
              related_id=db_expense.id)
    
    return db_expense

@router.get("/", response_model=dict)
def get_expenses(
    search: Optional[str] = None,
    category: Optional[str] = None,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    page: int = 1,
    size: int = 25,
    db: Session = Depends(get_db)
):
    # المصاريف اليدوية فقط: تكلفة شراء البضاعة التلقائية (المرتبطة بعملية) تظهر في الربح الإجمالي لا هنا
    query = db.query(Expense).filter(Expense.operation_id.is_(None))
    if start_date:
        query = query.filter(Expense.expense_date >= datetime.fromisoformat(start_date[:10]))
    if end_date:
        query = query.filter(Expense.expense_date < datetime.fromisoformat(end_date[:10]) + timedelta(days=1))
    
    if search:
        search_lower = f"%{search.lower()}%"
        query = query.filter(
            or_(
                func.lower(Expense.description).like(search_lower),
                func.lower(Expense.category).like(search_lower)
            )
        )
    
    if category:
        query = query.filter(Expense.category == category)
    
    total = query.count()
    sum_amount = float(query.with_entities(func.coalesce(func.sum(Expense.amount), 0)).scalar() or 0)
    total_pages = max(1, (total + size - 1) // size)
    page = min(page, total_pages)
    skip = (page - 1) * size
    
    expenses = query.order_by(Expense.expense_date.desc()).offset(skip).limit(size).all()
    
    return {
        "expenses": [ExpenseResponse.from_orm(e) for e in expenses],
        "total": total,
        "sum_amount": sum_amount,
        "page": page,
        "size": size,
        "total_pages": total_pages
    }

@router.get("/{expense_id}", response_model=ExpenseResponse)
def get_expense(expense_id: int, db: Session = Depends(get_db)):
    expense = db.query(Expense).filter(Expense.id == expense_id).first()
    if not expense:
        raise HTTPException(status_code=404, detail="المصروف غير موجود")
    return expense

@router.put("/{expense_id}", response_model=ExpenseResponse)
def update_expense(expense_id: int, expense_update: ExpenseUpdate, db: Session = Depends(get_db)):
    expense = db.query(Expense).filter(Expense.id == expense_id).first()
    if not expense:
        raise HTTPException(status_code=404, detail="المصروف غير موجود")
    
    data = expense_update.model_dump(exclude_unset=True)
    for field, value in data.items():
        if value is not None:
            setattr(expense, field, value)
    
    db.commit()
    db.refresh(expense)
    
    log_event(db, "expenses", "expense_updated",
              f"تم تحديث مصروف #{expense.id} - {expense.category} - {expense.amount}",
              metadata={"expense_id": expense.id, "category": expense.category, "amount": float(expense.amount)},
              related_id=expense.id)
    
    return expense

@router.delete("/{expense_id}")
def delete_expense(expense_id: int, db: Session = Depends(get_db)):
    expense = db.query(Expense).filter(Expense.id == expense_id).first()
    if not expense:
        raise HTTPException(status_code=404, detail="المصروف غير موجود")
    if expense.operation_id:
        raise HTTPException(status_code=400, detail="هذه تكلفة تلقائية مرتبطة بعملية — تُحذف بحذف العملية")
    
    db.delete(expense)
    db.commit()
    
    log_event(db, "expenses", "expense_deleted",
              f"تم حذف مصروف #{expense_id} - {expense.category} - {expense.amount}",
              metadata={"expense_id": expense_id, "category": expense.category, "amount": float(expense.amount)},
              related_id=expense_id)
    
    return {"message": "Expense deleted"}
