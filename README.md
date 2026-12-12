# Smart Attendance System

Smart Attendance manages class schedules and attendance for administrators, instructors, teaching assistants, and students. The React portal handles schedules, corrections, and reports. PocketBase validates room credentials and applies the same roster rules to RFID and camera check-ins.

## Try the handoff demo on Windows

Install Node.js 24 and Python 3.11 or newer. From the repository root in PowerShell, prepare the runtime and portal once.

```powershell
python ops/install_runtime.py
npm.cmd --prefix frontend ci
npm.cmd --prefix frontend run build
```

Launch a fresh demo whenever you need one.

```powershell
python ops/demo.py
```

Open the printed address in a private browser window. The terminal prints new sign-ins for all four roles. Sign out between roles. The demo uses temporary loopback ports and a new database. Ctrl+C closes both processes and removes the demo data. Rebuild the frontend after changing its source.

1. As admin, open Schedule for Level 1 in the current term. Check the Sunday lecture at 09:00 and section at 10:00. Save a draft and publish it.
2. As professor, check Schedule and open a historical session in Attendance. As teaching assistant, check the assigned subject and section. No physical device is needed to browse these pages.
3. As student, open History, filter a course and compare its required sessions with Courses. Late marks count toward attendance. Excused sessions remain visible and do not lower attendance.
4. As admin, download the session report in Excel and PDF. Historical sample records and the current timetable cover different terms.

Use the [deployment and recovery guide](docs/deployment-and-handover.md) for staging and production. The demo does not provision real devices or send email.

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
| [`docs/`](docs/deployment-and-handover.md) and [`ops/`](ops/) | Deployment, backups, and release verification |

## Verify the app

Run the local checks from the repository root after preparing the runtime and portal. These commands create disposable databases and leave the persistent database alone.

```powershell
python ops/demo.py --check
python ops/verify_local.py --pocketbase backend/pocketbase/.runtime/pocketbase.exe
```

The [release workflow](.github/workflows/release-checks.yml) also runs browser checks against the gateway, restores an encrypted backup, builds the deployment images and compiles the ESP32 firmware. Verify live SMTP delivery, the target deployment, and actual room devices before relying on them for attendance.
