@echo off
setlocal
pushd "%~dp0" || exit /b 1
set "pilotMode=scan"
if /i "%~1"=="enroll" set "pilotMode=enroll"

if not exist ".venv\Scripts\python.exe" (
    python -m venv .venv
    if errorlevel 1 goto failed
)

".venv\Scripts\python.exe" -c "import cv2, PIL, arabic_reshaper, bidi" >nul 2>&1
if errorlevel 1 (
    ".venv\Scripts\python.exe" -m pip install --only-binary=:all: -r requirements.txt
    if errorlevel 1 goto failed
)

".venv\Scripts\python.exe" camera.py setup
if errorlevel 1 goto failed
".venv\Scripts\python.exe" camera.py %pilotMode%
if errorlevel 1 goto failed
popd
exit /b 0

:failed
echo.
echo The camera pilot stopped. See the error above.
pause
popd
exit /b 1
