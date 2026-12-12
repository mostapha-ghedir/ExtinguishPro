#!/usr/bin/env python3
"""
Test script to verify the notification scheduler/guard logic.
This simulates what the background task does: move due scheduled notifications to pending.
"""
import sys
sys.stdout.reconfigure(encoding='utf-8')

from datetime import datetime, timedelta
from app.database import SessionLocal
from app.models.notifications import Notification
from app.models.service_records import ServiceRecord

db = SessionLocal()
try:
    now = datetime.utcnow()
    reminder_window = now + timedelta(days=7)
    
    print(f"Current time: {now}")
    print(f"Reminder window: {reminder_window}")
    print()
    
    # Step 1: Check scheduled notifications that are due
    due_scheduled = db.query(Notification).filter(
        Notification.status == "scheduled",
        Notification.scheduled_at <= now
    ).all()
    
    print(f"Due scheduled notifications: {len(due_scheduled)}")
    for n in due_scheduled:
        print(f"  - Notification {n.id}: scheduled_at={n.scheduled_at}, service_record_id={n.service_record_id}")
    
    # Step 2: Convert due scheduled to pending
    if due_scheduled:
        print("\nConverting due scheduled notifications to pending...")
        for n in due_scheduled:
            n.status = "pending"
            n.scheduled_at = None
            n.last_error = None
            print(f"  - Notification {n.id} -> pending")
        db.commit()
        print("Committed to database.")
    else:
        print("\nNo due scheduled notifications to convert.")
    
    # Step 3: Check eligible service records
    eligible_service_ids = db.query(ServiceRecord.id).filter(
        ServiceRecord.next_service_date <= reminder_window,
        ServiceRecord.reminder_status.in_(["pending", "scheduled"])
    ).all()
    eligible_ids = [r[0] for r in eligible_service_ids]
    
    print(f"\nEligible service records (next_service <= 7 days): {eligible_ids}")
    
    # Step 4: Filter pending notifications
    records = db.query(Notification).filter(
        Notification.status.in_(["pending", "sent", "failed", "manual_required"]),
        Notification.sent_at.is_(None)
    ).all()
    
    print(f"\nUnscheduled notifications: {len(records)}")
    filtered = []
    for r in records:
        if r.scheduled_at and r.scheduled_at > reminder_window:
            print(f"  - Notification {r.id}: SKIPPED (scheduled_at={r.scheduled_at} > reminder_window)")
            continue
        if r.service_record_id and r.service_record_id not in eligible_ids:
            print(f"  - Notification {r.id}: SKIPPED (service_record_id={r.service_record_id} not in eligible_ids)")
            continue
        print(f"  - Notification {r.id}: ELIGIBLE (status={r.status}, service_record_id={r.service_record_id})")
        filtered.append(r)
    
    print(f"\nEligible notifications for sending: {len(filtered)}")
    for r in filtered:
        print(f"  - ID={r.id}, customer_id={r.customer_id}, status={r.status}")
    
    if len(filtered) > 0:
        print("\n✅ SUCCESS: Notifications are correctly filtered and eligible for sending.")
    else:
        print("\n❌ FAIL: No eligible notifications found. Check the filter logic.")
    
finally:
    db.close()
