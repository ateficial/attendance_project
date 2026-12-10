"""Create encrypted PocketBase backups and verify recovery in a new directory."""

import argparse
import hashlib
import json
import os
import re
import shutil
import sqlite3
import stat
import subprocess
import sys
import tempfile
import time
import uuid
import zipfile
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path, PurePosixPath
from urllib.error import HTTPError
from urllib.parse import quote, urlencode, urlparse
from urllib.request import HTTPRedirectHandler, Request, build_opener


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


HTTP = build_opener(NoRedirect())
TABLES = {
    "students": "id",
    "schedules": "id,subject_id,room_id,is_active",
    "sessions": "id,schedule_id,status,total_students,present_count,late_count,absent_count,excused_count",
    "attendance_records": "id,session_id,student_id,subject_id,status,check_in_time",
    "attendance_corrections": "id,session_id,student_id,new_status",
}


def utc_now():
    return datetime.now(timezone.utc)


def sha256(path):
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def require_env(name):
    value = os.environ.get(name, "")
    if not value:
        raise ValueError(f"Set {name} on the trusted operator or backup runner.")
    return value


def private_origin(value):
    url = urlparse(value)
    if url.scheme not in {"http", "https"} or url.hostname not in {"127.0.0.1", "::1", "localhost"}:
        raise ValueError("Use the loopback PocketBase listener or a private tunnel.")
    if url.path not in {"", "/"} or url.query or url.fragment or url.username:
        raise ValueError("Supply a PocketBase origin without a path or credentials.")
    return value.rstrip("/")


def pocketbase(origin, path, method="GET", body=None, token=None, destination=None, timeout=120):
    headers = {"Authorization": f"Bearer {token}"} if token else {}
    if body is not None:
        headers["Content-Type"] = "application/json"
    request = Request(origin + path, data=json.dumps(body).encode() if body is not None else None,
                      headers=headers, method=method)
    try:
        with HTTP.open(request, timeout=timeout) as response:
            if destination:
                with destination.open("xb") as out:
                    shutil.copyfileobj(response, out)
                return None
            return None if response.status == 204 else json.load(response)
    except HTTPError as error:
        route = path.split("?", 1)[0]
        try:
            details = json.load(error).get("data", {})
            codes = ", ".join(f"{field}={value.get('code', 'invalid')}" for field, value in details.items()
                              if isinstance(value, dict))
        except (ValueError, AttributeError):
            codes = ""
        error.close()
        raise ValueError(f"PocketBase {method} {route} returned HTTP {error.code}" + (f" ({codes})." if codes else ".")) from None
    except OSError as error:
        route = path.split("?", 1)[0]
        raise ValueError(f"PocketBase {method} {route} transport failed ({type(error).__name__}).") from None


def export_snapshot(origin, filename, output):
    token = pocketbase(origin, "/api/collections/_superusers/auth-with-password", "POST",
                       {"identity": require_env("PB_BACKUP_EMAIL"), "password": require_env("PB_BACKUP_PASSWORD")})["token"]
    pocketbase(origin, "/api/backups", "POST", {"name": filename}, token)
    deadline = time.monotonic() + 240
    while time.monotonic() < deadline:
        backups = pocketbase(origin, "/api/backups", token=token)
        if any(item["key"] == filename and item["size"] > 0 for item in backups):
            file_token = pocketbase(origin, "/api/ops/backup-token", method="POST", token=token)["token"]
            pocketbase(origin, "/api/backups/" + quote(filename) + "?" + urlencode({"token": file_token}),
                       destination=output)
            return token
        time.sleep(2)
    raise ValueError("The native backup did not become available within four minutes.")


def unpack(source, output):
    with zipfile.ZipFile(source) as archive:
        names = set()
        for item in archive.infolist():
            path = PurePosixPath(item.filename)
            key = str(path).casefold()
            if (path.is_absolute() or ".." in path.parts or chr(92) in item.filename or ":" in item.filename
                    or key in names or stat.S_ISLNK(item.external_attr >> 16)):
                raise ValueError("The snapshot contains an unsafe or conflicting archive path.")
            names.add(key)
        if "data.db" not in names:
            raise ValueError("The PocketBase data database is missing from the snapshot.")
        archive.extractall(output)


def reconcile(data_dir):
    report = {}
    with closing(sqlite3.connect((data_dir / "data.db").as_uri() + "?mode=ro", uri=True)) as db:
        if db.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
            raise ValueError("SQLite integrity check failed.")
        for table, columns in TABLES.items():
            digest = hashlib.sha256()
            count = 0
            for row in db.execute(f"SELECT {columns} FROM {table} ORDER BY id"):
                digest.update(json.dumps(row, separators=(",", ":"), ensure_ascii=False).encode() + b"\n")
                count += 1
            report[table] = {"rows": count, "sha256": digest.hexdigest()}
        orphans = db.execute("""
            SELECT COUNT(*) FROM attendance_records AS a
            LEFT JOIN sessions AS s ON s.id = a.session_id
            LEFT JOIN students AS u ON u.id = a.student_id
            WHERE s.id IS NULL OR u.id IS NULL
        """).fetchone()[0]
        if orphans:
            raise ValueError(f"Attendance reconciliation found {orphans} orphaned records.")
        mismatches = db.execute("""
            WITH totals AS (
                SELECT session_id, COUNT(*) AS total, SUM(status IN ('Present', 'Late')) AS attended,
                       SUM(status = 'Late') AS late, SUM(status = 'Absent') AS absent,
                       SUM(status = 'Excused') AS excused
                FROM attendance_records GROUP BY session_id
            )
            SELECT COUNT(*) FROM sessions AS s LEFT JOIN totals AS t ON t.session_id = s.id
            WHERE s.status = 'Closed' AND s.occurrence_key != ''
            AND (s.total_students != COALESCE(t.total, 0) OR s.present_count != COALESCE(t.attended, 0)
                 OR s.late_count != COALESCE(t.late, 0) OR s.absent_count != COALESCE(t.absent, 0)
                 OR s.excused_count != COALESCE(t.excused, 0))
        """).fetchone()[0]
        if mismatches:
            raise ValueError(f"Attendance reconciliation found {mismatches} closed sessions with inconsistent totals.")
    return report


def command(args, timeout=300):
    result = subprocess.run(args, capture_output=True, timeout=timeout, check=False)
    if result.returncode:
        raise ValueError(f"{args[0]} failed with exit status {result.returncode}.")


def store_file(repository, name, file, *, download=False, timeout=300):
    if Path(name).name != name or not re.fullmatch(r"[a-zA-Z0-9_.-]+", name):
        raise ValueError("Invalid backup object name.")
    if repository.startswith("s3://"):
        remote = repository.rstrip("/") + "/" + name
        source, target = (remote, str(file)) if download else (str(file), remote)
        try:
            command(["aws", "s3", "cp", source, target, "--only-show-errors"], timeout=timeout)
        except subprocess.TimeoutExpired:
            raise ValueError("The backup repository transfer timed out.") from None
        return
    local = Path(repository).resolve()
    local.mkdir(parents=True, exist_ok=True)
    if download:
        shutil.copyfile(local / name, file)
    else:
        with tempfile.NamedTemporaryFile(dir=local, delete=False) as temp:
            path = Path(temp.name)
        try:
            shutil.copyfile(file, path)
            path.replace(local / name)
        finally:
            path.unlink(missing_ok=True)


def save(args, scratch):
    origin = private_origin(args.pocketbase)
    environment = args.environment
    if environment != "local" and not args.repository.startswith("s3://"):
        raise ValueError("Staging and production backups require an off-machine S3 repository.")
    recipient = require_env("ATTENDANCE_BACKUP_RECIPIENT")
    snapshot_at = utc_now()
    key = f"{environment}_{snapshot_at:%Y%m%d_%H%M%S}_{uuid.uuid4().hex[:8]}.zip"
    zip_path = scratch / key
    token = export_snapshot(origin, key, zip_path)
    database = scratch / "snapshot"
    database.mkdir()
    unpack(zip_path, database)
    records = reconcile(database)
    encrypted = scratch / (key + ".age")
    command(["age", "-r", recipient, "-o", str(encrypted), str(zip_path)])
    store_file(args.repository, encrypted.name, encrypted)
    downloaded = scratch / "downloaded.age"
    store_file(args.repository, encrypted.name, downloaded, download=True)
    digest = sha256(encrypted)
    if sha256(downloaded) != digest:
        raise ValueError("The stored ciphertext checksum is incorrect.")
    receipt = {
        "environment": environment,
        "snapshot_at": snapshot_at.isoformat(),
        "verified_at": utc_now().isoformat(),
        "object": encrypted.name,
        "sha256": digest,
        "off_machine": args.repository.startswith("s3://"),
        "records": records,
    }
    receipt_path = scratch / "receipt.json"
    receipt_path.write_text(json.dumps(receipt, indent=2) + "\n", encoding="utf-8")
    store_file(args.repository, encrypted.name + ".json", receipt_path)
    store_file(args.repository, "backup-latest.json", receipt_path)
    pocketbase(origin, "/api/backups/" + quote(key), "DELETE", token=token)
    print(json.dumps({"status": "verified", "object": encrypted.name, "off_machine": receipt["off_machine"]}))


def restore(args, scratch):
    started = time.monotonic()
    receipt_path = scratch / "receipt.json"
    store_file(args.repository, args.receipt, receipt_path, download=True)
    receipt = json.loads(receipt_path.read_text(encoding="utf-8"))
    if receipt["environment"] != args.environment:
        raise ValueError("The backup receipt belongs to a different environment.")
    encrypted = scratch / "snapshot.age"
    store_file(args.repository, receipt["object"], encrypted, download=True)
    if sha256(encrypted) != receipt["sha256"]:
        raise ValueError("The stored ciphertext checksum is incorrect.")
    snapshot = scratch / "snapshot.zip"
    command(["age", "-d", "-i", require_env("ATTENDANCE_BACKUP_IDENTITY"), "-o", str(snapshot), str(encrypted)])
    checked = scratch / "verified"
    checked.mkdir()
    unpack(snapshot, checked)
    if reconcile(checked) != receipt["records"]:
        raise ValueError("Restored data differs from the backup receipt.")
    if args.extract_to:
        target = Path(args.extract_to).absolute()
        if target.exists():
            raise ValueError("Recovery can only extract to a new directory.")
        target.mkdir(mode=0o700)
        shutil.copytree(checked, target, dirs_exist_ok=True)
    result = {"status": "reconciled", "environment": args.environment, "object": receipt["object"],
              "verified_at": utc_now().isoformat(), "elapsed_seconds": round(time.monotonic() - started, 2)}
    result_path = scratch / "restore.json"
    result_path.write_text(json.dumps(result) + "\n", encoding="utf-8")
    store_file(args.repository, "restore-latest.json", result_path)
    print(json.dumps(result))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("save", "verify"))
    parser.add_argument("--environment", choices=("local", "staging", "production"), required=True)
    parser.add_argument("--repository", required=True)
    parser.add_argument("--pocketbase", default="http://127.0.0.1:8090")
    parser.add_argument("--receipt", default="backup-latest.json")
    parser.add_argument("--extract-to")
    args = parser.parse_args()
    try:
        with tempfile.TemporaryDirectory(prefix="attendance-backup-") as directory:
            (save if args.action == "save" else restore)(args, Path(directory))
    except (ValueError, KeyError, OSError, TimeoutError, subprocess.SubprocessError, sqlite3.Error, zipfile.BadZipFile) as error:
        print(f"Backup operation failed: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
