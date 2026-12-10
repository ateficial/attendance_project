const cookieName = "__Host-attendance";
const sessionSeconds = 12 * 60 * 60;
const rememberSeconds = 7 * 24 * 60 * 60;

function token(c) {
    const cookies = c.request.header.get("Cookie").split(/;\s*/);
    const found = cookies.find((cookie) => cookie.startsWith(cookieName + "="));
    const value = found ? found.slice(cookieName.length + 1) : "";
    return /^at_[A-Za-z0-9]{64}$/.test(value) ? value : "";
}

function csrf(value) {
    return $security.sha256("attendance-csrf:" + value);
}

function sameOrigin(c) {
    const origin = c.request.header.get("Origin");
    const configured = $os.getenv("ATTENDANCE_PUBLIC_ORIGIN").replace(/\/$/, "");
    if (configured) return origin === configured && configured.startsWith("https://");
    const match = /^https?:\/\/((?:localhost|127\.0\.0\.1)(?::\d+)?)$/.exec(origin);
    return Boolean(match && match[1] === c.request.host);
}

function canMutate(c, value) {
    return sameOrigin(c) && $security.equal(c.request.header.get("X-Attendance-CSRF"), csrf(value));
}

function setCookie(c, value, maxAge = null) {
    const age = maxAge === null ? "" : "; Max-Age=" + maxAge;
    c.response.header().add("Set-Cookie", cookieName + "=" + value + "; Path=/; Secure; HttpOnly; SameSite=Strict" + age);
    c.response.header().set("Cache-Control", "no-store");
}

module.exports = { token, csrf, sameOrigin, canMutate, setCookie, sessionSeconds, rememberSeconds };
