# BEML Production Line Monitoring System

Offline-first production monitoring application for a Windows server on a private factory LAN.

## Final architecture

- Frontend: React + TypeScript, built by Vite.
- Backend: Node.js + Express + TypeScript (bundled for production).
- Database: SQLite on the server computer only.
- LAN: server listens on `0.0.0.0`; client PCs use `http://<SERVER-LAN-IP>:3000`.
- Internet: not required at runtime. No cloud database is used.

**Important:** SQLite must remain on the server computer's local disk. Do not put the `.db` file on a network share. All client computers connect to the Express API over the private LAN.

## Requirements

- Windows 10/11 server computer.
- An approved Node.js LTS runtime and npm.
- A prepared offline npm dependency cache or a verified dependency bundle for the same Node.js/Windows architecture. `better-sqlite3` includes a native module, so its Windows binary must be installed/built for the target Windows environment.
- Private factory LAN with a reserved/static server IP.

## First-time setup

1. Extract the project to a local folder, for example `C:\BEML\ProductionDashboard`.
2. Copy `.env.example` to `.env`.
3. Keep `PORT=3000` and `NODE_ENV=production`; optionally set `BEML_DB_PATH` to a local disk path.
4. Run `scripts\install.bat`. It runs `npm install --offline` (using a pre-populated npm cache) and builds the frontend and server.
5. Run `scripts\start.bat`.
6. On the server, open `http://localhost:3000`.
7. Complete the first administrator setup with a strong password (at least 12 characters).

If offline `npm ci` fails, the deployment package is not yet self-contained: prepare the exact locked dependencies, including the Windows `better-sqlite3` native module, on a separate build machine and transfer them using approved offline media. Do not connect the factory server to the public internet just to install packages.

## LAN configuration

1. Assign the server a reserved/static private IP address through the network administrator.
2. Create a Windows Defender Firewall inbound rule for TCP port 3000, restricted to the factory's Private network profile and approved client subnet.
3. On client PCs, open `http://<SERVER-LAN-IP>:3000`.
4. Do not expose port 3000 to public networks or the internet.
5. Use named accounts and strong passwords; share access only with authorized staff.

The server binds to `0.0.0.0`, so it can accept LAN requests. Network access still depends on firewall and factory network policy.

## Database and backups

- Default database: `data\beml_production.db`.
- Keep the database on the server's local NTFS disk.
- The app uses SQLite WAL mode and foreign-key enforcement.
- Use the application's **Backup & Restore** page to create application-level backups.
- Copy completed backup files to an approved separate drive/location.
- Test restore on a separate test copy before using restore on production data.
- Never overwrite or manually copy a live database while the application is running.

## Start and stop

- Start: `scripts\start.bat`
- Stop: `scripts\stop.bat` (stops the process listening on port 3000; verify that port is dedicated to this app).
- Logs: `logs\server.log`

## Build commands (development/build machine)

```powershell
npm install
npm run build
npm run start
```

## Security and operational notes

- Keep `.env`, database files, backups and logs out of public repositories and untrusted shares.
- Do not place real passwords or secrets in screenshots or ZIP archives.
- The server should be on a controlled private LAN.
- This package is a code/deployment preparation, not a certified factory system. Complete user acceptance, backup/restore, LAN load and security testing before operational use.
