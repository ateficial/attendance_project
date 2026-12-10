# Deploy, monitor and hand over

## Environment ownership

Keep development, staging and production on different databases. Give staging its own Fly gateway app, private PocketBase app, volume, HTTPS origin, SMTP configuration, backup prefix, encryption key, metrics token, and terminal credentials. Use synthetic data in staging unless the data steward approves a restricted production rehearsal. Keep the gateway public over HTTPS and administer PocketBase through Fly's private network or a loopback tunnel.

Run exactly one PocketBase writer on a persistent `/pb_data` volume. Keep the private backend and one gateway Machine running during attendance hours. The container fails startup when a required mounted volume or 32-byte PocketBase settings key is absent. Preserve the settings key independently of the volume and the backup encryption identity. The readiness endpoint checks the attendance tables and identifies the deployed backend revision.

Set `PB_ENCRYPTION_KEY` and `ATTENDANCE_METRICS_TOKEN` through the environment's Fly secrets. Use a dedicated random metrics token at least 32 characters long. In PocketBase, set Application URL to the public portal origin, configure the approved SMTP relay, and verify a staging account's password reset. Grant infrastructure access to the deployment operators. Operational staff use their separate application-admin accounts.

## Release and staging

1. Start with a green **Attendance release checks** run. The workflow audits the npm lockfile, scans the current tree for secrets, scans the release images, builds the frontend and the ESP32 sketch with pinned board support and libraries, and exercises attendance, browser flows, and encrypted recovery on synthetic data.
2. Download both artifacts for the approved full Git SHA and verify their `SHA256SUMS`. Load the recorded image archives with Docker. The manifest records the local image IDs. Push those images to each environment's approved registry and record the registry digests. Use the registry digest for deployment and for rollback.
3. Generate separate Fly configuration from the repository root. Supply app names, region, and volume from the environment owner. The generator rejects the known production apps as staging targets.

   ```sh
   python ops/fly_config.py --environment staging --backend-app "$STAGING_BACKEND" \
     --gateway-app "$STAGING_GATEWAY" --region "$STAGING_REGION" --volume "$STAGING_VOLUME" \
     --release "$REVISION" --output ops/generated/staging
   fly config validate --config ops/generated/staging/backend.toml
   fly config validate --config ops/generated/staging/gateway.toml
   ```

4. Before a schema or runtime change, record the running image digests and volume ID, take and verify a fresh backup, and schedule the write freeze. Rehearse against staging data first. PocketBase runs migrations on the mounted volume at startup. Deploy the backend as a single Machine using `fly deploy --config … --image … --ha=false --strategy immediate`. Deploy the gateway with its matching image, then check `/api/ready` and `/release.json` for the expected revision.
5. Verify direct portal links, account recovery, each role's permissions, timetable publishing, and an attendance session from tap to export on staging. Confirm that the public gateway returns 404 for `/_/`, native collections, backups, and the private metrics endpoint. Reconcile the records after deploy and test the approved fallback before resuming writes.

## Backup and recovery

Use a trusted runner with Python 3.11 or newer, `age`, AWS CLI, and a private PocketBase tunnel. Give its storage identity object read/write access only to the environment's prefix. Keep the bucket private, versioned, and encrypted with the approved KMS key. The save operation asks PocketBase for a native snapshot, verifies SQLite and attendance relations, encrypts it with the environment's age recipient, uploads ciphertext, downloads it to check the checksum, and writes a receipt. After successful verification and receipt storage, it removes the transient PocketBase archive. A failed run may leave a transient archive in the private backup area. Review these before removal.

Set `PB_BACKUP_EMAIL`, `PB_BACKUP_PASSWORD`, and `ATTENDANCE_BACKUP_RECIPIENT` through the runner's approved secret or credential store. Keep the age identity on the authorized recovery runner. Run backups every ten minutes with one job at a time. Run restore reconciliation weekly and before a release. The following commands use the staging prefix and the PocketBase port exposed through the private tunnel.

```sh
python ops/backup.py save --environment staging --repository "$BACKUP_PREFIX"
python ops/backup.py verify --environment staging --repository "$BACKUP_PREFIX" \
  --extract-to ops/generated/staging-restore
```

The verifier decrypts the archive into a new private directory and checks the SQLite database, attendance links, and table checksums against the receipt. It can verify without extraction by omitting `--extract-to`. Run a sandboxed PocketBase process from the recovered data using the recorded release image, volume, and matching settings key. Reconcile session and attendance totals and exercise the required role flows. Measure recovery from the start of the incident through service recovery. The script's elapsed time covers archive verification and extraction. The staging drill must demonstrate a one-hour recovery time and at most fifteen minutes of lost data.

### Rollback

- Freeze writes and record the last accepted attendance time. Keep an export or approved paper roster for affected classes.
- For an app-only rollback with a compatible schema, redeploy the recorded previous backend and gateway image digests. Verify readiness and reconcile totals before resuming writes.
- For an incompatible schema, keep the changed volume as evidence. Recover the verified pre-change snapshot into a separate volume with the matching previous images and key. Reconcile from the private instance, then switch the gateway after validation. Preserve and reconcile attendance recorded after the snapshot using the approved manual correction workflow.
- Keep staff informed through the institution's incident channel. During an outage they use the approved roster and reconcile with a reason when service returns.

## Monitoring and support

Send the gateway's JSON access logs to the institute's restricted collector. The format includes time, request ID, route category, method, status and latency. Leave backend private logging enabled so native request-log retention is disabled. Keep debug logging, raw URLs and identifiers out of the routine collector. Use request IDs to correlate gateway events with application errors.

Run the monitor from a private operator runner every minute. Connect its nonzero exit and JSON alerts to the on-call channel. Supply a local copy of the rolling redacted gateway events or the Fly JSON log stream output and the environment's off-machine backup prefix.

```sh
python ops/monitor.py --environment staging --portal "$PORTAL_ORIGIN" \
  --release "$REVISION" --access-log "$REDACTED_GATEWAY_LOG" --backup-repository "$BACKUP_PREFIX"
```

The monitor checks public readiness, unexpected 5xx and auth failure spikes, rooms offline during published classes, overdue sessions, closure job progress, and backup and restore receipts. Investigate elevated latency from the gateway events and compare terminal response times during the room soak test. After alerts are connected, exercise each receiver with synthetic staging incidents.

## Approval and rollout record

Record the environment, Git SHA, backend and gateway digests, PocketBase and firmware versions, provisioned rooms, S3 backup object, elapsed recovery time, data loss measured in the drill, and rollback image and volume references. Record the deployment operator, support owner, data steward, pilot instructor and their approvals.

The data steward approves collected identifiers, export roles, retention and deletion, notification content, audit access, and incident handling before real student data is loaded. Record accepted deferrals. Start with one room, then review errors, duplicate rate, support load and data accuracy before advancing to a department. An unresolved critical or high security finding, failed restore or role flow, wrong-room or duplicate attendance, unreconciled totals, or failed hardware commissioning blocks rollout.

[Fly configuration reference](https://fly.io/docs/reference/configuration/) · [PocketBase backups](https://pocketbase.io/docs/api-backups/)
