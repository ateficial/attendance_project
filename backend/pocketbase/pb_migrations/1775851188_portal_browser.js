migrate((app) => {
    const schema = require("./pb_hooks/base-schema.js");
    for (const name of ["portal_accounts", "portal_sessions"]) {
        const collection = app.findCollectionByNameOrId(name);
        collection.fields.getByName("role").values = ["professor", "student", "ta", "admin"];
        if (name === "portal_accounts") {
            collection.resetPasswordTemplate = {
                subject: "Reset your attendance portal password",
                body: '<p>Use the link below to reset your attendance portal password.</p><p>استخدم الرابط أدناه لإعادة تعيين كلمة مرور بوابة الحضور.</p><p><a href="{APP_URL}/reset-password#token={TOKEN}">Reset password / إعادة تعيين كلمة المرور</a></p><p>If you did not request this, ignore this message.</p>',
            };
        }
        app.save(collection);
    }
    const versions = app.findCollectionByNameOrId("schedule_versions");
    schema.addFields(versions, [
        { name: "draft_owner", type: "text", max: 48 },
        { name: "published_actor", type: "text", max: 48 },
    ]);
    app.save(versions);
    app.db().newQuery(`UPDATE schedule_versions SET
        draft_owner = 'operator:' || published_by,
        published_actor = CASE WHEN published_at != '' THEN 'operator:' || published_by ELSE '' END
        WHERE published_by != ''`).execute();
});
