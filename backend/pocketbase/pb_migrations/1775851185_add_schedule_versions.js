/// <reference path="../pb_data/types.d.ts" />

function ensureField(collection, field) {
  if (!collection.fields.getByName(field.name)) {
    collection.fields.addMarshaledJSON(JSON.stringify([field]));
  }
}

function ensureIndex(collection, indexSql) {
  const indexes = Array.from(collection.indexes);
  if (!indexes.includes(indexSql)) collection.indexes = indexes.concat(indexSql);
}

migrate((app) => {
  const superusersCollection = app.findCollectionByNameOrId("_superusers");

  let collection;
  try {
    collection = app.findCollectionByNameOrId("schedule_versions");
  } catch (e) {
    collection = new Collection({
      name: "schedule_versions",
      type: "base",
      system: false,
      fields: [],
      indexes: [],
      listRule: "",
      viewRule: "",
      createRule: "",
      updateRule: "",
      deleteRule: ""
    });
  }

  collection.name = "schedule_versions";
  collection.type = "base";
  collection.system = false;
  collection.listRule = "@request.auth.collectionName = '_superusers'";
  collection.viewRule = "@request.auth.collectionName = '_superusers'";
  collection.createRule = "@request.auth.collectionName = '_superusers'";
  collection.updateRule = "@request.auth.collectionName = '_superusers'";
  collection.deleteRule = "@request.auth.collectionName = '_superusers'";

  ensureField(collection, { name: "label", type: "text", required: true, min: 3, max: 200 });
  ensureField(collection, {
    name: "level",
    type: "select",
    required: false,
    maxSelect: 1,
    values: ["1", "2", "3", "4"]
  });
  ensureField(collection, {
    name: "published_by",
    type: "relation",
    required: false,
    collectionId: superusersCollection.id,
    maxSelect: 1
  });
  ensureField(collection, { name: "published_at", type: "date", required: false });
  ensureField(collection, { name: "is_active", type: "bool", required: false, default: false });
  ensureField(collection, { name: "snapshot_json", type: "json", required: false, maxSize: 2000000 });

  ensureIndex(collection, "CREATE INDEX idx_schedule_versions_level ON schedule_versions (level)");

  return app.save(collection);
}, (app) => {
  try {
    const collection = app.findCollectionByNameOrId("schedule_versions");
    return app.delete(collection);
  } catch (e) {
    return null;
  }
})
