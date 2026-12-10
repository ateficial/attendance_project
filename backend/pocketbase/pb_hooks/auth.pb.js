/// <reference path="../pb_data/types.d.ts" />

routerAdd("POST", "/api/custom/auth/login", (c) => {
    const auth = require(__hooks + "/portal-access.js");
    const input = auth.requestData(c);
    const role = input.role;
    const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
    const password = typeof input.password === "string" ? input.password : "";
    if (typeof role !== "string" || !Object.prototype.hasOwnProperty.call(auth.roles, role) || role === "admin") {
        return c.json(400, { status: "error", code: "INVALID_ROLE", message: "Unknown portal role" });
    }
    if (!email || email.length > 254 || !password || password.length > 256) {
        return c.json(400, { status: "error", code: "MISSING_CREDENTIALS", message: "Valid email and password are required" });
    }

    let account;
    try {
        account = $app.findAuthRecordByEmail("portal_accounts", email);
    } catch (error) {
        return c.json(401, { status: "error", code: "INVALID_CREDENTIALS", message: "Invalid email or password" });
    }
    if (account.getString("role") !== role || !account.validatePassword(password)) {
        return c.json(401, { status: "error", code: "INVALID_CREDENTIALS", message: "Invalid email or password" });
    }

    const principal = auth.profileFor($app, account);
    if (!principal) {
        return c.json(403, { status: "error", code: "ACCOUNT_INACTIVE", message: "Portal account is not active" });
    }
    const tokens = auth.issueSession($app, principal);
    const user = auth.publicProfile(principal.record, principal.role, account.email());
    return c.json(200, { status: "ok", user, ...tokens, data: { user, ...tokens } });
});

routerAdd("POST", "/api/custom/auth/refresh", (c) => {
    const auth = require(__hooks + "/portal-access.js");
    const token = auth.requestData(c).refresh_token;
    const tokens = typeof token === "string" ? auth.refresh($app, token) : null;
    if (!tokens) {
        return c.json(401, { status: "error", code: "INVALID_REFRESH_TOKEN", message: "Sign in again" });
    }
    return c.json(200, { status: "ok", ...tokens, data: tokens });
});

routerAdd("GET", "/api/custom/auth/me", (c) => {
    const auth = require(__hooks + "/portal-access.js");
    const principal = auth.claims(c, ["professor", "student", "ta"]);
    if (!principal) {
        return c.json(401, { status: "error", code: "UNAUTHORIZED", message: "Sign in again" });
    }
    const user = auth.publicProfile(principal.record, principal.role, principal.email);
    return c.json(200, { status: "ok", data: { user } });
});

routerAdd("POST", "/api/custom/auth/logout", (c) => {
    const auth = require(__hooks + "/portal-access.js");
    const input = auth.requestData(c);
    if (typeof input.logout_token === "string") auth.logout($app, input.logout_token, "logout");
    else if (typeof input.refresh_token === "string") auth.logout($app, input.refresh_token, "refresh");
    return c.noContent(204);
});

onRecordAfterUpdateSuccess((e) => {
    const auth = require(__hooks + "/portal-access.js");
    if (e.record.getBool("disabled")) auth.revokeAccount(e.app, e.record.id);
    e.next();
}, "portal_accounts");

onRecordAfterUpdateSuccess((e) => {
    const auth = require(__hooks + "/portal-access.js");
    auth.revokeInactiveProfile(e.app, e.record);
    e.next();
}, "professors", "students", "teaching_assistants");

