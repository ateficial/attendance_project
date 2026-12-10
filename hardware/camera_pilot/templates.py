import ctypes
import json
import os
import tempfile
from ctypes import wintypes
from pathlib import Path


TEMPLATE_FILE = Path(__file__).resolve().parent / ".local" / "enrollments.dpapi"
STORE_VERSION = 2


class DataBlob(ctypes.Structure):
    _fields_ = [("size", wintypes.DWORD), ("data", ctypes.POINTER(ctypes.c_char))]


def protect_windows(data, *, decrypt=False):
    if os.name != "nt":
        raise RuntimeError("Enrollment storage requires Windows.")
    crypt32 = ctypes.WinDLL("crypt32", use_last_error=True)
    operation = crypt32.CryptUnprotectData if decrypt else crypt32.CryptProtectData
    operation.argtypes = [ctypes.POINTER(DataBlob), ctypes.c_void_p, ctypes.c_void_p,
                          ctypes.c_void_p, ctypes.c_void_p, wintypes.DWORD, ctypes.POINTER(DataBlob)]
    operation.restype = wintypes.BOOL
    local_free = ctypes.WinDLL("kernel32").LocalFree
    local_free.argtypes = [ctypes.c_void_p]
    local_free.restype = ctypes.c_void_p

    buffer = ctypes.create_string_buffer(data)
    source = DataBlob(len(data), ctypes.cast(buffer, ctypes.POINTER(ctypes.c_char)))
    result = DataBlob()
    ui_forbidden = 1
    if not operation(ctypes.byref(source), None, None, None, None, ui_forbidden, ctypes.byref(result)):
        raise ctypes.WinError(ctypes.get_last_error())
    try:
        return ctypes.string_at(result.data, result.size)
    finally:
        local_free(result.data)


def load_templates():
    if not TEMPLATE_FILE.exists():
        return {}
    data = json.loads(protect_windows(TEMPLATE_FILE.read_bytes(), decrypt=True))
    if data.get("version") == 1:
        return {student: {"samples": samples, "display": {}} for student, samples in data["students"].items()}
    if data.get("version") != STORE_VERSION:
        raise RuntimeError("Unsupported enrollment file version.")
    return data["students"]


def save_templates(students, *, before_publish=None):
    data = json.dumps({"version": STORE_VERSION, "students": students}).encode()
    encrypted = protect_windows(data)
    TEMPLATE_FILE.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=TEMPLATE_FILE.parent, delete=False) as target:
        temporary = Path(target.name)
        target.write(encrypted)
    try:
        if before_publish is not None:
            before_publish()
        temporary.replace(TEMPLATE_FILE)
    finally:
        temporary.unlink(missing_ok=True)
