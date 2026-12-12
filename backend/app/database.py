import os
import sys
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker, declarative_base

def get_database_dir():
    # First priority: DATABASE_DIR from Electron (set via env var in startServer)
    env_db_dir = os.environ.get('DATABASE_DIR')
    if env_db_dir and os.path.exists(env_db_dir):
        return env_db_dir
    if env_db_dir:
        try:
            os.makedirs(env_db_dir, exist_ok=True)
            return env_db_dir
        except Exception:
            pass

    if getattr(sys, 'frozen', False):
        exe_dir = os.path.dirname(sys.executable)
        parent_dir = os.path.dirname(exe_dir)
        
        # In production (frozen), store database next to the application executable
        app_dir = os.path.join(parent_dir, 'data', 'database')
        if os.path.exists(os.path.join(parent_dir, 'FireForce.exe')) or os.path.exists(os.path.join(parent_dir, 'data')):
            os.makedirs(app_dir, exist_ok=True)
            return app_dir
        
        # Fallback: try to create data/database next to the exe
        fallback_dir = os.path.join(parent_dir, 'data', 'database')
        try:
            os.makedirs(fallback_dir, exist_ok=True)
            return fallback_dir
        except Exception:
            pass
        
        # Last resort: LOCALAPPDATA
        if sys.platform == 'win32':
            base_dir = os.path.join(os.environ.get('LOCALAPPDATA', os.path.expanduser('~')), 'FireForce')
        else:
            base_dir = os.path.join(os.path.expanduser('~'), '.fireforce')
        db_dir = os.path.join(base_dir, 'database')
        os.makedirs(db_dir, exist_ok=True)
        return db_dir
    return os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), 'database')

DATABASE_DIR = get_database_dir()
DATABASE_PATH = os.path.join(DATABASE_DIR, 'app.db')

os.makedirs(DATABASE_DIR, exist_ok=True)

DATABASE_URL = f"sqlite:///{DATABASE_PATH}"

# NOTE ON PERFORMANCE:
# By default SQLite uses a rollback-journal + FULL fsync on every commit.
# That means every single db.commit() call pays a full disk sync, and while
# one connection is writing, ALL other reads/writes are blocked until it is
# done. In a desktop app where several small commits happen back-to-back for
# a single user action (e.g. creating an operation -> operation, items,
# service record, expense, log all committed separately), this adds up to
# very noticeable UI freezes, and gets dramatically worse on slow disks,
# antivirus-scanned folders, or network drives.
#
# WAL (Write-Ahead Logging) mode lets readers keep working while a writer is
# active, and `synchronous=NORMAL` avoids an fsync on every single commit
# while still being safe under WAL. `busy_timeout` makes concurrent
# read/write attempts wait and retry instead of immediately raising
# "database is locked" errors.
engine = create_engine(
    DATABASE_URL,
    echo=False,
    connect_args={"timeout": 30},
)

@event.listens_for(engine, "connect")
def _set_sqlite_pragma(dbapi_connection, connection_record):
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA journal_mode=WAL")
    cursor.execute("PRAGMA synchronous=NORMAL")
    cursor.execute("PRAGMA busy_timeout=30000")
    # NOTE: foreign_keys enforcement is intentionally left OFF here (SQLite's
    # default). Turning it on was tested and found several existing delete
    # endpoints (delete_customer, delete_product, delete_notification) that
    # don't clean up related rows first and would start failing with
    # "FOREIGN KEY constraint failed" the moment enforcement is enabled -
    # this is also why notification_logs already has orphaned rows pointing
    # at deleted notifications. See the write-up for details; enabling this
    # safely needs those delete endpoints fixed first as a follow-up task.
    cursor.close()

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

def _migrate(db):
    from sqlalchemy import inspect, text
    insp = inspect(db.bind)
    if 'products' in insp.get_table_names():
        cols = [c['name'] for c in insp.get_columns('products')]
        if 'emoji' not in cols:
            db.execute(text("ALTER TABLE products ADD COLUMN emoji VARCHAR(10) DEFAULT '🧯' NOT NULL"))
            db.commit()
    if 'event_logs' not in insp.get_table_names():
        db.execute(text("""
            CREATE TABLE event_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                timestamp DATETIME NOT NULL,
                category VARCHAR(50) NOT NULL,
                event_type VARCHAR(50) NOT NULL,
                message TEXT NOT NULL,
                event_metadata TEXT,
                related_id INTEGER
            )
        """))
        db.commit()
    
    if 'expenses' not in insp.get_table_names():
        db.execute(text("""
            CREATE TABLE expenses (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                amount NUMERIC(10, 2) NOT NULL,
                category VARCHAR(100) NOT NULL,
                description VARCHAR(500) NOT NULL,
                expense_date DATETIME NOT NULL,
                notes TEXT,
                operation_id INTEGER,
                created_at DATETIME NOT NULL,
                updated_at DATETIME NOT NULL,
                FOREIGN KEY (operation_id) REFERENCES operations (id)
            )
        """))
        db.commit()
    elif 'operation_id' not in [c['name'] for c in insp.get_columns('expenses')]:
        db.execute(text("ALTER TABLE expenses ADD COLUMN operation_id INTEGER REFERENCES operations(id)"))
        db.commit()

    # --- customer_default_purchases table (قائمة المشتريات الافتراضية) ---
    if 'customer_default_purchases' not in insp.get_table_names():
        db.execute(text("""
            CREATE TABLE customer_default_purchases (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                customer_id INTEGER NOT NULL,
                product_id INTEGER NOT NULL,
                quantity INTEGER NOT NULL DEFAULT 1,
                unit_price NUMERIC(10, 2) NOT NULL,
                created_at DATETIME NOT NULL,
                FOREIGN KEY (customer_id) REFERENCES customers (id),
                FOREIGN KEY (product_id) REFERENCES products (id)
            )
        """))
        db.commit()

    # --- Add new customer columns if missing (nis, nif, commercial_register, bank_account) ---
    if 'customers' in insp.get_table_names():
        customer_cols = [c['name'] for c in insp.get_columns('customers')]
        for col_name, col_type in [('nis', 'VARCHAR(50)'), ('nif', 'VARCHAR(50)'), ('commercial_register', 'VARCHAR(100)'), ('bank_account', 'VARCHAR(100)')]:
            if col_name not in customer_cols:
                db.execute(text(f"ALTER TABLE customers ADD COLUMN {col_name} {col_type}"))
                db.commit()

    # --- Allow "no name" customers (phone-only) and "no customer" operations ---
    # SQLite can't ALTER a column's NOT NULL constraint in place, so when an
    # older database still has the old constraint we rebuild the table.
    _relax_not_null(db, insp, 'customers', 'full_name')
    _relax_not_null(db, insp, 'operations', 'customer_id')


def _relax_not_null(db, insp, table_name, column_name):
    """Rebuild `table_name` so that `column_name` allows NULL, if it doesn't already.

    Safe no-op if the table doesn't exist yet (fresh install: the model
    already declares the column nullable) or the column is already nullable.

    This uses a *separate raw sqlite3 connection* (not the SQLAlchemy
    session) because the pragmas involved (`foreign_keys`, `legacy_alter_table`)
    can't be changed mid-transaction, and because SQLite silently rewrites
    OTHER tables' `FOREIGN KEY ... REFERENCES <table_name>` clauses whenever
    `<table_name>` is renamed (unless `legacy_alter_table` is on) — without
    that pragma, dropping the old renamed-away table fails with
    "FOREIGN KEY constraint failed" because the sibling tables (operations,
    service_records, notifications, ...) end up pointing at the renamed
    temp table instead of the freshly recreated one.
    """
    if table_name not in insp.get_table_names():
        return
    cols = insp.get_columns(table_name)
    target = next((c for c in cols if c['name'] == column_name), None)
    if target is None or target.get('nullable', True):
        return  # already nullable (or column missing, nothing to do)

    import sqlite3
    from . import models  # noqa: F401 - ensure all models are registered
    table_obj = Base.metadata.tables[table_name]

    tmp_name = f"{table_name}_migrate_tmp"
    col_names = [c['name'] for c in cols]
    col_list_sql = ", ".join(col_names)

    # Build the CREATE TABLE statement from the model's own DDL so the
    # rebuilt table matches the current model exactly (indexes are created
    # separately by _create_indexes()).
    from sqlalchemy.schema import CreateTable
    create_table_sql = str(CreateTable(table_obj).compile(dialect=engine.dialect)).strip()

    raw = sqlite3.connect(DATABASE_PATH, timeout=30)
    try:
        before_count = raw.execute(f"SELECT COUNT(*) FROM {table_name}").fetchone()[0]

        raw.execute("PRAGMA foreign_keys=OFF")
        raw.execute("PRAGMA legacy_alter_table=ON")
        raw.execute(f"ALTER TABLE {table_name} RENAME TO {tmp_name}")
        raw.execute(create_table_sql)
        raw.execute(f"INSERT INTO {table_name} ({col_list_sql}) SELECT {col_list_sql} FROM {tmp_name}")
        raw.execute(f"DROP TABLE {tmp_name}")
        raw.commit()
        raw.execute("PRAGMA legacy_alter_table=OFF")

        # Sanity check: same row count, and this specific table no longer
        # appears as the broken side of any dangling foreign key. We only
        # assert on rows involving *this* table, since other pre-existing
        # data issues unrelated to this migration (if any) are not this
        # migration's responsibility to fix or fail on.
        after_count = raw.execute(f"SELECT COUNT(*) FROM {table_name}").fetchone()[0]
        if after_count != before_count:
            raw.rollback()
            raise RuntimeError(
                f"Migration of {table_name}.{column_name} changed row count "
                f"({before_count} -> {after_count}), aborting."
            )
        bad_fks = [row for row in raw.execute("PRAGMA foreign_key_check").fetchall() if row[2] == table_name]
        if bad_fks:
            raw.rollback()
            raise RuntimeError(f"Migration of {table_name}.{column_name} left dangling foreign keys: {bad_fks}")
    finally:
        raw.execute("PRAGMA foreign_keys=ON")
        raw.close()


def _create_indexes(db):
    from sqlalchemy import text, inspect
    insp = inspect(db.bind)
    
    indexes = [
        ("ix_notifications_status", "CREATE INDEX IF NOT EXISTS ix_notifications_status ON notifications (status)"),
        ("ix_notifications_service_record_id", "CREATE INDEX IF NOT EXISTS ix_notifications_service_record_id ON notifications (service_record_id)"),
        ("ix_notifications_scheduled_at", "CREATE INDEX IF NOT EXISTS ix_notifications_scheduled_at ON notifications (scheduled_at)"),
        ("ix_notifications_sent_at", "CREATE INDEX IF NOT EXISTS ix_notifications_sent_at ON notifications (sent_at)"),
        ("ix_notifications_created_at", "CREATE INDEX IF NOT EXISTS ix_notifications_created_at ON notifications (created_at)"),
        ("ix_customers_phone", "CREATE UNIQUE INDEX IF NOT EXISTS ix_customers_phone ON customers (phone)"),
        # فهارس للعلاقات الأكثر استعمالاً (بدونها كل بحث يمر على الجدول كاملاً)
        ("ix_operations_customer_id", "CREATE INDEX IF NOT EXISTS ix_operations_customer_id ON operations (customer_id)"),
        ("ix_operations_created_at", "CREATE INDEX IF NOT EXISTS ix_operations_created_at ON operations (created_at)"),
        ("ix_operation_items_operation_id", "CREATE INDEX IF NOT EXISTS ix_operation_items_operation_id ON operation_items (operation_id)"),
        ("ix_service_records_customer_id", "CREATE INDEX IF NOT EXISTS ix_service_records_customer_id ON service_records (customer_id)"),
        ("ix_service_records_operation_id", "CREATE INDEX IF NOT EXISTS ix_service_records_operation_id ON service_records (operation_id)"),
        ("ix_service_records_next", "CREATE INDEX IF NOT EXISTS ix_service_records_next ON service_records (next_service_date)"),
        ("ix_notifications_customer_id", "CREATE INDEX IF NOT EXISTS ix_notifications_customer_id ON notifications (customer_id)"),
        ("ix_expenses_operation_id", "CREATE INDEX IF NOT EXISTS ix_expenses_operation_id ON expenses (operation_id)"),
        ("ix_expenses_date", "CREATE INDEX IF NOT EXISTS ix_expenses_date ON expenses (expense_date)"),
        ("ix_event_logs_timestamp", "CREATE INDEX IF NOT EXISTS ix_event_logs_timestamp ON event_logs (timestamp)"),
        ("ix_cdp_customer_id", "CREATE INDEX IF NOT EXISTS ix_cdp_customer_id ON customer_default_purchases (customer_id)"),
    ]
    
    existing_indexes = [idx['name'] for idx in insp.get_indexes('notifications')]
    existing_indexes += [idx['name'] for idx in insp.get_indexes('customers')]
    
    for idx_name, sql in indexes:
        if idx_name not in existing_indexes:
            try:
                db.execute(text(sql))
            except Exception:
                pass  # جدول غير موجود في قاعدة قديمة — لا يوقف التشغيل
    db.commit()
    try:
        db.execute(text("PRAGMA optimize"))
    except Exception:
        pass

def init_db():
    from . import models
    Base.metadata.create_all(bind=engine)
    from sqlalchemy.orm import Session
    db = SessionLocal()
    try:
        _migrate(db)
        _create_indexes(db)
        # قيمة قديمة «sent» لحالة السجل أصبحت «completed» (منجز)
        from sqlalchemy import text as _t
        try:
            db.execute(_t("UPDATE service_records SET reminder_status='completed' WHERE reminder_status='sent'"))
            # عمليات تشير لعميل محذوف سابقاً (خلل قديم) → تصبح «بيع سريع» بدل عرض «—»
            db.execute(_t("UPDATE operations SET customer_id=NULL WHERE customer_id IS NOT NULL AND customer_id NOT IN (SELECT id FROM customers)"))
            db.commit()
        except Exception:
            db.rollback()
    finally:
        db.close()
    from .services.auto_complete import register
    register()
