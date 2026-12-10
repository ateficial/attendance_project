const assert = require("node:assert/strict");
const test = require("node:test");
const d = require("../pb_hooks/attendance-domain.js");

test("Cairo clocks match IANA timezone data on both sides of the DST transitions", () => {
    const formatter = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Africa/Cairo", year: "numeric", month: "2-digit", day: "2-digit",
        hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    });
    for (const value of [
        "2026-04-23T21:59:00Z", "2026-04-23T22:00:00Z",
        "2026-10-29T20:59:00Z", "2026-10-29T21:00:00Z",
        "2027-04-29T21:59:00Z", "2027-04-29T22:00:00Z",
        "2027-10-28T20:59:00Z", "2027-10-28T21:00:00Z",
    ]) {
        const parts = Object.fromEntries(formatter.formatToParts(new Date(value)).map((part) => [part.type, part.value]));
        const expected = parts.year + "-" + parts.month + "-" + parts.day + "T" + parts.hour + ":" + parts.minute;
        assert.equal(d.cairoDate(Date.parse(value)).toISOString().slice(0, 16), expected, value);
    }
});

test("term boundaries and midnight eligibility follow local time", () => {
    const beforeSeptember = Date.parse("2026-08-31T20:58:00Z");
    const afterSeptember = Date.parse("2026-08-31T21:00:00Z");
    assert.deepEqual(d.termAt(d.localMidnight(beforeSeptember)), { semester: "second", academic_year: "2025-2026" });
    assert.deepEqual(d.termAt(d.localMidnight(afterSeptember)), { semester: "first", academic_year: "2026-2027" });
    const nextDay = d.localMidnight(beforeSeptember) + d.day;
    const upcoming = d.occurrence(beforeSeptember, "00:00", "00:45", nextDay);
    assert.equal(upcoming.date, "2026-09-01");
    assert.equal(upcoming.inProgress, false);
    assert.equal(d.occurrence(upcoming.end, "00:00", "00:45", nextDay), null);
    assert.equal(d.occurrence(upcoming.start - 15 * 60000 - 1, "00:00", "00:45", nextDay), null);
    assert.equal(d.occurrence(upcoming.start - 15 * 60000, "00:00", "00:45", nextDay).inProgress, false);
    assert.equal(d.chooseWindow([upcoming, { start: upcoming.start - 60000, inProgress: true }]).inProgress, true);
});

test("server clock defines the exact late boundary and card UIDs keep leading zeros", () => {
    const start = Date.parse("2026-12-03T07:00:00Z");
    assert.equal(d.attendanceStatus(start + 15 * 60000, start), "Present");
    assert.equal(d.attendanceStatus(start + 15 * 60000 + 1, start), "Late");
    assert.equal(d.uid("00ab0001"), "00:AB:00:01");
    assert.equal(d.uid("00:12:34:56:78:9a:bc"), "00:12:34:56:78:9A:BC");
    assert.equal(d.uid("00112233445566778899"), "00:11:22:33:44:55:66:77:88:99");
    assert.equal(d.uid("00:1122:33"), "");
    assert.equal(d.uid("001122"), "");
});
