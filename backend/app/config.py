import os
import sys
from pathlib import Path

def get_project_root():
    if getattr(sys, 'frozen', False):
        return Path(sys.executable).parent
    return Path(__file__).resolve().parent.parent.parent

def get_backend_dir():
    if getattr(sys, 'frozen', False):
        return Path(sys.executable).parent / 'backend'
    return get_project_root() / 'backend'

def get_database_dir():
    db_dir = os.environ.get('DATABASE_DIR')
    if db_dir:
        return Path(db_dir)
    if getattr(sys, 'frozen', False):
        portable_data = Path(sys.executable).parent.parent / 'data' / 'database'
        if portable_data.exists():
            return portable_data
        if sys.platform == 'win32':
            return Path(os.environ.get('LOCALAPPDATA', Path.home())) / 'FireForce' / 'database'
        return Path.home() / '.fireforce' / 'database'
    return get_project_root() / 'database'

def get_uploads_dir():
    uploads_dir = os.environ.get('UPLOADS_DIR')
    if uploads_dir:
        return Path(uploads_dir)
    if getattr(sys, 'frozen', False):
        portable_data = Path(sys.executable).parent.parent / 'data' / 'uploads'
        if portable_data.exists():
            return portable_data
        if sys.platform == 'win32':
            return Path(os.environ.get('LOCALAPPDATA', Path.home())) / 'FireForce' / 'uploads'
        return Path.home() / '.fireforce' / 'uploads'
    return get_project_root() / 'uploads'

def get_backups_dir():
    backups_dir = os.environ.get('BACKUPS_DIR')
    if backups_dir:
        return Path(backups_dir)
    if getattr(sys, 'frozen', False):
        portable_data = Path(sys.executable).parent.parent / 'data' / 'backups'
        if portable_data.exists():
            return portable_data
        if sys.platform == 'win32':
            return Path(os.environ.get('LOCALAPPDATA', Path.home())) / 'FireForce' / 'backups'
        return Path.home() / '.fireforce' / 'backups'
    return get_backend_dir() / 'backups'

def get_logs_dir():
    logs_dir = os.environ.get('LOGS_DIR')
    if logs_dir:
        return Path(logs_dir)
    if getattr(sys, 'frozen', False):
        portable_data = Path(sys.executable).parent.parent / 'data' / 'logs'
        if portable_data.exists():
            return portable_data
        if sys.platform == 'win32':
            return Path(os.environ.get('LOCALAPPDATA', Path.home())) / 'FireForce' / 'logs'
        return Path.home() / '.fireforce' / 'logs'
    return get_backend_dir() / 'logs'

PROJECT_ROOT = get_project_root()
BACKEND_DIR = get_backend_dir()
DATABASE_DIR = get_database_dir()
UPLOADS_DIR = get_uploads_dir()
BACKUPS_DIR = get_backups_dir()
LOGS_DIR = get_logs_dir()

for d in [DATABASE_DIR, UPLOADS_DIR, BACKUPS_DIR, LOGS_DIR]:
    d.mkdir(parents=True, exist_ok=True)
