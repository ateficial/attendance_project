routerAdd("GET", "/api/custom/admin/records/{collection}", (c) => {
    const records = require(__hooks + "/admin-records.js");
    return records.run(c, records.list);
});

routerAdd("POST", "/api/custom/admin/records/rooms", (c) => {
    const records = require(__hooks + "/admin-records.js");
    return records.run(c, records.roomCreate, 201);
});

routerAdd("DELETE", "/api/custom/admin/records/rooms/{id}", (c) => {
    const records = require(__hooks + "/admin-records.js");
    return records.run(c, records.roomDelete, 204);
});

routerAdd("PATCH", "/api/custom/admin/records/professors/{id}", (c) => {
    const records = require(__hooks + "/admin-records.js");
    return records.run(c, records.professorUpdate);
});
