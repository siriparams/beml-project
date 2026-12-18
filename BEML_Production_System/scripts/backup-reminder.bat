@echo off
setlocal
cd /d "%~dp0.."
if not exist backups mkdir backups
if not exist data\beml_production.db (
  echo Database file not found yet. Start the app once to initialize it.
  exit /b 1
)
echo IMPORTANT: Do not copy the live SQLite database file while the app is running.
echo Use the application's Backup & Restore page to create a consistent application backup.
echo Copy completed backup files to an approved external drive or secured backup location.
