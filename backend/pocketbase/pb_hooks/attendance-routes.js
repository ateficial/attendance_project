const domain = require("./attendance-domain.js");
const auth = require("./portal-access.js");

function run(c, operation) {
    try {
        return operation();
    } catch (error) {
        if (error instanceof domain.AttendanceError) {
            return c.json(error.status, { status: "error", code: error.code, message: error.message });
        }
        const ops = require("./operations.js");
        if (ops.privateLogging()) {
            console.log(JSON.stringify({ event: "attendance_unavailable", request_id: ops.requestId(c) }));
        } else {
            $app.logger().error("Attendance route failed", "error", String(error));
        }
        return c.json(500, { status: "error", code: "ATTENDANCE_UNAVAILABLE", message: "Attendance service is unavailable" });
    }
}

function requireRole(c, roles) {
    const principal = auth.claims(c, roles);
    if (!principal) domain.fail(401, "UNAUTHORIZED", "An authorized portal account is required");
    return principal;
}

function data(c, value, status = 200) {
    return c.json(status, { status: "ok", data: value });
}

function deviceToken(c) {
    const header = c.request.header.get("Authorization");
    const match = /^Bearer ([^\s]+)$/i.exec(header || "");
    return match ? match[1] : "";
}

module.exports = { run, requireRole, data, deviceToken };
