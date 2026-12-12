"""Launch the built portal against an ephemeral, seeded PocketBase on loopback."""

import argparse
import hashlib
import json
import os
import re
import secrets
import shutil
import subprocess
import tempfile
import time
from pathlib import Path
from urllib.request import Request, urlopen

from verify_local import BACKEND, ROOT, pocketbase, port, run, stop, wait_ready


def provision(origin, native, terminal=None):
    token = pocketbase(origin, "/api/collections/_superusers/auth-with-password", "POST", native)["token"]
    seed = json.loads((BACKEND / "seed_data.json").read_text(encoding="utf-8"))
    student = seed["students"][0]
    ta = next(t for t in seed["teaching_assistants"] if set(t["assigned_subjects"]) & set(student["registered_courses"]))
    course = next(s for s in ta["assigned_subjects"] if s in student["registered_courses"])
    lecture = next(s for s in seed["schedules"] if s["subject_id"] == course and s["professor_id"])
    profiles = {"admin": None, "student": student["id"], "professor": lecture["professor_id"], "ta": ta["id"]}
    accounts = {}
    for role, profile in profiles.items():
        email = f"{role}@demo.example.invalid"
        password = secrets.token_urlsafe(15)
        body = {"role": role, "email": email, "password": password, "passwordConfirm": password}
        if profile:
            body[f"{role}_profile"] = profile
        if terminal and role in ("professor", "ta"):
            body["terminal_pin"] = str(secrets.randbelow(900000) + 100000)
        pocketbase(origin, "/api/collections/portal_accounts/records", "POST", body, token)
        accounts[role] = {"role": role, "email": email, "password": password}
        if "terminal_pin" in body:
            accounts[role]["pin"] = body["terminal_pin"]

    # Keep historical sessions intact. Use the backend's current Cairo term for the demo.
    schedule = "/api/custom/admin/schedule"
    term = pocketbase(origin, schedule, token=token)["data"]
    scope = {field: term[field] for field in ("level", "semester", "academic_year")}
    common = {"subject_id": course, "room_id": lecture["room_id"], "day_of_week": "sunday"}
    group = next(g for g in seed["groups"] if g["id"] == student["group_id"])
    entries = [
        {**common, "session_type": "lecture", "professor_id": profiles["professor"],
         "lecture_slot": "1", "start_time": "09:00", "end_time": "10:00"},
        {**common, "session_type": "section", "ta_id": ta["id"], "section_number": str(group["section_number"]),
         "lecture_slot": "2", "start_time": "10:00", "end_time": "11:00"},
    ]
    draft = pocketbase(origin, schedule + "/save", "POST", {**scope, "entries": entries, "base_version_id": ""}, token)
    pocketbase(origin, schedule + "/publish", "POST", {"version_id": draft["data"]["version_id"]}, token)
    if terminal:
        # Register the paired board in this disposable database only.
        credential = (terminal / "device-token.txt").read_text(encoding="utf-8-sig").strip()
        if not re.fullmatch(r"dev_[A-Za-z0-9]{64}", credential):
            raise ValueError("Invalid pairing. Run Start-ESP32.cmd -Pair and upload the new sketch.")
        pocketbase(origin, "/api/collections/attendance_devices/records", "POST", {
            "room_id": lecture["room_id"], "label": "Demo ESP32",
            "token_hash": hashlib.sha256(credential.encode()).hexdigest(),
        }, token)
        room = next(item for item in seed["rooms"] if item["id"] == lecture["room_id"])
        print("ESP32 demo room:", room["room_code"], flush=True)
    return accounts


def launch(args, root):
    node = shutil.which("node")
    binary = Path(args.pocketbase).resolve(strict=True)
    frontend = ROOT / "frontend"
    vite = frontend / "node_modules/vite/bin/vite.js"
    if not node or not vite.is_file() or not (frontend / "dist/index.html").is_file():
        raise SystemExit("Install Node.js, run npm ci in frontend, then npm run build.")
    listen = f"127.0.0.1:{port()}"
    origin = "http://" + listen
    flags = [f"--dir={root / 'pb_data'}", "--dev=false", "--hooksDir=pb_hooks", "--migrationsDir=pb_migrations"]
    native = {"identity": "demo-operator@example.invalid", "password": "demo-" + secrets.token_urlsafe(24)}
    env = dict(os.environ, ATTENDANCE_DEV_POCKETBASE=origin)
    env.pop("ATTENDANCE_PUBLIC_ORIGIN", None)
    run([binary, "superuser", "upsert", native["identity"], native["password"], *flags], env=env, cwd=BACKEND)
    server = subprocess.Popen([binary, "serve", "--http=" + listen, *flags], cwd=BACKEND, env=env,
                              stdout=subprocess.DEVNULL)
    preview = None
    gateway = None
    try:
        if args.terminal:
            script = ROOT / "hardware/terminal_lan/gateway.mjs"
            target = [args.laptop, args.terminal, listen.split(":")[1]]
            ready_file = root / "gateway-ready"
            gateway = subprocess.Popen([node, script, "serve", *target, ready_file])
            # An old gateway can answer probes. Wait for this child to bind both ports.
            deadline = time.monotonic() + 8
            while not ready_file.is_file():
                if gateway.poll() is not None:
                    raise SystemExit("The ESP32 gateway could not start. See the error above.")
                if time.monotonic() >= deadline:
                    raise SystemExit("The ESP32 gateway did not finish starting.")
                time.sleep(0.1)
        wait_ready(origin, server)
        print("Loading the temporary demo database...", flush=True)
        seed_env = dict(env, PB_URL=origin, PB_ADMIN_EMAIL=native["identity"], PB_ADMIN_PASSWORD=native["password"])
        subprocess.run([node, "seed.js"], cwd=BACKEND, env=seed_env, check=True, timeout=180, stdout=subprocess.DEVNULL)
        accounts = provision(origin, native, args.terminal)
        if gateway:
            run([node, script, "check", *target])
        portal_port = str(port())
        portal = "http://127.0.0.1:" + portal_port
        preview = subprocess.Popen([node, vite, "preview", "--host", "127.0.0.1", "--port", portal_port, "--strictPort"],
                                   cwd=frontend, env=env, stdout=subprocess.DEVNULL)
        wait_ready(portal, preview)
        with urlopen(portal + "/login", timeout=5) as response:
            if b'id="root"' not in response.read():
                raise RuntimeError("The portal did not serve its login page.")
        if args.check:
            for role, account in accounts.items():
                request = Request(portal + "/api/custom/auth/browser/login", data=json.dumps(account).encode(),
                                  headers={"Origin": portal, "Content-Type": "application/json"})
                with urlopen(request, timeout=10) as response:
                    if json.load(response)["user"]["role"] != role:
                        raise RuntimeError(f"Incorrect role for demo {role}.")
            print("PASS demo seed, current-term publication, all four sign-ins and portal proxy")
            return
        print(f"\nOpen {portal} in a private browser window. Press Ctrl+C here to discard demo data.\n")
        for account in accounts.values():
            pin = f"  Room PIN {account['pin']}" if "pin" in account else ""
            print(f"{account['role']:12} {account['email']:34} {account['password']}{pin}", flush=True)
        while server.poll() is None and preview.poll() is None and (gateway is None or gateway.poll() is None):
            time.sleep(1)
        raise RuntimeError("A demo process stopped unexpectedly.")
    finally:
        if gateway:
            stop(gateway)
        if preview:
            stop(preview)
        stop(server)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--terminal", type=Path, help="Local paired ESP32 configuration folder")
    parser.add_argument("--laptop", default="192.168.1.100", help="Laptop address for the LAN gateway")
    parser.add_argument("--check", action="store_true", help="Test startup and shut down without showing passwords.")
    parser.add_argument("--pocketbase", default=BACKEND / ".runtime" / ("pocketbase.exe" if os.name == "nt" else "pocketbase"))
    try:
        with tempfile.TemporaryDirectory(prefix="attendance-demo-") as directory:
            launch(parser.parse_args(), Path(directory))
    except KeyboardInterrupt:
        print("\nDemo closed.")
