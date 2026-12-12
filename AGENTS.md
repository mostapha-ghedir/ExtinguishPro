# FireForce — Development Guide

## Project Overview

FireForce is an Electron desktop application for fire extinguisher inventory
and maintenance management. It consists of:

- **Frontend**: Electron + vanilla JS, single-page app in `src/index.html`
- **Backend**: FastAPI server in `backend/app/` (SQLite database)

The Electron main process (`src/index.js`) automatically starts the backend
via `py -m uvicorn app.main:app --host 127.0.0.1 --port 8000`.

## Commands

### Backend (Python — FastAPI)

```bash
# Install dependencies
cd backend
pip install -r requirements.txt

# Run the backend server
py -m uvicorn app.main:app --host 127.0.0.1 --port 8000

# Syntax check (from backend/)
py -c "import py_compile, glob; [py_compile.compile(f, doraise=True) for f in glob.glob('app/**/*.py', recursive=True)]"
```

### Frontend (Electron)

```bash
# From the project root
npm start          # Start the Electron app (auto-starts backend)
npm run make       # Package the app for distribution
```

## Key Architecture Notes

### Notification System — Redesigned Architecture

The notification system has three layers:

1. **Reminder Generator** (`app/services/reminder_generator.py:generate_reminders`)
   - Runs every 60 seconds via `main.py:sms_queue_worker`
   - Reads service records with upcoming dates (within 7 days)
   - Creates a notification ONLY if no pending/scheduled notification exists for that record
   - Prevents duplicate reminders

2. **Queue Processor — Auto Mode** (`app/services/sms_provider.py:process_sms_queue`)
   - Processes ONE pending notification per 60-second cycle
   - Respects rate limits (hourly/daily)
   - Logs every attempt in `notification_logs` table
   - On failure: retry with delay, then `manual_required`

3. **Queue Processor — Manual Mode** (`app/services/sms_provider.py:send_all_pending`)
   - Triggered by "🚀 بدأ إرسال" button in the frontend
   - Batch-sends all eligible pending notifications
   - Respects rate limits

4. **Notification Log** (`app/models/notification_logs.py:NotificationLog`)
   - Tracks every send attempt with status_before, status_after, success, error_message
   - Accessible via `GET /logs` endpoint

#### Notification Statuses
- `pending` — waiting to be sent
- `processing` — currently being sent
- `sent` — successfully sent
- `failed` — sending failed, will retry
- `manual_required` — max retries exceeded, needs manual send
- `manual_sent` — sent manually by operator
- `scheduled` — waiting for scheduled time

#### Retry Logic
- On failure: `retry_count++`, `failed_at` cleared, `scheduled_at = now + retry_delay_minutes`, status → `pending`
- After `max_retries` failures: status → `manual_required`
- On success: `failed_at` cleared, `retry_count` reset, `failed_at` cleared, status → `sent`

#### Frontend Notification Page
- Default view shows only unsent notifications (pending, failed, manual_required, manual_sent)
- Filters: by status + by time period (today/week/month/all)
- Per-row buttons: 🔄 retry, 📲 resend (custom credentials), ✉️ manual send, 📬 confirm delivery, ✅ mark as sent
- "📋 سجل الإشعارات" button opens the notification log page
