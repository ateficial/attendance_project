# Smart Attendance System

Smart Attendance manages class schedules and attendance for administrators, instructors, teaching assistants, and students. The React portal handles schedules, corrections, and reports. PocketBase validates room credentials and applies the same roster rules to RFID and camera check-ins.

## Run locally on Windows

Install Node.js 24 and Python 3.11 or newer. From the repository root, start PocketBase in one PowerShell window.

```powershell
Set-Location backend/pocketbase
.\setup.ps1
```

PocketBase listens at `http://127.0.0.1:8090`. Open the setup link printed in its terminal on first run. Use the [backend guide](backend/README.md) to create portal accounts or load the synthetic fixture into a disposable database.

From the repository root in another PowerShell window, start the portal.

```powershell
Set-Location frontend
npm.cmd ci
npm.cmd run dev -- --host 127.0.0.1 --strictPort
```

Open the [local portal](http://127.0.0.1:3000). Keep both PowerShell windows open while using it.

## Project layout

| Directory | Contents |
| --- | --- |
| [`frontend/`](frontend/) | React portal, role-based dashboards, and attendance reports |
| [`backend/pocketbase/`](backend/README.md) | PocketBase migrations, timetable and attendance APIs, and synthetic demo fixture |
| [`hardware/`](hardware/README.md) | ESP32 firmware, keypad and RC522 wiring, and room device setup |
| [`hardware/camera_pilot/`](hardware/camera_pilot/README.md) | Optional Windows camera pilot with local face enrollment |
| [`docs/`](docs/deployment-and-handover.md) and [`ops/`](ops/) | Deployment, backups, release verification, and the [local hardware handoff](docs/hardware-handoff.md) |

## Verify the app

Run the backend smoke suite from the repository root after installing PocketBase. The suite creates its own disposable database.

```powershell
.\backend\pocketbase\tests\run-local.ps1
npm.cmd --prefix frontend run build
```
