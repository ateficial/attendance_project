const routes = require("./attendance-routes.js");
const d = require("./attendance-domain.js");
const readOptions = {
    subjects: { sort: ["code"] },
    rooms: { sort: ["room_code"] },
    groups: { sort: ["group_name"], expand: ["subject_id"] },
    professors: { sort: ["name_en"], expand: ["assigned_subjects"] },
    teaching_assistants: { sort: ["name"] },
    students: { sort: [] },
    schedules: { sort: ["day_of_week", "start_time"] },
    sessions: { sort: ["start_time"], expand: [
        "schedule_id", "schedule_id.subject_id", "schedule_id.professor_id", "schedule_id.ta_id", "schedule_id.room_id",
    ] },
};
const roomFields = ["room_code", "building", "capacity", "room_type", "equipment"];
const professorFields = ["name_en", "name_ar", "email", "employee_id", "department", "phone", "office_location",
    "assigned_subjects", "status"];

function list(c) {
    const query = c.requestInfo().query || {};
    const name = c.request.pathValue("collection");
    if (!Object.prototype.hasOwnProperty.call(readOptions, name)) d.fail(404, "NOT_FOUND", "Resource not found");
    const options = readOptions[name];
    const sort = String(query.sort || "").split(",").filter(Boolean);
    const expands = String(query.expand || "").split(",").filter(Boolean);
    if (sort.some((field) => !options.sort.includes(field.replace(/^[+-]/, ""))) ||
        expands.some((field) => !options.expand?.includes(field))) {
        d.fail(400, "INVALID_QUERY", "Unsupported sort or expansion");
    }
    const status = String(query.status || "");
    if (status && (name !== "sessions" || !["Active", "Closed"].includes(status))) {
        d.fail(400, "INVALID_QUERY", "Unsupported session status");
    }
    const page = Math.max(1, Math.min(100000, parseInt(query.page, 10) || 1));
    const perPage = Math.max(1, Math.min(500, parseInt(query.perPage, 10) || 100));
    const app = $app;
    const records = app.findRecordsByFilter(name, status ? "status = {:status}" : "", sort.join(",") || "id",
        perPage, (page - 1) * perPage, { status });
    if (expands.length) app.expandRecords(records, expands, null);
    const totalItems = status ? app.countRecords(name, $dbx.exp("status = {:status}", { status })) : app.countRecords(name);
    return { page, perPage, totalItems, totalPages: Math.ceil(totalItems / perPage),
        items: records.map((record) => record.publicExport()) };
}

function assign(record, input, allowed) {
    for (const field of Object.keys(input)) {
        if (!allowed.includes(field)) d.fail(400, "INVALID_FIELD", "Unsupported field: " + field);
        record.set(field, input[field]);
    }
}

function roomCreate(c) {
    const room = new Record($app.findCollectionByNameOrId("rooms"));
    assign(room, c.requestInfo().body || {}, roomFields);
    $app.save(room);
    return room.publicExport();
}

function byId(app, collection, id) {
    if (!d.validId(id)) d.fail(404, "NOT_FOUND", "Resource not found");
    const row = app.findRecordsByFilter(collection, "id = {:id}", "", 1, 0, { id })[0];
    if (!row) d.fail(404, "NOT_FOUND", "Resource not found");
    return row;
}

function roomDelete(c) {
    const id = c.request.pathValue("id");
    d.transaction($app, (tx) => {
        const room = byId(tx, "rooms", id);
        const assigned = ["schedules", "attendance_devices", "sessions"].some((collection) =>
            tx.countRecords(collection, $dbx.exp("room_id = {:id}", { id })) > 0);
        if (assigned) d.fail(409, "ROOM_IN_USE", "This room is linked to a timetable, terminal, or session");
        tx.delete(room);
    });
}

function professorUpdate(c) {
    const professor = byId($app, "professors", c.request.pathValue("id"));
    assign(professor, c.requestInfo().body || {}, professorFields);
    $app.save(professor);
    return professor.publicExport();
}

function run(c, handler, status = 200) {
    return routes.run(c, () => {
        routes.requireRole(c, ["admin"]);
        const payload = handler(c);
        return status === 204 ? c.noContent(204) : routes.data(c, payload, status);
    });
}

module.exports = { run, list, roomCreate, roomDelete, professorUpdate };
