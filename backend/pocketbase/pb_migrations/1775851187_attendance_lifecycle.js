/// <reference path="../pb_data/types.d.ts" />

migrate((app) => {
    const schema = require("./pb_hooks/base-schema.js");
    const domain = require("./pb_hooks/attendance-domain.js");
    const get = (name) => app.findCollectionByNameOrId(name);
    const text = (name, max, hidden = false) => ({ name, type: "text", max, hidden });
    const rel = (name, collection, required = false) => ({
        name, type: "relation", collectionId: get(collection).id, maxSelect: 1, required,
    });
    const date = (name) => ({ name, type: "date" });
    const num = (name) => ({ name, type: "number", onlyInt: true, min: 0 });
    const json = (name) => ({ name, type: "json", maxSize: 2000000 });
    const prepare = (name, fields, indexes = []) => {
        const collection = schema.collectionOrCreate(app, name, "base");
        schema.closeNativeRules(collection);
        schema.addFields(collection, fields);
        schema.addIndexes(collection, indexes);
        app.save(collection);
        return collection;
    };
    const update = (sql, params = {}) => app.db().newQuery(sql).bind(params).execute();

    const versions = get("schedule_versions");
    schema.addFields(versions, [
        text("semester", 12), text("academic_year", 9), text("base_version_id", 32), date("saved_at"), num("revision_number"),
    ]);
    schema.addIndexes(versions, [
        "CREATE UNIQUE INDEX idx_active_timetable_scope ON schedule_versions (level, semester, academic_year) WHERE is_active = true AND semester != '' AND academic_year != ''",
        "CREATE UNIQUE INDEX idx_timetable_revision_number ON schedule_versions (level, semester, academic_year, revision_number) WHERE revision_number > 0",
    ]);
    app.save(versions);

    const schedules = get("schedules");
    schema.addFields(schedules, [rel("version_id", "schedule_versions")]);
    schedules.fields.getByName("professor_id").required = false;
    schedules.fields.getByName("group_id").required = false;
    schedules.fields.getByName("lecture_slot").required = false;
    schedules.fields.getByName("session_type").required = false;
    schedules.fields.getByName("level").required = false;
    schedules.fields.getByName("day_of_week").values = domain.weekdays;
    schedules.fields.getByName("semester").values = ["first", "second"];
    schedules.fields.getByName("semester").required = false;
    const duration = schedules.fields.getByName("duration_minutes");
    duration.min = 0;
    duration.max = 1440;
    app.save(schedules);
    update("UPDATE schedules SET day_of_week = LOWER(day_of_week) WHERE day_of_week != LOWER(day_of_week)");
    update("UPDATE schedules SET semester = CASE LOWER(semester) WHEN 'fall' THEN 'first' WHEN 'spring' THEN 'second' ELSE LOWER(semester) END");
    // Carry legacy rows forward as an editable baseline for the first reviewed publication.
    update("UPDATE schedules SET is_active = false WHERE version_id = ''");
    schema.addIndexes(schedules, ["CREATE INDEX idx_schedule_room_term ON schedules (room_id, academic_year, semester, day_of_week)"]);
    app.save(schedules);

    const sessions = get("sessions");
    sessions.fields.getByName("professor_id").required = false;
    schema.addFields(sessions, [
        rel("room_id", "rooms"), rel("ta_id", "teaching_assistants"), rel("opened_by", "portal_accounts"),
        text("occurrence_key", 100), date("scheduled_start"), date("scheduled_end"),
        json("roster_snapshot"), num("late_count"), num("excused_count"), text("closed_by", 32),
    ]);
    schema.addIndexes(sessions, [
        "CREATE UNIQUE INDEX idx_session_occurrence_key ON sessions (occurrence_key) WHERE occurrence_key != ''",
        "CREATE UNIQUE INDEX idx_session_active_room ON sessions (room_id) WHERE status = 'Active' AND occurrence_key != ''",
        "CREATE INDEX idx_session_due ON sessions (status, scheduled_end)",
    ]);
    app.save(sessions);
    update(`UPDATE sessions SET
        present_count = (SELECT COUNT(*) FROM attendance_records WHERE session_id = sessions.id AND status IN ('Present', 'Late')),
        late_count = (SELECT COUNT(*) FROM attendance_records WHERE session_id = sessions.id AND status = 'Late'),
        absent_count = (SELECT COUNT(*) FROM attendance_records WHERE session_id = sessions.id AND status = 'Absent'),
        excused_count = (SELECT COUNT(*) FROM attendance_records WHERE session_id = sessions.id AND status = 'Excused')
        WHERE status = 'Closed'`);

    const students = get("students");
    // The old UID remains as historical profile data. Device lookup only uses the canonical card.
    students.fields.getByName("rfid_uid").required = false;
    students.fields.getByName("rfid_uid").min = 0;
    students.indexes = Array.from(students.indexes).filter((index) => !/\bidx_students_rfid(?:_card_id)?\b/.test(index));
    app.save(students);
    const cards = new Set();
    const backfill = [];
    for (const record of app.findRecordsByFilter("students", "id != ''", "", 0, 0)) {
        const configured = record.getString("rfid_card_id");
        const normal = domain.uid(configured || record.getString("rfid_uid"));
        const existingStatus = record.getString("rfid_status");
        // Leave unrecognized legacy cards inactive for operator review.
        if (!normal) {
            backfill.push({ id: record.id, card: "", status: "inactive" });
            continue;
        }
        if (cards.has(normal)) throw new Error("Resolve duplicate canonical student RFID cards before upgrading");
        cards.add(normal);
        backfill.push({ id: record.id, card: normal, status: existingStatus || "active" });
    }
    for (const card of backfill) {
        update("UPDATE students SET rfid_card_id = {:card}, rfid_status = {:status} WHERE id = {:id}", card);
    }
    schema.addIndexes(students, [
        "CREATE UNIQUE INDEX idx_canonical_student_rfid ON students (rfid_card_id) WHERE rfid_card_id != ''",
    ]);
    app.save(students);

    const accounts = get("portal_accounts");
    schema.addFields(accounts, [
        { name: "terminal_pin", type: "password", min: 4, max: 8, pattern: "^[0-9]{4,8}$", hidden: true },
    ]);
    app.save(accounts);

    prepare("attendance_devices", [
        text("label", 100), rel("room_id", "rooms", true), text("token_hash", 64, true),
        { name: "revoked", type: "bool" }, date("last_seen"),
    ], ["CREATE UNIQUE INDEX idx_attendance_device_token ON attendance_devices (token_hash)"]);
    prepare("attendance_operations", [
        rel("device_id", "attendance_devices", true), text("operation_key", 32), text("input_hash", 128, true),
        num("http_status"), json("response"), date("expires_at"),
    ], [
        "CREATE UNIQUE INDEX idx_device_operation ON attendance_operations (device_id, operation_key)",
        "CREATE INDEX idx_operation_expiry ON attendance_operations (expires_at)",
    ]);
    prepare("attendance_pin_limits", [text("scope", 64), num("attempts"), date("reset_at")], [
        "CREATE UNIQUE INDEX idx_attendance_pin_scope ON attendance_pin_limits (scope)",
    ]);
    prepare("attendance_corrections", [
        rel("session_id", "sessions", true), rel("student_id", "students", true),
        text("actor_id", 32), text("actor_role", 16), text("previous_status", 16), text("new_status", 16),
        text("reason", 400), date("changed_at"),
    ]);
});
