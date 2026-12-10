# Laptop camera attendance pilot

## Attendance Camera app on Windows

Open **Attendance Camera** from the Desktop or Start menu. **Register face** verifies an administrator’s code and guides the operator through five captures. **Attendance** can preview recognition, start or join a class with the room camera token and instructor PIN, or wait for a class to open. Video appears inside the app. The integrated app uses the laptop camera and the default loopback demo services on ports 3000 and 8090.

To set up the shortcuts on this Windows user account, initialize the camera pilot environment and run `install_gui.ps1` once. It registers the portal’s **Open camera app** link for this user and creates the two shortcuts. The browser may ask for permission to open the app the first time. The **Attendance Camera** shortcut works directly from Windows as well.

Double-click `start.cmd`, or run `./hardware/camera_pilot/start.cmd` in PowerShell from the project root. The launcher installs OpenCV in `.venv` and downloads the checksum-verified YuNet and SFace models on first setup. The camera window draws a box around each visible face and displays a count. Press **Q** or **Esc** to stop.

If the laptop has several cameras, try a different index using `scan --camera 1` with the Python command below. If Windows denies access, open **Settings → Privacy & security → Camera** and check access for desktop apps. Close other apps that may be using the camera.

## Register a face as an administrator

1. Sign in to the portal as an administrator. In **Users → Students**, choose **Register face**.
2. Look up the student by student number, email, or national ID. Confirm an existing match to keep the same student record. If there is no match, enter the new student’s details and level to create their record and get a code.
3. Choose **Copy code**, then **Open camera app**. In the app, choose **Paste code**, confirm the student details, and choose **Open camera**. With the student alone in frame, click **Capture sample** five times at slightly different angles. The code expires after ten minutes. If capture is canceled or the code expires, reuse a still-valid code or issue a fresh one from the same student record.

```powershell
$pilotPython = '.\hardware\camera_pilot\.venv\Scripts\python.exe'
$pilotScript = '.\hardware\camera_pilot\camera.py'
& $pilotPython $pilotScript enroll
& $pilotPython $pilotScript scan
```

After five consecutive matching frames, the green box shows the student's name and level above its left side and their major above its right side. The laptop refreshes the displayed details from PocketBase during class recording. For faces enrolled before the label update, running a recording session once loads their details for the offline preview. Weak matches, close ties and faces under 80 pixels across stay unconfirmed. Check the framing with two enrolled volunteers and one unenrolled volunteer together. Then repeat at the farthest seat you want to use. The starting thresholds need calibration in your room.

Enrollment templates are encrypted to the current Windows account under `.local`. Video frames and enrollment photos stay in memory. A new student record is created before capture, so you can resume from the same record if capture stops. After registration, use the normal student editor to add the student's group and subjects for class attendance.

## Record a local test class

1. Start a disposable local PocketBase database with the current migrations. Set up a room, participating student records and an instructor with a PIN. Publish a class in the room's current timetable window. The participating students must be on that class roster. See [PocketBase local setup](../../backend/README.md).
2. Using the existing [admin device provisioning route](../../backend/README.md#provision-a-room-terminal), create a camera credential for the room. Send `{"room_id":"<room-record-id>","label":"Laptop camera pilot","face_enabled":true}`. Keep the returned `device_token` for the prompts below.
3. Run `start-session` to open the scheduled class and start camera capture in one command. The script prompts for the room's camera token and the assigned instructor's PIN. If the class is already open, it starts capture for that class. Adjust the loopback port to match your local backend.

   ```powershell
   & $pilotPython $pilotScript start-session --origin http://127.0.0.1:8090
   ```

If the instructor opens the class at a different room terminal, run `scan --record --wait` on the laptop first. It opens the camera automatically once the room has an active session. Press **Q** to stop capture manually. The camera also stops when the class closes.

The worker uses the active room roster and submits approved student IDs to PocketBase. PocketBase checks the roster and completed face enrollment, records Present or Late, and preserves any mark already submitted by camera, RFID, or staff. The professor and TA attendance views show the resulting marks. The camera accepts only loopback PocketBase addresses for this pilot. Record with a disposable database since the usual session-close rules fill unmarked roster entries as Absent.
