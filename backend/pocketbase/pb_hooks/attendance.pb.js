/// <reference path="../pb_data/types.d.ts" />

routerAdd("POST", "/api/custom/record-attendance", (c) => {
    const routes = require(__hooks + "/attendance-routes.js");
    return routes.run(c, () => {
        const principal = routes.requireRole(c, ["professor", "ta", "admin"]);
        const service = require(__hooks + "/attendance-service.js");
        return routes.data(c, service.correct($app, principal, c.requestInfo().body || {}, false, Date.now()));
    });
});

routerAdd("POST", "/api/custom/attendance/bulk-mark", (c) => {
    const routes = require(__hooks + "/attendance-routes.js");
    return routes.run(c, () => {
        const principal = routes.requireRole(c, ["professor", "ta", "admin"]);
        const service = require(__hooks + "/attendance-service.js");
        return routes.data(c, service.correct($app, principal, c.requestInfo().body || {}, true, Date.now()));
    });
});
