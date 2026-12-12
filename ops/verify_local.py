"""Run the release checks with a disposable loopback PocketBase instance."""

import argparse
import contextlib
import json
import os
import secrets
import shutil
import socket
import subprocess
import sys
import tempfile
import time
from pathlib import Path

from backup import pocketbase


ROOT = Path(__file__).resolve().parents[1]
BACKEND = ROOT / "backend/pocketbase"
TESTS = BACKEND / "tests"


def port():
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        return listener.getsockname()[1]


def wait_ready(origin, process):
    for _ in range(100):
        if process.poll() is not None:
            raise RuntimeError(f"Fixture process exited with status {process.returncode}.")
        try:
            if pocketbase(origin, "/api/ready")["status"] == "ready":
                return
        except (ValueError, OSError, KeyError):
            pass
        time.sleep(0.2)
    raise RuntimeError("Fixture readiness timed out.")


def stop(process):
    if process.poll() is None:
        process.terminate()
        try:
            process.wait(timeout=8)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait()


def run(command, *, env=None, cwd=ROOT):
    subprocess.run([str(item) for item in command], cwd=cwd, env=env, timeout=180, check=True)


def setup_browser_fixture(origin, native, path, csv):
    token = pocketbase(origin, "/api/collections/_superusers/auth-with-password", "POST", native)["token"]

    def create(collection, body):
        return pocketbase(origin, f"/api/collections/{collection}/records", "POST", body, token)

    account = {"identity": "gateway-admin@example.invalid", "password": secrets.token_urlsafe(24)}
    create("portal_accounts", {
        "role": "admin", "email": account["identity"], "password": account["password"],
        "passwordConfirm": account["password"],
    })
    subject = create("subjects", {
        "code": "GW01", "subject_code": "GW01", "name_en": "Gateway fixture", "name_ar": "Gateway fixture",
        "department": "Test", "level": 1,
    })
    professor = create("professors", {
        "name_en": "Gateway professor", "name_ar": "Gateway professor", "national_id": "90000000000359",
        "email": "gateway-prof@example.invalid", "department": "Test",
    })
    create("rooms", {"room_code": "GX-1", "building": "Gateway", "capacity": 25})
    group = create("groups", {"group_name": "Gateway Group", "subject_id": subject["id"], "section_number": 1})
    student = create("students", {
        "name_en": "Gateway student", "name_ar": "Gateway student", "national_id": "90000000000360",
        "email": "gateway-student@example.invalid", "faculty": "Test", "major": "Test", "level": "1",
        "enrolled_subjects": [subject["id"]], "group_id": group["id"], "enrollment_status": "Active",
    })
    ta = create("teaching_assistants", {
        "email": "gateway-ta@example.invalid", "name": "Gateway TA", "status": "active",
        "assigned_subjects": [subject["id"]],
    })
    account["roles"] = {}
    for role, profile in (("professor", professor), ("student", student), ("ta", ta)):
        password = secrets.token_urlsafe(24)
        create("portal_accounts", {
            "role": role, "email": profile["email"], "password": password, "passwordConfirm": password,
            f"{role}_profile": profile["id"],
        })
        account["roles"][role] = {"identity": profile["email"], "password": password}
    path.write_text(json.dumps(account), encoding="utf-8")
    csv.write_text("day_of_week,lecture_slot,subject_code,session_type,professor_email,ta_email,room_name,group_name,section_number\n"
                   "saturday,1,GW01,lecture,gateway-prof@example.invalid,gateway-ta@example.invalid,GX-1,Gateway Group,\n",
                   encoding="utf-8")


def verify(args, root):
    binary = Path(args.pocketbase).resolve(strict=True)
    db = root / "pb_data"
    listen = port()
    origin = f"http://127.0.0.1:{listen}"
    metrics_key = secrets.token_urlsafe(36)
    env = dict(os.environ, ATTENDANCE_METRICS_TOKEN=metrics_key, ATTENDANCE_PRIVATE_LOGS="1")
    env.pop("ATTENDANCE_PUBLIC_ORIGIN", None)
    flags = ["--dev=false", "--hooksDir=pb_hooks", "--migrationsDir=pb_migrations"]
    # A leading "-" in a random positional password is parsed as a CLI flag.
    native = {"identity": "release-operator@example.invalid", "password": "test-" + secrets.token_urlsafe(24)}
    credentials = root / "credentials.json"
    credentials.write_text(json.dumps(native), encoding="utf-8")
    state = root / "state.json"
    run([binary, "superuser", "upsert", native["identity"], native["password"], f"--dir={db}", *flags],
        env=env, cwd=BACKEND)

    @contextlib.contextmanager
    def server(folder):
        with (root / "server.log").open("ab") as log:
            process = subprocess.Popen([binary, "serve", f"--dir={folder}", f"--http=127.0.0.1:{listen}", *flags],
                                       cwd=BACKEND, env=env, stdout=log, stderr=log)
            try:
                wait_ready(origin, process)
                yield
            finally:
                stop(process)

    with server(db):
        run([args.node, ROOT / "frontend/tests/studentAttendance.test.mjs"], env=env)
        run([args.node, TESTS / "attendance-calendar.test.cjs"], env=env)
        run([args.node, TESTS / "phase2-smoke.mjs", origin, credentials, state], env=env)
    with server(db):
        run([args.node, TESTS / "phase2-smoke.mjs", origin, credentials, state, "resume"], env=env)
        run([args.node, TESTS / "phase3-smoke.mjs", origin, credentials], env=env)
        if pocketbase(origin, "/api/ops/metrics", token=metrics_key)["overdue_sessions"] != 0:
            raise RuntimeError("A completed fixture left overdue attendance sessions.")
        try:
            pocketbase(origin, "/api/ops/metrics")
        except ValueError as error:
            if "HTTP 401" not in str(error):
                raise
        else:
            raise RuntimeError("Metrics were available without an operations credential.")
        print("PASS release readiness and private metrics", flush=True)
        if args.backup:
            identity = root / "age-identity.txt"
            subprocess.run(["age-keygen", "-o", str(identity)], capture_output=True, timeout=30, check=True)
            recipient = subprocess.check_output(["age-keygen", "-y", str(identity)], text=True).strip()
            backup_env = dict(env, PB_BACKUP_EMAIL=native["identity"], PB_BACKUP_PASSWORD=native["password"],
                              ATTENDANCE_BACKUP_IDENTITY=str(identity), ATTENDANCE_BACKUP_RECIPIENT=recipient)
            storage = root / "backup-store"
            command = [sys.executable, ROOT / "ops/backup.py"]
            common = ["--environment", "local", "--repository", storage]
            run([*command, "save", *common, "--pocketbase", origin], env=backup_env)
            run([*command, "verify", *common, "--extract-to", root / "restored"], env=backup_env)
    if args.backup:
        with server(root / "restored"):
            if pocketbase(origin, "/api/ready")["status"] != "ready":
                raise RuntimeError("The restored instance did not become ready.")
            print("PASS restored snapshot boots with the release runtime", flush=True)
    if args.browser:
        with server(db):
            browser_run(args, root, origin, listen, native, env)


def browser_run(args, root, origin, listen, native, env):
    credentials = root / "browser.json"
    csv = root / "browser.csv"
    setup_browser_fixture(origin, native, credentials, csv)
    name = "attendance-gateway-" + secrets.token_hex(5)
    devtools = port()
    if args.nginx:
        (root / "logs").mkdir()
        (root / "temp").mkdir()
        gateway_port = port()
        portal = f"http://127.0.0.1:{gateway_port}"
        binary = Path(args.nginx).resolve(strict=True)
        frontend = Path(args.frontend_dist).resolve(strict=True)
        template = (ROOT / "frontend/nginx.conf.template").read_text(encoding="utf-8")
        substitutions = {
            "${POCKETBASE_UPSTREAM}": f"127.0.0.1:{listen}",
            "listen 80;": f"listen 127.0.0.1:{gateway_port};",
            "/usr/share/nginx/html": f'"{frontend.as_posix()}"',
            "/dev/stdout": "gateway-access.log",
            "/dev/stderr": "gateway-error.log",
        }
        for old, new in substitutions.items():
            template = template.replace(old, new)
        config = root / "nginx.conf"
        mime_types = binary.parent / "conf/mime.types"
        # A standalone nginx executable may have no adjacent installation tree.
        types = (f'include "{mime_types.as_posix()}";' if mime_types.is_file() else
                 "types { text/html html; text/css css; application/javascript js mjs; "
                 "image/svg+xml svg; font/woff2 woff2; font/ttf ttf; application/json json; }")
        config.write_text(f'daemon off; events {{}} http {{ {types}\n{template}\n}}\n',
                          encoding="utf-8")
        gateway_command = [binary, "-p", root.as_posix() + "/", "-c", config.as_posix()]
        # Check the generated config before launching so syntax and path errors are visible.
        run([*gateway_command, "-t"])
        access_log = root / "gateway-access.log"
    else:
        portal = "http://127.0.0.1"
        gateway_command = ["docker", "run", "--rm", "--network", "host", "--name", name, "-e",
                           f"POCKETBASE_UPSTREAM=127.0.0.1:{listen}", args.portal_image]
        access_log = root / "gateway.log"
    with (root / "gateway.log").open("wb") as gateway_log, (root / "browser.log").open("wb") as browser_log:
        gateway = subprocess.Popen(gateway_command, stdout=gateway_log, stderr=gateway_log)
        browser = None
        try:
            wait_ready(portal, gateway)
            pocketbase(portal, "/api/ready?rfid=synthetic-private-canary")
            browser = subprocess.Popen([args.browser, "--headless=new", "--disable-gpu", "--no-first-run",
                                        "--disable-extensions", "--no-default-browser-check",
                                        "--remote-debugging-address=127.0.0.1", f"--remote-debugging-port={devtools}",
                                        f"--user-data-dir={root / 'browser-profile'}", "about:blank"],
                                       stdout=browser_log, stderr=browser_log)
            run([args.node, ROOT / "ops/browser-smoke.mjs", portal, f"http://127.0.0.1:{devtools}", credentials, csv], env=env)
        finally:
            if browser:
                stop(browser)
            if args.nginx and gateway.poll() is None:
                subprocess.run([*gateway_command, "-s", "stop"],
                               capture_output=True, timeout=10, check=False)
            elif args.portal_image:
                subprocess.run(["docker", "stop", "-t", "2", name], capture_output=True, timeout=10, check=False)
            stop(gateway)
    events = access_log.read_text(encoding="utf-8", errors="replace")
    if "synthetic-private-canary" in events or '"route":"health"' not in events:
        raise RuntimeError("Gateway access log redaction failed.")
    print("PASS structured gateway logging excludes query data", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pocketbase", required=True)
    parser.add_argument("--node", default=shutil.which("node"))
    parser.add_argument("--backup", action="store_true")
    parser.add_argument("--portal-image")
    parser.add_argument("--nginx")
    parser.add_argument("--frontend-dist")
    parser.add_argument("--browser")
    args = parser.parse_args()
    if (args.portal_image and args.nginx) or bool(args.nginx) != bool(args.frontend_dist):
        parser.error("Choose either a gateway image or an Nginx binary and frontend build.")
    if bool(args.portal_image or args.nginx) != bool(args.browser):
        parser.error("Supply --browser with the selected gateway configuration.")
    if not args.node:
        parser.error("Node.js is required.")
    with tempfile.TemporaryDirectory(prefix="attendance-release-", ignore_cleanup_errors=True) as directory:
        root = Path(directory)
        try:
            verify(args, root)
        except subprocess.SubprocessError as error:
            print(f"Release subprocess failed ({type(error).__name__}).", file=sys.stderr)
            log = root / "server.log"
            if log.exists():
                signals = ("panic", "fatal", "failed to execute", "failed to initialize")
                issues = [line.split(" [", 1)[0] for line in log.read_text(errors="replace").splitlines()
                          if any(signal in line.lower() for signal in signals)]
                for issue in issues[-8:]:
                    print(issue[:300], file=sys.stderr)
            return 1
        except (RuntimeError, ValueError, OSError) as error:
            print("Release checks failed:", error, file=sys.stderr)
            return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
