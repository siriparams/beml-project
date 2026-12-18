@echo off
setlocal
cd /d "%~dp0.."
echo BEML Production Dashboard - dependency setup
echo This step requires Node.js and an npm package cache containing all locked dependencies.
where node >nul 2>nul || (echo ERROR: Node.js is not installed. Install the approved Node.js LTS runtime from offline media. & exit /b 1)
where npm >nul 2>nul || (echo ERROR: npm was not found. & exit /b 1)
if not exist .env copy .env.example .env
if not exist data mkdir data
if not exist backups mkdir backups
if not exist logs mkdir logs
call npm install --offline --no-audit --no-fund
if errorlevel 1 (
  echo ERROR: Offline dependency installation failed.
  echo Prepare the npm cache or node_modules on an internet-connected build machine using the same Node.js version,
  echo then transfer the verified dependency bundle to this server. Do not enable internet on the factory machine.
  exit /b 1
)
call npm run build
if errorlevel 1 exit /b 1
echo Setup complete. Review .env, then run scripts\start.bat.
