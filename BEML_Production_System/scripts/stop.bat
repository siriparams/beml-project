@echo off
for /f "tokens=5" %%P in ('netstat -ano ^| findstr ":3000" ^| findstr "LISTENING"') do taskkill /PID %%P /T /F >nul 2>nul
echo Stop command sent for processes listening on port 3000.
