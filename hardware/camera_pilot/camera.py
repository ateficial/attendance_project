import argparse
import re
import sys
import time
from contextlib import contextmanager
from getpass import getpass

from models import MODELS, SFACE, YUNET, get_model
from recognition_labels import RecognitionLabels, display_details
from session_api import CameraSession
from templates import load_templates, save_templates


WINDOW = "Laptop camera attendance"
SAMPLES = 5
CONFIRM_FRAMES = 5
MIN_FACE_SIZE = 80
MIN_SIMILARITY = 0.50
MIN_MARGIN = 0.08


class Vision:
    def __init__(self, recognize=True):
        import cv2
        import numpy as np

        self.cv = cv2
        self.np = np
        self.detector = cv2.FaceDetectorYN.create(get_model(YUNET), "", (320, 320), 0.85)
        self.recognizer = cv2.FaceRecognizerSF.create(get_model(SFACE), "") if recognize else None

    def faces(self, frame):
        height, width = frame.shape[:2]
        self.detector.setInputSize((width, height))
        _, faces = self.detector.detect(frame)
        return faces if faces is not None else []

    def embedding(self, frame, face):
        aligned = self.recognizer.alignCrop(frame, face)
        feature = self.recognizer.feature(aligned).flatten()
        norm = self.np.linalg.norm(feature)
        if not self.np.isfinite(norm) or not norm:
            raise RuntimeError("The model returned an invalid face template.")
        return feature / norm


class Matcher:
    def __init__(self, np, templates):
        self.students = list(templates)
        self.samples = [np.asarray(templates[student], dtype=np.float32) for student in self.students]

    def identify(self, feature):
        scores = sorted(((float((samples @ feature).max()), student)
                         for student, samples in zip(self.students, self.samples)), reverse=True)
        if not scores or scores[0][0] < MIN_SIMILARITY:
            return None
        if len(scores) > 1 and scores[0][0] - scores[1][0] < MIN_MARGIN:
            return None
        return scores[0][1]


def same_face_location(previous, current):
    old_x, old_y, old_width, old_height = previous
    x, y, width, height = current
    return (abs((x + width / 2) - (old_x + old_width / 2)) < min(width, old_width) / 2
            and abs((y + height / 2) - (old_y + old_height / 2)) < min(height, old_height) / 2)


def confirm_matches(previous, candidates):
    current = {}
    duplicates = set()
    for student, box in candidates:
        if student in current:
            duplicates.add(student)
        old_box, old_frames = previous.get(student, (box, 0))
        frames = old_frames + 1 if same_face_location(old_box, box) else 1
        current[student] = (box, frames)
    for student in duplicates:
        del current[student]
    return current


@contextmanager
def open_camera(cv, index):
    capture = cv.VideoCapture(index)
    try:
        if not capture.isOpened():
            raise RuntimeError(f"Could not open camera {index}. Close other camera apps and check Windows camera access.")
        capture.set(cv.CAP_PROP_FRAME_WIDTH, 1280)
        capture.set(cv.CAP_PROP_FRAME_HEIGHT, 720)
        yield capture
    finally:
        capture.release()


def read_frame(cv, capture):
    available, frame = capture.read()
    if not available or frame is None:
        raise RuntimeError("The camera stopped sending frames.")
    height, width = frame.shape[:2]
    if width > 1280:
        frame = cv.resize(frame, (1280, round(height * 1280 / width)), interpolation=cv.INTER_AREA)
    return frame


def caption(cv, frame, label, x, y):
    cv.putText(frame, label, (x, y), cv.FONT_HERSHEY_SIMPLEX, 0.65, (10, 10, 10), 4, cv.LINE_AA)
    cv.putText(frame, label, (x, y), cv.FONT_HERSHEY_SIMPLEX, 0.65, (245, 245, 245), 1, cv.LINE_AA)


def annotate(cv, frame, face, label, matched=False):
    x, y, width, height = map(int, face[:4])
    color = (100, 220, 120) if matched else (35, 190, 250)
    cv.rectangle(frame, (x, y), (x + width, y + height), color, 2)
    if label:
        caption(cv, frame, label, max(x, 0), max(y - 8, 45))


def window_key(cv, frame):
    cv.imshow(WINDOW, frame)
    key = cv.waitKey(1) & 0xff
    if key in (27, ord("q")) or cv.getWindowProperty(WINDOW, cv.WND_PROP_VISIBLE) < 1:
        return ord("q")
    return key


def enrollment_student(api, code):
    return api.request("face-enrollment", {"code": code, "action": "inspect"})["data"]["student"]


class EnrollmentCapture:
    def __init__(self, api, code, student):
        self.api = api
        self.code = code
        self.student = student
        self.vision = Vision()
        self.samples = []
        self.frame = None
        self.face = None

    def preview(self, frame):
        faces = self.vision.faces(frame)
        self.frame = frame
        self.face = faces[0] if len(faces) == 1 and min(faces[0][2:4]) >= MIN_FACE_SIZE else None
        preview = frame.copy()
        for face in faces:
            label = "Ready" if self.face is not None else "Align one face"
            annotate(self.vision.cv, preview, face, label, self.face is not None)
        return preview

    def capture_sample(self):
        if self.face is not None and len(self.samples) < SAMPLES:
            self.samples.append(self.vision.embedding(self.frame, self.face).tolist())

    def complete(self):
        if len(self.samples) != SAMPLES:
            raise RuntimeError(f"Capture {SAMPLES} samples before registering the face.")
        students = load_templates()
        students[self.student["id"]] = {"samples": self.samples, "display": display_details(self.student)}
        save_templates(students, before_publish=lambda: self.api.request("face-enrollment", {
            "code": self.code, "action": "complete",
        }))


class RecognitionCapture:
    def __init__(self, api=None, state=None):
        enrollments = load_templates()
        templates = {student: row["samples"] for student, row in enrollments.items()}
        self.profiles = {student: row["display"] for student, row in enrollments.items()}
        self.api = api
        self.session_id = state["session_id"] if state is not None else None
        self.submitted = set(state["marked_student_ids"]) if state is not None else set()
        if state is not None:
            eligible = set(state["face_student_ids"])
            templates = {student: samples for student, samples in templates.items() if student in eligible}
            updated = False
            for student in state.get("face_students", []):
                student_id = student["id"]
                details = display_details(student)
                if student_id in templates and details != self.profiles[student_id]:
                    self.profiles[student_id] = details
                    enrollments[student_id]["display"] = details
                    updated = True
            if updated:
                save_templates(enrollments)
        self.vision = Vision(recognize=bool(templates))
        self.matcher = Matcher(self.vision.np, templates)
        self.labels = RecognitionLabels(self.vision.np)
        self.previous = {}
        self.confirmed = set()
        self.seen = set()
        self.face_count = 0
        self.last_roster_check = time.monotonic()

    def preview(self, frame):
        faces = self.vision.faces(frame)
        self.face_count = len(faces)
        identities = [self.matcher.identify(self.vision.embedding(frame, face))
                      if self.matcher.students and min(face[2:4]) >= MIN_FACE_SIZE else None for face in faces]
        candidates = [(student, tuple(face[:4])) for face, student in zip(faces, identities) if student]
        self.previous = confirm_matches(self.previous, candidates)
        self.confirmed = {student for student, (_, frames) in self.previous.items() if frames >= CONFIRM_FRAMES}
        self.seen.update(self.confirmed)
        for face, student in zip(faces, identities):
            if student in self.confirmed:
                annotate(self.vision.cv, frame, face, "", matched=True)
                self.labels.draw(frame, face, self.profiles.get(student, {}))
            else:
                annotate(self.vision.cv, frame, face, "Checking" if student in self.previous else "Unknown")
        return frame

    def record_matches(self, report):
        if self.api is None:
            return True
        if time.monotonic() - self.last_roster_check >= 3:
            state = self.api.roster()
            if state.get("session_id") != self.session_id:
                return False
            self.submitted.update(state["marked_student_ids"])
            self.profiles.update((student["id"], display_details(student)) for student in state.get("face_students", []))
            self.last_roster_check = time.monotonic()
        pending = sorted(self.confirmed - self.submitted)[:50]
        if pending:
            result = self.api.request("face-attendance", {"session_id": self.session_id, "student_ids": pending})
            for row in result["results"]:
                self.submitted.add(row["student_id"])
                action = "Recorded" if row["recorded"] else "Already marked"
                name = self.profiles.get(row["student_id"], {}).get("name") or "student"
                report(f"{action} {name} ({row['status']}).")
        return True


def enroll(index, origin):
    code = getpass("Administrator's face enrollment code: ").strip()
    api = CameraSession(origin, require_device=False)
    student = enrollment_student(api, code)
    enrollment = EnrollmentCapture(api, code, student)
    cv = enrollment.vision.cv
    print(f"Enrolling {student['name']}, Level {student['level']}.", flush=True)
    print("Press Space for five slightly different angles. Only the volunteer should be visible. Q cancels.")
    try:
        with open_camera(cv, index) as capture:
            while len(enrollment.samples) < SAMPLES:
                preview = enrollment.preview(read_frame(cv, capture))
                caption(cv, preview, f"Enrollment {len(enrollment.samples)}/{SAMPLES} | Space to capture | Q to cancel", 10, 25)
                key = window_key(cv, preview)
                if key == ord("q"):
                    return
                if key == ord(" "):
                    enrollment.capture_sample()
                    cv.waitKey(175)
    finally:
        cv.destroyAllWindows()
    enrollment.complete()
    print(f"Face registered for {student['name']}.", flush=True)


def scan(index, api=None, state=None):
    recognition = RecognitionCapture(api, state)
    cv = recognition.vision.cv
    mode = "STAGING RECORDING" if api is not None else "PREVIEW"
    if api is not None and not recognition.matcher.students:
        print("No linked enrollments are on this class roster. Visible faces will appear as Unknown.", flush=True)

    try:
        with open_camera(cv, index) as capture:
            while True:
                frame = recognition.preview(read_frame(cv, capture))
                caption(cv, frame, f"{mode} | Faces {recognition.face_count} | Seen {len(recognition.seen)} | Q to quit", 10, 25)
                if window_key(cv, frame) == ord("q"):
                    break
                if not recognition.record_matches(lambda message: print(message, flush=True)):
                    print("The room session ended or changed. Camera stopped.", flush=True)
                    break
    finally:
        cv.destroyAllWindows()


def student_identifier(value):
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,32}", value):
        raise argparse.ArgumentTypeError("Enter the student's PocketBase record ID.")
    return value


def recording_options(parser):
    parser.add_argument("--camera", type=int, default=0)
    parser.add_argument("--origin", default="http://127.0.0.1:8090")


def active_session(api, *, start_pin=None, wait_once=None, report=print):
    get_model(YUNET)
    get_model(SFACE)
    state = api.roster()
    if start_pin is not None and not state.get("active"):
        opened = api.request("session/start", {"pin": start_pin()})
        report("Opened the room session.")
        state = api.roster()
        if state.get("session_id") != opened["session_id"]:
            raise RuntimeError("The staging session ended or changed before capture could start.")
    elif wait_once is not None and not state.get("active"):
        report("Waiting for the room session to open.")
        while not state.get("active"):
            if wait_once():
                return None
            state = api.roster()
    if not state.get("active"):
        raise RuntimeError("No active session in this camera's room. Start the staging class first.")
    return state


def record(args):
    api = CameraSession(args.origin)
    start_pin = (lambda: getpass("Instructor PIN: ")) if args.command == "start-session" else None
    wait_once = (lambda: time.sleep(1)) if getattr(args, "wait", False) else None
    state = active_session(api, start_pin=start_pin, wait_once=wait_once)
    print("Opening the camera for attendance. Press Q in the preview to stop.", flush=True)
    scan(args.camera, api, state)


def main():
    parser = argparse.ArgumentParser(description="Laptop camera attendance pilot for Windows.")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("setup", help="Download and verify the two OpenCV models")
    enroll_parser = commands.add_parser("enroll", help="Capture face samples using an administrator's enrollment code")
    recording_options(enroll_parser)
    remove_parser = commands.add_parser("remove", help="Remove a student's local enrollment")
    remove_parser.add_argument("student_id", type=student_identifier)
    scan_parser = commands.add_parser("scan", help="Preview multiple faces or record a local staging session")
    recording_options(scan_parser)
    scan_parser.add_argument("--record", action="store_true")
    scan_parser.add_argument("--wait", action="store_true", help="Wait for the room to open before starting the camera")
    start_parser = commands.add_parser("start-session", help="Open the scheduled local staging session and start the camera")
    recording_options(start_parser)
    args = parser.parse_args()
    if args.command == "scan" and args.wait and not args.record:
        scan_parser.error("--wait requires --record")

    if args.command == "setup":
        for name in MODELS:
            get_model(name, download=True)
        Vision()
        print("OpenCV models are ready.")
    elif args.command == "enroll":
        enroll(args.camera, args.origin)
    elif args.command == "remove":
        students = load_templates()
        if students.pop(args.student_id, None) is not None:
            save_templates(students)
            print(f"Removed {args.student_id}.")
        else:
            print(f"No local enrollment for {args.student_id}.")
    elif args.command == "start-session" or args.record:
        record(args)
    else:
        scan(args.camera)


if __name__ == "__main__":
    try:
        main()
    except (RuntimeError, ImportError, OSError, ValueError) as error:
        sys.exit(f"Camera pilot: {error}")
    except KeyboardInterrupt:
        sys.exit(130)
