@echo off
call "%~dp0start.cmd" enroll
if errorlevel 1 exit /b 1
pause
