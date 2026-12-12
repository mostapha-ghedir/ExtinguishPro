from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from sqlalchemy import func, or_
from datetime import datetime, timedelta
from typing import Optional
from ..database import get_db
from ..models.operations import Operation
from ..models.expenses import Expense

router = APIRouter(prefix="/finance", tags=["finance"])

def get_date_range(period: str):
    """بداية (شاملة) ونهاية (غير شاملة) الفترة. الأسبوع يبدأ يوم الأحد (أسبوع العمل في الجزائر)."""
    now = datetime.now()
    today = now.replace(hour=0, minute=0, second=0, microsecond=0)
    tomorrow = today + timedelta(days=1)
    if period == "day":
        return today, tomorrow
    if period == "week":
        start = today - timedelta(days=(today.weekday() + 1) % 7)  # الأحد
        return start, tomorrow
    if period == "month":
        return today.replace(day=1), tomorrow
    if period == "last_month":
        first = today.replace(day=1)
        prev_last = first - timedelta(days=1)
        return prev_last.replace(day=1), first
    if period == "year":
        return today.replace(month=1, day=1), tomorrow
    return datetime(2000, 1, 1), tomorrow  # all


def _resolve(period, start, end):
    if period == "custom" and start:
        try:
            s = datetime.fromisoformat(start[:10])
            e = datetime.fromisoformat((end or start)[:10]) + timedelta(days=1)
            return s, e
        except ValueError:
            pass
    return get_date_range(period)


@router.get("/overview")
def finance_overview(period: str = "month", start: Optional[str] = None, end: Optional[str] = None,
                     db: Session = Depends(get_db)):
    """نظرة مالية كاملة: إيرادات، تكلفة البضاعة، ربح إجمالي، مصاريف تشغيل، صافي، مقارنة بالفترة السابقة،
    توزيعات ومنحنى زمني وأفضل المنتجات والزبائن وقيمة المخزون."""
    from ..models.operation_items import OperationItem
    from ..models.products import Product
    from ..models.customers import Customer
    s, e = _resolve(period, start, end)

    def totals(a, b):
        rev, cnt = db.query(func.coalesce(func.sum(Operation.total_amount), 0), func.count(Operation.id)).filter(
            Operation.created_at >= a, Operation.created_at < b).one()
        cogs = db.query(func.coalesce(func.sum(Expense.amount), 0)).filter(
            Expense.expense_date >= a, Expense.expense_date < b, Expense.operation_id.isnot(None)).scalar()
        opex = db.query(func.coalesce(func.sum(Expense.amount), 0)).filter(
            Expense.expense_date >= a, Expense.expense_date < b, Expense.operation_id.is_(None)).scalar()
        rev, cogs, opex = float(rev), float(cogs), float(opex)
        gross = rev - cogs
        return {"revenue": rev, "cogs": cogs, "gross_profit": gross, "opex": opex, "net_profit": gross - opex,
                "operations_count": cnt, "avg_ticket": (rev / cnt) if cnt else 0,
                "margin_pct": (gross / rev * 100) if rev else 0}

    cur = totals(s, e)
    prev = None
    if period != "all":
        span = e - s
        prev = totals(s - span, s)

    by_type = [{"type": t, "total": float(v), "count": c} for t, v, c in db.query(
        Operation.operation_type, func.sum(Operation.total_amount), func.count(Operation.id)).filter(
        Operation.created_at >= s, Operation.created_at < e).group_by(Operation.operation_type).all()]
    opex_by_cat = [{"category": c, "total": float(v)} for c, v in db.query(
        Expense.category, func.sum(Expense.amount)).filter(
        Expense.expense_date >= s, Expense.expense_date < e, Expense.operation_id.is_(None)
    ).group_by(Expense.category).order_by(func.sum(Expense.amount).desc()).all()]

    # المنحنى الزمني: يومي إذا كانت الفترة ≤ 62 يوماً وإلا شهري
    days = max(1, (min(e, datetime.now() + timedelta(days=1)) - max(s, datetime(2000, 1, 1))).days)
    fmt_sql = "%Y-%m-%d" if days <= 62 else "%Y-%m"
    rev_rows = dict(db.query(func.strftime(fmt_sql, Operation.created_at), func.sum(Operation.total_amount)).filter(
        Operation.created_at >= s, Operation.created_at < e).group_by(func.strftime(fmt_sql, Operation.created_at)).all())
    cost_rows = dict(db.query(func.strftime(fmt_sql, Expense.expense_date), func.sum(Expense.amount)).filter(
        Expense.expense_date >= s, Expense.expense_date < e).group_by(func.strftime(fmt_sql, Expense.expense_date)).all())
    keys = sorted(set(rev_rows) | set(cost_rows))
    series = [{"label": k, "revenue": float(rev_rows.get(k, 0) or 0), "costs": float(cost_rows.get(k, 0) or 0)} for k in keys]

    top_products = [{"name": n, "qty": int(q or 0), "revenue": float(r or 0), "profit": float(r or 0) - float(c or 0)}
                    for n, q, r, c in db.query(
        Product.name, func.sum(OperationItem.quantity), func.sum(OperationItem.total_price),
        func.sum(OperationItem.quantity * Product.cost_price)
    ).join(OperationItem, OperationItem.product_id == Product.id).join(
        Operation, Operation.id == OperationItem.operation_id).filter(
        Operation.created_at >= s, Operation.created_at < e).group_by(Product.id).order_by(
        func.sum(OperationItem.total_price).desc()).limit(5).all()]

    top_customers = [{"name": n or p or f"#{i}", "count": c, "total": float(t)} for i, n, p, c, t in db.query(
        Customer.id, Customer.full_name, Customer.phone, func.count(Operation.id), func.sum(Operation.total_amount)
    ).join(Operation, Operation.customer_id == Customer.id).filter(
        Operation.created_at >= s, Operation.created_at < e).group_by(Customer.id).order_by(
        func.sum(Operation.total_amount).desc()).limit(5).all()]

    stock_cost, stock_retail, low = db.query(
        func.coalesce(func.sum(Product.quantity * Product.cost_price), 0),
        func.coalesce(func.sum(Product.quantity * Product.price), 0),
        func.coalesce(func.sum(func.iif(Product.quantity <= Product.min_quantity, 1, 0)), 0)).one()

    return {"period": period, "start": s.date().isoformat(), "end": (e - timedelta(days=1)).date().isoformat(),
            "current": cur, "previous": prev, "by_type": by_type, "opex_by_category": opex_by_cat,
            "series": series, "granularity": "day" if fmt_sql == "%Y-%m-%d" else "month",
            "top_products": top_products, "top_customers": top_customers,
            "inventory": {"cost_value": float(stock_cost), "retail_value": float(stock_retail), "low_stock": int(low)}}


@router.get("/summary")
def get_financial_summary(period: str = "month", db: Session = Depends(get_db)):
    start, end = get_date_range(period)
    
    revenue = db.query(func.coalesce(func.sum(Operation.total_amount), 0)).filter(
        Operation.created_at >= start,
        Operation.created_at < end
    ).scalar()
    
    expenses = db.query(func.coalesce(func.sum(Expense.amount), 0)).filter(
        Expense.expense_date >= start,
        Expense.expense_date < end
    ).scalar()
    
    operations_count = db.query(func.count(Operation.id)).filter(
        Operation.created_at >= start,
        Operation.created_at < end
    ).scalar()
    
    expenses_count = db.query(func.count(Expense.id)).filter(
        Expense.expense_date >= start,
        Expense.expense_date < end
    ).scalar()
    
    return {
        "revenue": float(revenue),
        "expenses": float(expenses),
        "net_profit": float(revenue) - float(expenses),
        "operations_count": operations_count,
        "expenses_count": expenses_count,
        "period": period,
        "start_date": start.isoformat(),
        "end_date": end.isoformat()
    }

@router.get("/transactions")
def get_financial_transactions(
    search: Optional[str] = None,
    type_filter: Optional[str] = None,
    category: Optional[str] = None,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    page: int = 1,
    size: int = 25,
    db: Session = Depends(get_db)
):
    """السجل المالي: كل عملية بيع/خدمة (مع تكلفتها وربحها) + المصاريف اليدوية، الأحدث أولاً."""
    from ..models.customers import Customer
    LABELS = {"SALE": "بيع", "EXTINGUISHER_INSPECTION": "فحص طفاية", "EXTINGUISHER_REFILL": "إعادة شحن"}

    def _end(v):
        d = datetime.fromisoformat(v[:10])
        return d + timedelta(days=1)

    transactions = []
    if not type_filter or type_filter == "revenue":
        cost_by_op = dict(db.query(Expense.operation_id, func.sum(Expense.amount)).filter(
            Expense.operation_id.isnot(None)).group_by(Expense.operation_id).all())
        q = db.query(Operation.id, Operation.created_at, Operation.operation_type, Operation.total_amount,
                     Customer.full_name, Customer.phone).outerjoin(Customer, Customer.id == Operation.customer_id)
        if start_date:
            q = q.filter(Operation.created_at >= datetime.fromisoformat(start_date[:10]))
        if end_date:
            q = q.filter(Operation.created_at < _end(end_date))
        for op in q.all():
            who = op.full_name or op.phone or "زبون عابر"
            amount = float(op.total_amount)
            cost = float(cost_by_op.get(op.id, 0) or 0)
            transactions.append({
                "id": f"op_{op.id}", "date": op.created_at, "type": "revenue", "operation_id": op.id,
                "description": f"{LABELS.get(op.operation_type, op.operation_type)} — {who}",
                "category": LABELS.get(op.operation_type, op.operation_type),
                "amount": amount, "cost": cost, "profit": amount - cost, "source": "operation"})

    if not type_filter or type_filter == "expense":
        q = db.query(Expense.id, Expense.expense_date, Expense.description, Expense.category, Expense.amount
                     ).filter(Expense.operation_id.is_(None))
        if start_date:
            q = q.filter(Expense.expense_date >= datetime.fromisoformat(start_date[:10]))
        if end_date:
            q = q.filter(Expense.expense_date < _end(end_date))
        if category:
            q = q.filter(Expense.category == category)
        for ex in q.all():
            transactions.append({
                "id": f"exp_{ex.id}", "date": ex.expense_date, "type": "expense", "expense_id": ex.id,
                "description": ex.description, "category": ex.category, "amount": float(ex.amount),
                "cost": 0, "profit": -float(ex.amount), "source": "manual_expense"})

    if search:
        sl = search.lower()
        transactions = [t for t in transactions if sl in (t["description"] or "").lower() or sl in (t["category"] or "").lower()]

    transactions.sort(key=lambda x: x["date"], reverse=True)
    total = len(transactions)
    total_pages = max(1, (total + size - 1) // size)
    page = max(1, min(page, total_pages))
    page_tx = transactions[(page - 1) * size: page * size]
    return {"transactions": page_tx, "total": total, "page": page, "size": size, "total_pages": total_pages,
            "sum_revenue": sum(t["amount"] for t in transactions if t["type"] == "revenue"),
            "sum_expense": sum(t["amount"] for t in transactions if t["type"] == "expense")}

@router.get("/revenue")
def get_revenue(period: str = "month", db: Session = Depends(get_db)):
    start, end = get_date_range(period)
    
    revenue = db.query(func.coalesce(func.sum(Operation.total_amount), 0)).filter(
        Operation.created_at >= start,
        Operation.created_at < end
    ).scalar()
    
    operations = db.query(Operation).filter(
        Operation.created_at >= start,
        Operation.created_at < end
    ).all()
    
    by_type = {}
    for op in operations:
        op_type = op.operation_type
        if op_type not in by_type:
            by_type[op_type] = 0
        by_type[op_type] += float(op.total_amount)
    
    return {
        "total": float(revenue),
        "count": len(operations),
        "by_type": by_type,
        "period": period
    }
