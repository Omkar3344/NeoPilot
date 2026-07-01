@echo off
echo Starting NeoPilot Backend...
echo.

REM Create the virtual environment if it doesn't exist (Python 3.12)
if not exist "myenv\Scripts\python.exe" (
    echo Creating Python virtual environment with Python 3.12...
    py -3.12 -m venv myenv
    if errorlevel 1 (
        echo ERROR: Failed to create virtual environment. Is Python 3.12 installed?
        echo Run "py --list" to see available versions.
        pause
        exit /b 1
    )
)

echo Activating virtual environment...
call myenv\Scripts\activate.bat

echo Installing dependencies...
python -m pip install --upgrade pip
pip install -r requirements.txt

echo.
echo Starting FastAPI server...
echo Backend will be available at: http://127.0.0.1:8001
echo WebSocket endpoint: ws://127.0.0.1:8001/ws
echo.

python main.py
