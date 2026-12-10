routerAdd("POST", "/api/custom/admin/face-enrollment/lookup", (c) => {
    const routes = require(__hooks + "/attendance-routes.js");
    return routes.run(c, () => {
        const auth = require(__hooks + "/portal-access.js");
        const domain = require(__hooks + "/attendance-domain.js");
        if (!auth.claims(c, ["admin"], true)) domain.fail(401, "UNAUTHORIZED", "Sign in with an administrator account");
        const enrollment = require(__hooks + "/face-enrollment.js");
        return routes.data(c, enrollment.lookup($app, c.requestInfo().body || {}));
    });
});

routerAdd("POST", "/api/custom/admin/face-enrollment", (c) => {
    const routes = require(__hooks + "/attendance-routes.js");
    return routes.run(c, () => {
        const auth = require(__hooks + "/portal-access.js");
        const domain = require(__hooks + "/attendance-domain.js");
        const admin = auth.claims(c, ["admin"], true);
        if (!admin) domain.fail(401, "UNAUTHORIZED", "Sign in with an administrator account");
        const enrollment = require(__hooks + "/face-enrollment.js");
        return routes.data(c, enrollment.issue($app, admin, c.requestInfo().body || {}, Date.now()), 201);
    });
});

routerAdd("POST", "/api/device/v1/face-enrollment", (c) => {
    const routes = require(__hooks + "/attendance-routes.js");
    return routes.run(c, () => {
        const enrollment = require(__hooks + "/face-enrollment.js");
        c.response.header().set("Cache-Control", "no-store");
        return routes.data(c, enrollment.exchange($app, c.requestInfo().body || {}, c.request.header.get("Idempotency-Key"), Date.now()));
    });
});
