onBootstrap((event) => {
    event.next();
    event.app.store().set("attendance_boot_at", Date.now());
    const ops = require(__hooks + "/operations.js");
    const settings = event.app.settings();
    if (ops.privateLogging() && settings.logs.maxDays !== 0) {
        settings.logs.maxDays = 0;
        event.app.save(settings);
    }
});

routerAdd("GET", "/api/ready", (c) => {
    const ops = require(__hooks + "/operations.js");
    c.response.header().set("Cache-Control", "no-store");
    try {
        return c.json(200, ops.ready($app));
    } catch (_) {
        return c.json(503, { status: "unavailable" });
    }
});

routerAdd("GET", "/api/ops/metrics", (c) => {
    const key = $os.getenv("ATTENDANCE_METRICS_TOKEN");
    const offered = c.request.header.get("Authorization");
    if (key.length < 32 || !$security.equal(offered, "Bearer " + key)) {
        return c.json(401, { status: "unauthorized" });
    }
    const ops = require(__hooks + "/operations.js");
    c.response.header().set("Cache-Control", "no-store");
    try {
        return c.json(200, ops.metrics($app, Date.now()));
    } catch (_) {
        return c.json(503, { status: "unavailable" });
    }
});

routerAdd("POST", "/api/ops/backup-token", (c) => {
    if (!c.auth || !c.auth.isSuperuser()) return c.json(403, { status: "forbidden" });
    c.response.header().set("Cache-Control", "no-store");
    return c.json(200, { token: c.auth.newFileToken() });
});
