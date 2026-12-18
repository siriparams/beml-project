@echo off
setlocal
cd /d "%~dp0.."
if not exist dist-server\server.js (
  echo Application build not found. Run scripts\install.bat first.
  exit /b 1
)
if not exist logs mkdir logs
start "BEML Production Dashboard" /min cmd /c "npm run start >> logs\server.log 2>&1"
echo BEML server starting. Open http://localhost:3000 after a few seconds.
echo Other authorized factory PCs: http://SERVER-LAN-IP:3000
