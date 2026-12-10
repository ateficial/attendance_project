routerAdd("POST", "/api/custom/auth/browser/login", (c) => {
    const browser = require(__hooks + "/browser-session.js");
    const auth = require(__hooks + "/portal-access.js");
    if (!browser.sameOrigin(c)) return c.json(403, { code: "INVALID_ORIGIN", message: "Use the portal sign-in page" });
    const input = auth.requestData(c);
    const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
    const password = typeof input.password === "string" ? input.password : "";
    const denied = () => c.json(401, { code: "INVALID_CREDENTIALS", message: "Invalid email or password" });
    if (!email || email.length > 254 || !password || password.length > 256) return denied();
    let account;
    try { account = $app.findAuthRecordByEmail("portal_accounts", email); } catch (_) { return denied(); }
    if (account.getString("role") !== input.role || !account.validatePassword(password)) return denied();
    const principal = auth.profileFor($app, account);
    if (!principal) return denied();

    const existing = browser.token(c);
    if (existing) auth.logout($app, existing, "access");
    const remember = input.remember === true;
    const lifetime = remember ? browser.rememberSeconds : browser.sessionSeconds;
    const value = auth.issueSession($app, principal, lifetime).access_token;
    browser.setCookie(c, value, remember ? lifetime : null);
    return c.json(200, { user: auth.publicProfile(principal.record, principal.role, account.email()), csrf: browser.csrf(value) });
});

routerAdd("GET", "/api/custom/auth/browser/me", (c) => {
    const browser = require(__hooks + "/browser-session.js");
    const auth = require(__hooks + "/portal-access.js");
    c.response.header().set("Cache-Control", "no-store");
    const principal = auth.claims(c, Object.keys(auth.roles), true);
    if (!principal) return c.json(401, { code: "UNAUTHORIZED", message: "Sign in again" });
    return c.json(200, { user: auth.publicProfile(principal.record, principal.role, principal.email), csrf: browser.csrf(browser.token(c)) });
});

routerAdd("POST", "/api/custom/auth/browser/logout", (c) => {
    const browser = require(__hooks + "/browser-session.js");
    const auth = require(__hooks + "/portal-access.js");
    const value = browser.token(c);
    if (!browser.sameOrigin(c) || (value && !browser.canMutate(c, value))) {
        return c.json(403, { code: "CSRF_REQUIRED", message: "Sign out from the portal" });
    }
    if (value) auth.logout($app, value, "access");
    browser.setCookie(c, "", 0);
    return c.noContent(204);
});

cronAdd("prune_portal_sessions", "35 * * * *", () => {
    const cutoff = new Date().toISOString().replace("T", " ");
    $app.db().newQuery("DELETE FROM portal_sessions WHERE refresh_expires <= {:cutoff}").bind({ cutoff }).execute();
});
