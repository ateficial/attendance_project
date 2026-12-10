/// <reference path="../pb_data/types.d.ts" />

migrate((app) => {
    const schema = require("./pb_hooks/base-schema.js");
    const appCollections = Object.keys(schema.baseIds).concat("teaching_assistants", "schedule_versions");
    for (const name of appCollections) {
        const collection = app.findCollectionByNameOrId(name);
        const retiredFields = [];
        schema.closeNativeRules(collection);
        for (const fieldName of ["password", "password_hash", "session_pin", "session_passcode"]) {
            const field = collection.fields.getByName(fieldName);
            if (!field) continue;
            field.hidden = true;
            field.required = false;
            if (typeof field.min === "number") field.min = 0;
            if (fieldName === "password" || fieldName === "password_hash") retiredFields.push(fieldName);
        }
        app.save(collection);
        for (const field of retiredFields) {
            app.db().newQuery("UPDATE " + name + " SET " + field + " = '' WHERE " + field + " != ''").execute();
        }
    }

    const accounts = schema.collectionOrCreate(app, "portal_accounts", "auth");
    schema.closeNativeRules(accounts);
    accounts.authRule = null;
    const profiles = [
        ["professor", "professors"],
        ["student", "students"],
        ["ta", "teaching_assistants"],
    ];
    schema.addFields(accounts, [
        { name: "role", type: "select", maxSelect: 1, values: ["professor", "student", "ta"], required: true },
        { name: "disabled", type: "bool" },
        ...profiles.map(([role, collection]) => ({
            name: role + "_profile",
            type: "relation",
            collectionId: app.findCollectionByNameOrId(collection).id,
            maxSelect: 1,
        })),
    ]);
    schema.addIndexes(accounts, [
        "CREATE UNIQUE INDEX idx_portal_accounts_email ON portal_accounts (LOWER(email))",
        ...profiles.map(([role]) => "CREATE UNIQUE INDEX idx_portal_" + role + "_profile ON portal_accounts (" +
            role + "_profile) WHERE " + role + "_profile != ''"),
    ]);
    app.save(accounts);

    const sessions = schema.collectionOrCreate(app, "portal_sessions", "base");
    schema.closeNativeRules(sessions);
    schema.addFields(sessions, [
        { name: "account", type: "relation", collectionId: accounts.id, maxSelect: 1, required: true, cascadeDelete: true },
        { name: "account_key_hash", type: "text", min: 64, max: 64, required: true, hidden: true },
        { name: "profile_id", type: "text", min: 15, max: 15, required: true },
        { name: "role", type: "select", maxSelect: 1, values: ["professor", "student", "ta"], required: true },
        { name: "access_hash", type: "text", min: 64, max: 64, required: true, hidden: true },
        { name: "refresh_hash", type: "text", min: 64, max: 64, required: true, hidden: true },
        { name: "logout_hash", type: "text", min: 64, max: 64, required: true, hidden: true },
        { name: "access_expires", type: "date", required: true },
        { name: "refresh_expires", type: "date", required: true },
    ]);
    schema.addIndexes(sessions, [
        "CREATE UNIQUE INDEX idx_portal_session_access ON portal_sessions (access_hash)",
        "CREATE UNIQUE INDEX idx_portal_session_refresh ON portal_sessions (refresh_hash)",
        "CREATE UNIQUE INDEX idx_portal_session_logout ON portal_sessions (logout_hash)",
        "CREATE INDEX idx_portal_session_expiry ON portal_sessions (refresh_expires)",
    ]);
    app.save(sessions);
});
