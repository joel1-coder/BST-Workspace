@echo off
cd /d "%~dp0"
where python >nul 2>nul && (set PY=python) || (set PY=py)
if not exist "%PY%" if exist "%LOCALAPPDATA%\Python\bin\python.exe" set "PY=%LOCALAPPDATA%\Python\bin\python.exe"
if not exist venv %PY% -m venv venv
call venv\Scripts\activate
pip install -q -r requirements.txt
python app.py
pause
