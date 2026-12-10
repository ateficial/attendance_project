const domain = require("./attendance-domain.js");
const auth = require("./portal-access.js");

const identityFields = ["student_id_number", "email", "national_id"];
const codeLifetime = 10 * 60 * 1000;
const fields = {
    name_en: [2, 200], name_ar: [2, 200], student_id_number: [1, 50],
    email: [3, 254], national_id: [10, 20], faculty: [2, 100], major: [2, 100],
};

function displayDetails(student) {
    return {
        id: student.id, name: student.getString("name_en") || student.getString("name_ar"),
        level: student.getString("level"), major: student.getString("major"),
    };
}

function summary(student) {
    return { ...displayDetails(student), student_id_number: student.getString("student_id_number") };
}

function find(app, collection, filter, params) {
    return app.findRecordsByFilter(collection, filter, "", 1, 0, params)[0];
}

function matchingStudent(app, field, value) {
    const filter = field === "email" ? "email:lower = {:value}" : field + " = {:value}";
    const matches = app.findRecordsByFilter("students", filter, "", 2, 0, { value });
    if (matches.length > 1) domain.fail(409, "AMBIGUOUS_STUDENT", "Multiple student records use this identifier. Resolve the duplicate first.");
    return matches[0];
}

function lookup(app, input) {
    const field = input.field;
    const value = typeof input.value === "string" ? input.value.trim() : "";
    if (!identityFields.includes(field) || !value || value.length > fields[field][1]) {
        domain.fail(400, "INVALID_STUDENT_LOOKUP", "Enter a valid student number, email or national ID");
    }
    const student = matchingStudent(app, field, field === "email" ? value.toLowerCase() : value);
    return { student: student ? summary(student) : null };
}

function createStudent(app, info) {
    const values = {};
    for (const [field, [min, max]] of Object.entries(fields)) {
        const value = typeof info[field] === "string" ? info[field].trim() : "";
        if (value.length < min || value.length > max) domain.fail(400, "INVALID_STUDENT", "Check the student's " + field.replace(/_/g, " "));
        values[field] = value;
    }
    values.email = values.email.toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email) || !["1", "2", "3", "4"].includes(info.level)) {
        domain.fail(400, "INVALID_STUDENT", "Enter a valid email address and level");
    }
    for (const field of identityFields) {
        if (matchingStudent(app, field, values[field])) {
            domain.fail(409, "STUDENT_EXISTS", "An existing student uses one of these identifiers. Look up that student before enrolling a face.");
        }
    }
    const student = new Record(app.findCollectionByNameOrId("students"));
    for (const [field, value] of Object.entries(values)) student.set(field, value);
    student.set("level", info.level);
    student.set("enrollment_status", "Active");
    app.save(student);
    return student;
}

function issue(app, admin, input, now) {
    const isExisting = domain.validId(input.student_id);
    const isNew = input.student !== null && typeof input.student === "object" && !Array.isArray(input.student);
    if (isExisting === isNew) domain.fail(400, "INVALID_STUDENT", "Select an existing student or enter a new student's details");
    return domain.transaction(app, (tx) => {
        const student = isNew ? createStudent(tx, input.student)
            : find(tx, "students", "id = {:id}", { id: input.student_id });
        if (!student) domain.fail(404, "STUDENT_NOT_FOUND", "Student record not found");
        if (!auth.profileIsActive(student, "student")) domain.fail(409, "STUDENT_INACTIVE", "This student's enrollment is inactive");

        const code = "face_" + $security.randomString(48);
        const row = find(tx, "face_enrollments", "student_id = {:id}", { id: student.id })
            || new Record(tx.findCollectionByNameOrId("face_enrollments"));
        const expiresAt = new Date(now + codeLifetime).toISOString();
        row.set("student_id", student.id);
        row.set("code_hash", $security.sha256(code));
        row.set("expires_at", expiresAt);
        row.set("used_at", "");
        row.set("completion_key", "");
        row.set("issued_by", admin.sub);
        tx.save(row);
        return { student: summary(student), code, expires_at: expiresAt };
    });
}

function exchange(app, input, key, now) {
    const { code, action } = input;
    if (typeof code !== "string" || !/^face_[A-Za-z0-9]{48}$/.test(code) || !["inspect", "complete"].includes(action)) {
        domain.fail(400, "INVALID_FACE_CODE", "Enter an enrollment code issued by an administrator");
    }
    if (action === "complete" && !/^[a-f0-9]{32}$/.test(key || "")) {
        domain.fail(400, "INVALID_REQUEST", "A valid Idempotency-Key header is required");
    }
    return domain.transaction(app, (tx) => {
        const row = find(tx, "face_enrollments", "code_hash = {:hash}", { hash: $security.sha256(code) });
        const used = row?.getString("used_at");
        const replay = used && action === "complete" && row.getString("completion_key") === key;
        if (!row || domain.timestamp(row.getString("expires_at")) <= now || (used && !replay)) {
            domain.fail(403, "FACE_CODE_UNAVAILABLE", "This enrollment code is invalid, expired or already used");
        }
        const student = tx.findRecordById("students", row.getString("student_id"));
        if (!auth.profileIsActive(student, "student")) domain.fail(409, "STUDENT_INACTIVE", "This student's enrollment is inactive");
        if (action === "complete" && !replay) {
            const completedAt = new Date(now).toISOString();
            row.set("used_at", completedAt);
            row.set("completion_key", key);
            row.set("registered_at", completedAt);
            tx.save(row);
        }
        return { student: summary(student) };
    });
}

function registeredIds(app, studentIds) {
    if (!studentIds.length) return [];
    const rows = arrayOf(new DynamicModel({ student_id: "" }));
    app.db().newQuery(`SELECT student_id FROM face_enrollments
        WHERE registered_at != '' AND student_id IN (SELECT value FROM json_each({:ids}))`)
        .bind({ ids: JSON.stringify(studentIds) }).all(rows);
    return Array.from(rows, (row) => row.student_id);
}

module.exports = { lookup, issue, exchange, registeredIds, displayDetails };
