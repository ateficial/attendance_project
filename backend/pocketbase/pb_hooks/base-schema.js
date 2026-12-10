const baseIds = {
    attendance_records: "w0g3x7ejcttsshk",
    groups: "18m3wm9z8hj5riw",
    professors: "9c2c0gcxslsxxmu",
    rooms: "wnmb27lz8cyxhr6",
    schedules: "mv0kreeye3g8h7o",
    sessions: "o75aurkfe4tklxy",
    students: "n4ui4ywuipqs7rn",
    subjects: "a6412v4e4kiesot",
};

function collectionOrCreate(app, name, type, id) {
    try {
        const existing = app.findCollectionByNameOrId(name);
        if (existing.type !== type) {
            throw new Error("Unexpected type for collection " + name);
        }
        return existing;
    } catch (error) {
        if (!String(error).includes("no rows")) throw error;
    }
    const properties = { name, type };
    if (id) properties.id = id;
    const collection = new Collection(properties);
    app.save(collection);
    return collection;
}

function closeNativeRules(collection) {
    collection.listRule = null;
    collection.viewRule = null;
    collection.createRule = null;
    collection.updateRule = null;
    collection.deleteRule = null;
}

function addFields(collection, fields) {
    const missing = fields.filter((field) => !collection.fields.getByName(field.name));
    if (missing.length) {
        collection.fields.addMarshaledJSON(JSON.stringify(missing));
    }
}

function addIndexes(collection, indexes) {
    const current = Array.from(collection.indexes);
    for (const index of indexes) {
        if (!current.includes(index)) current.push(index);
    }
    collection.indexes = current;
}

function applyBase(app, name, fields, indexes) {
    // Create the collection shells before adding their circular relations.
    const collections = {};
    for (const base of Object.keys(baseIds)) {
        collections[base] = collectionOrCreate(app, base, "base", baseIds[base]);
    }
    for (const field of fields) {
        if (field.type === "relation") {
            const related = Object.keys(baseIds).find((base) => baseIds[base] === field.collectionId);
            if (!related) throw new Error("Unknown base schema collection for " + field.name);
            field.collectionId = collections[related].id;
        }
        // Profiles stay usable while portal login credentials are provisioned separately.
        if (["password", "password_hash", "session_pin"].includes(field.name)) {
            field.required = false;
            field.hidden = true;
            if (field.type === "text") field.min = 0;
        }
    }
    const collection = collections[name];
    closeNativeRules(collection);
    addFields(collection, fields);
    addIndexes(collection, indexes);
    app.save(collection);
}

module.exports = { collectionOrCreate, closeNativeRules, addFields, addIndexes, applyBase, baseIds };
