# Implementation notes — SQLite + factory LAN edition

## Changes applied in this revision

1. Standardized the project package name/version and added a production build pipeline that builds the Vite frontend and bundles the Express/TypeScript server into `dist-server/server.js`.
2. Changed production startup to run the compiled server with Node instead of `node server.ts`.
3. Loaded `.env` using `dotenv/config` before application modules read environment variables.
4. Added basic HTTP security headers and disabled Express's `X-Powered-By` header.
5. Added in-memory login throttling: eight failed attempts per client IP in a ten-minute window trigger a ten-minute block. A successful login clears the counter.
6. Increased first-admin password minimum from six to twelve characters.
7. Kept the Express server bound to `0.0.0.0` for authorized factory LAN access.
8. Removed the unused PostgreSQL/Flask/Angular deployment kit and its code-browser UI/routes so the package has one declared architecture: React + Express + SQLite.
9. Replaced the AI Studio starter README with Windows/SQLite/LAN deployment instructions and added Windows batch scripts.
10. Updated `.env.example` and `.gitignore` for the SQLite deployment.

## Final LAN topology

- One designated Windows server computer runs the Express process.
- SQLite is stored on the server's local disk (`data/beml_production.db` by default).
- All operator/supervisor PCs connect to the Express HTTP API over the private factory LAN.
- The SQLite database file is never opened from client PCs and is never stored on a network share.

## Important limitations before operational use

- The uploaded archive did not contain `node_modules`, the real SQLite database file, or a Windows Node.js runtime. Therefore this revision cannot be a self-contained click-to-install offline bundle yet.
- `scripts/install.bat` expects Node.js/npm already installed and a pre-populated npm cache containing every dependency. `better-sqlite3` is a native module and must be prepared for the target Windows architecture/Node ABI.
- Dependency installation/build and end-to-end UI/API/database tests could not be run in this environment because dependencies were not present and the npm cache did not contain the packages. Core TypeScript server/database/auth/API files passed Node's TypeScript syntax check.
- The current login throttle is in-memory and resets when the server restarts. It is a useful baseline, not a substitute for a full security review.
- LAN traffic is HTTP. Restrict port 3000 to the private factory subnet using Windows Firewall and network controls. For sensitive production use, add HTTPS at an approved internal reverse proxy before deployment.
- The existing application-level JSON backup feature remains in place. Validate backup/restore on a separate test database before trusting it for production records.

## Next validation steps on the actual Windows server

1. Prepare the offline Node/npm dependency bundle including the Windows `better-sqlite3` native binary.
2. Run `scripts/install.bat` and resolve any native-module/build errors before production.
3. Start the app and verify `/api/health` reports SQLite connected.
4. Create a test administrator and verify login throttling and all role flows.
5. Enter test production, downtime and quality records; verify calculations and reports.
6. Create a backup, restore it into a separate test instance, and reconcile row counts.
7. Test two or more client PCs on the factory LAN, with the firewall rule limited to the approved subnet.
8. Obtain factory IT/security and process-owner acceptance before using live production data.
