#!/bin/sh
set -eu

if [ "${ATTENDANCE_REQUIRE_VOLUME:-0}" = 1 ] &&
   ! awk '$2 == "/pb_data" { found = 1 } END { exit !found }' /proc/mounts; then
    echo "PocketBase requires a persistent volume mounted at /pb_data." >&2
    exit 1
fi

if [ "${ATTENDANCE_REQUIRE_ENCRYPTION:-0}" = 1 ]; then
    key_bytes=$(printf '%s' "${PB_ENCRYPTION_KEY:-}" | wc -c)
    if [ "$key_bytes" -ne 32 ]; then
        echo "PocketBase requires a 32-byte settings encryption key." >&2
        exit 1
    fi
fi

if [ -n "${PB_ENCRYPTION_KEY:-}" ]; then
    set -- "$@" --encryptionEnv=PB_ENCRYPTION_KEY
fi
exec /app/pocketbase "$@"
