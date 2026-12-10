/// <reference path="../pb_data/types.d.ts" />

routerAdd("POST", "/api/custom/start-session", (c) => {
    return c.json(410, { status: "error", code: "DEVICE_ROUTE_RETIRED", message: "Use the provisioned device API" });
});

routerAdd("POST", "/api/custom/end-session", (c) => {
    return c.json(410, { status: "error", code: "DEVICE_ROUTE_RETIRED", message: "Use the provisioned device API" });
});

routerAdd("POST", "/api/custom/session/passcode-start", (c) => {
    return c.json(410, { status: "error", code: "DEVICE_ROUTE_RETIRED", message: "Use the provisioned device API" });
});

routerAdd("POST", "/api/custom/session/change-passcode", (c) => {
    const routes = require(__hooks + "/attendance-routes.js");
    return routes.run(c, () => {
        const principal = routes.requireRole(c, ["professor", "ta"]);
        const service = require(__hooks + "/attendance-service.js");
        const result = service.changePin($app, principal, c.requestInfo().body || {}, Date.now());
        return c.json(result.status, result.body);
    });
});

routerAdd("GET", "/api/custom/session-stats", (c) => {
    const routes = require(__hooks + "/attendance-routes.js");
    return routes.run(c, () => {
        const d = require(__hooks + "/attendance-domain.js");
        const auth = require(__hooks + "/portal-access.js");
        const principal = routes.requireRole(c, ["professor", "ta", "admin"]);
        const id = c.requestInfo().query?.session_id;
        if (!d.validId(id)) d.fail(400, "INVALID_REQUEST", "Session ID is required");
        const session = $app.findRecordsByFilter("sessions", "id = {:id}", "", 1, 0, { id })[0];
        if (!session) d.fail(404, "SESSION_NOT_FOUND", "Session not found");
        const schedule = $app.findRecordById("schedules", session.getString("schedule_id"));
        if (!auth.canReadSession(principal, session, schedule)) d.fail(403, "FORBIDDEN", "Session is outside your assignment");
        const counts = d.count(auth.attendanceRows($app, principal, id));
        return routes.data(c, { session_id: id, total_students: session.getInt("total_students"), ...counts });
    });
});
