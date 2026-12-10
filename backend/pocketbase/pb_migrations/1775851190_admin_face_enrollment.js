migrate((app) => {
    const schema = require("./pb_hooks/base-schema.js");
    const students = app.findCollectionByNameOrId("students");
    const collection = schema.collectionOrCreate(app, "face_enrollments", "base");
    schema.closeNativeRules(collection);
    schema.addFields(collection, [
        { name: "student_id", type: "relation", collectionId: students.id, required: true, maxSelect: 1, cascadeDelete: true },
        { name: "code_hash", type: "text", required: true, hidden: true, max: 64 },
        { name: "expires_at", type: "date", required: true },
        { name: "used_at", type: "date" },
        { name: "completion_key", type: "text", hidden: true, max: 32 },
        { name: "registered_at", type: "date" },
        { name: "issued_by", type: "text", required: true, max: 32 },
    ]);
    schema.addIndexes(collection, [
        "CREATE UNIQUE INDEX idx_face_enrollment_student ON face_enrollments (student_id)",
        "CREATE UNIQUE INDEX idx_face_enrollment_code ON face_enrollments (code_hash)",
    ]);
    app.save(collection);
}, (app) => app.delete(app.findCollectionByNameOrId("face_enrollments")));
