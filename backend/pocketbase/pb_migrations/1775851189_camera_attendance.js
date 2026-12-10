migrate((app) => {
    const devices = app.findCollectionByNameOrId("attendance_devices");
    devices.fields.add(new BoolField({ name: "face_enabled" }));
    app.save(devices);

    const attendance = app.findCollectionByNameOrId("attendance_records");
    attendance.fields.add(new RelationField({
        name: "face_device_id", collectionId: devices.id, maxSelect: 1,
    }));
    app.save(attendance);
}, (app) => {
    const attendance = app.findCollectionByNameOrId("attendance_records");
    attendance.fields.removeByName("face_device_id");
    app.save(attendance);

    const devices = app.findCollectionByNameOrId("attendance_devices");
    devices.fields.removeByName("face_enabled");
    app.save(devices);
});
