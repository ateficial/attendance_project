const domain = require("./attendance-domain.js");

function privateLogging() {
    return $os.getenv("ATTENDANCE_PRIVATE_LOGS") === "1";
}

function requestId(c) {
    const id = c.request.header.get("X-Request-ID");
    return /^[0-9a-f]{32}$/i.test(id) ? id : "";
}

function ready(app) {
    for (const collection of ["portal_accounts", "schedules", "sessions", "attendance_records", "attendance_devices"]) {
        app.countRecords(collection, $dbx.exp("0"));
    }
    return {
        status: "ready",
        release: $os.getenv("ATTENDANCE_RELEASE") || "local",
    };
}

function metrics(app, now) {
    const minutes = 60 * 1000;
    const localDay = domain.localMidnight(now);
    const term = domain.termAt(localDay);
    const weekday = domain.weekdays[new Date(localDay).getUTCDay()];
    const schedules = app.findRecordsByFilter("schedules",
        "semester = {:semester} && academic_year = {:academic_year} && day_of_week = {:weekday} && is_active = true",
        "", 0, 0, { ...term, weekday });
    const roomIds = new Set();
    for (const schedule of schedules) {
        if (!schedule.getString("version_id")) continue;
        const window = domain.occurrence(now, schedule.getString("start_time"), schedule.getString("end_time"), localDay);
        if (window?.inProgress) roomIds.add(schedule.getString("room_id"));
    }
    const devices = app.findRecordsByFilter("attendance_devices", "revoked = false", "", 0, 0);
    const activeRooms = new Set(devices.filter((row) =>
        domain.timestamp(row.getString("last_seen")) >= now - 3 * minutes).map((row) => row.getString("room_id")));
    let offline = 0;
    for (const roomId of roomIds) if (!activeRooms.has(roomId)) offline++;
    const cutoff = new Date(now - 2 * minutes).toISOString().replace("T", " ");
    const overdue = app.countRecords("sessions", $dbx.exp(
        "status = 'Active' AND occurrence_key != '' AND scheduled_end <= {:cutoff}", { cutoff }));
    const heartbeat = Number(app.store().get("attendance_closure_at") || app.store().get("attendance_boot_at") || now);
    return {
        ...ready(app),
        scheduled_rooms: roomIds.size,
        offline_scheduled_rooms: offline,
        enabled_terminals: devices.length,
        current_terminals: devices.filter((row) => domain.timestamp(row.getString("last_seen")) >= now - 3 * minutes).length,
        overdue_sessions: overdue,
        closure_job_age_seconds: Math.max(0, Math.floor((now - heartbeat) / 1000)),
        closure_job_errors: Number(app.store().get("attendance_closure_errors") || 0),
    };
}

module.exports = { privateLogging, requestId, ready, metrics };
