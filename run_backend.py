#!/usr/bin/env python3
import sys
import os

current_dir = os.path.dirname(os.path.abspath(__file__))
print(f"[Launcher] current_dir: {current_dir}")
print(f"[Launcher] sys.path before: {sys.path}")

sys.path.insert(0, current_dir)
sys.path.insert(0, os.path.join(current_dir, 'app'))

print(f"[Launcher] sys.path after: {sys.path}")

os.chdir(current_dir)

if __name__ == '__main__':
    import uvicorn
    uvicorn.run('app.main:app', host='127.0.0.1', port=8000, log_level='info')
