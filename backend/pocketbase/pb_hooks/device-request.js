const routes = require("./attendance-routes.js");
const service = require("./attendance-service.js");

function write(c, action) {
    return routes.run(c, () => {
        const result = service.deviceWrite(
            $app, routes.deviceToken(c), action, c.request.header.get("Idempotency-Key"),
            c.requestInfo().body || {}, Date.now()
        );
        return c.json(result.status, result.body);
    });
}

module.exports = { write };
