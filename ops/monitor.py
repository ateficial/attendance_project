"""Evaluate attendance service alerts from private metrics and redacted access logs."""

import argparse
import json
import sys
import tempfile
from collections import Counter
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlparse

from backup import pocketbase, private_origin, require_env, store_file


def as_time(value):
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def access_totals(paths, since):
    totals = Counter()
    last = None
    for path in paths:
        with open(path, encoding="utf-8-sig") as stream:
            for line in stream:
                payload = line[line.find("{"):] if "{" in line else ""
                try:
                    entry = json.loads(payload)
                    if "message" in entry and isinstance(entry["message"], str):
                        entry = json.loads(entry["message"])
                    received, status = as_time(entry["time"]), int(entry["status"])
                    if received < since:
                        continue
                    route = entry["route"]
                except (ValueError, KeyError, TypeError, AttributeError):
                    continue
                last = max(last, received) if last else received
                if route != "page" and status >= 500:
                    totals["server_errors"] += 1
                if (route == "auth" and status in {401, 403, 429}) or (route == "device" and status in {401, 429}):
                    totals["auth_failures"] += 1
    return totals, last


def inspect_receipts(repository, environment, now, alerts):
    def read(name):
        file = Path(directory) / name
        store_file(repository, name, file, download=True, timeout=10)
        data = json.loads(file.read_text(encoding="utf-8"))
        if data["environment"] != environment:
            raise ValueError("Receipt environment mismatch.")
        return data

    with tempfile.TemporaryDirectory(prefix="attendance-monitor-") as directory:
        try:
            latest = read("backup-latest.json")
            age = (now - as_time(latest["snapshot_at"])).total_seconds()
            if not 0 <= age <= 900:
                alerts.append("backup_outside_15_minute_recovery_point")
            if environment != "local" and not latest["off_machine"]:
                alerts.append("backup_not_off_machine")
        except (ValueError, KeyError, OSError, TypeError):
            alerts.append("backup_receipt_unavailable")
        try:
            last_restore = read("restore-latest.json")
            if last_restore["status"] != "reconciled":
                alerts.append("restore_reconciliation_failed")
            age = (now - as_time(last_restore["verified_at"])).total_seconds()
            if not 0 <= age <= 7 * 86400:
                alerts.append("restore_verification_overdue")
            if not 0 <= last_restore["elapsed_seconds"] <= 3600:
                alerts.append("restore_command_outside_one_hour_target")
        except (ValueError, KeyError, OSError, TypeError):
            alerts.append("restore_receipt_unavailable")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--environment", required=True, choices=("local", "staging", "production"))
    parser.add_argument("--portal", required=True)
    parser.add_argument("--pocketbase", default="http://127.0.0.1:8090")
    parser.add_argument("--release", help="Optionally require this exact release on readiness.")
    parser.add_argument("--access-log", action="append", default=[])
    parser.add_argument("--backup-repository")
    parser.add_argument("--server-error-threshold", type=int, default=5)
    parser.add_argument("--auth-failure-threshold", type=int, default=20)
    args = parser.parse_args()
    portal = args.portal.rstrip("/")
    if args.environment == "local":
        private_origin(portal)
    elif urlparse(portal).scheme != "https":
        parser.error("Staging and production probes require an HTTPS portal origin.")

    alerts, counts = [], {}
    now = datetime.now(timezone.utc)
    try:
        ready = pocketbase(portal, "/api/ready", timeout=8)
        if ready["status"] != "ready" or (args.release and ready["release"] != args.release):
            alerts.append("portal_release_not_ready")
        if args.release and pocketbase(portal, "/release.json", timeout=8)["release"] != args.release:
            alerts.append("gateway_release_mismatch")
    except (ValueError, KeyError, OSError):
        alerts.append("portal_readiness_failed")
    try:
        stats = pocketbase(private_origin(args.pocketbase), "/api/ops/metrics",
                           token=require_env("ATTENDANCE_METRICS_TOKEN"), timeout=8)
        for key in ("offline_scheduled_rooms", "overdue_sessions", "closure_job_errors", "closure_job_age_seconds"):
            counts[key] = int(stats[key])
        if counts["offline_scheduled_rooms"]:
            alerts.append("scheduled_room_offline")
        if counts["overdue_sessions"]:
            alerts.append("session_closure_overdue")
        if counts["closure_job_age_seconds"] > 180 or counts["closure_job_errors"]:
            alerts.append("closure_job_unhealthy")
    except (ValueError, KeyError, OSError, TypeError):
        alerts.append("private_metrics_unavailable")
    if args.access_log:
        try:
            totals, last = access_totals(args.access_log, now - timedelta(minutes=10))
            counts.update({"server_errors": totals["server_errors"], "auth_failures": totals["auth_failures"]})
            if not last:
                alerts.append("access_log_missing_recent_events")
            if totals["server_errors"] >= args.server_error_threshold:
                alerts.append("server_error_spike")
            if totals["auth_failures"] >= args.auth_failure_threshold:
                alerts.append("auth_failure_spike")
        except OSError:
            alerts.append("access_log_unavailable")
    elif args.environment != "local":
        alerts.append("access_log_unconfigured")
    if args.backup_repository:
        inspect_receipts(args.backup_repository, args.environment, now, alerts)
    elif args.environment != "local":
        alerts.append("backup_monitor_unconfigured")
    print(json.dumps({"environment": args.environment, "time": now.isoformat(), "counts": counts, "alerts": alerts}))
    return 1 if alerts else 0


if __name__ == "__main__":
    sys.exit(main())
