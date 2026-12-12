@echo off
echo Building FireForce Backend...
cd backend

echo.
echo Step 1: Installing Python dependencies...
py -m pip install -r requirements.txt
py -m pip install pyinstaller

echo.
echo Step 2: Building backend executable...
py -m PyInstaller fireforce-backend.spec --distpath dist/backend --workpath build/backend --specpath build/backend

echo.
echo Step 3: Copying backend executable to project root...
if exist dist\backend\fireforce-backend.exe (
    copy /Y dist\backend\fireforce-backend.exe backend\fireforce-backend.exe
    echo Backend executable copied successfully.
) else (
    echo ERROR: Backend executable not found!
    exit /b 1
)

echo.
echo Build complete!
pause
