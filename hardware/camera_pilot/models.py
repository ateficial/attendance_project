import hashlib
import tempfile
from pathlib import Path
from urllib.request import urlopen


MODEL_DIR = Path(__file__).resolve().parent / ".local" / "models"
YUNET = "face_detection_yunet_2023mar.onnx"
SFACE = "face_recognition_sface_2021dec.onnx"
MODELS = {
    YUNET: ("face_detection_yunet", "8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4"),
    SFACE: ("face_recognition_sface", "0ba9fbfa01b5270c96627c4ef784da859931e02f04419c829e83484087c34e79"),
}


def verified(path, expected_digest):
    if not path.is_file():
        return False
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest() == expected_digest


def get_model(name, download=False):
    repository, expected_digest = MODELS[name]
    path = MODEL_DIR / name
    if verified(path, expected_digest):
        return str(path)
    if not download:
        raise RuntimeError(f"Missing or invalid model {name}. Run the setup command first.")

    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    url = f"https://huggingface.co/opencv/{repository}/resolve/main/{name}"
    print(f"Downloading {name}...", flush=True)
    with tempfile.NamedTemporaryFile(dir=MODEL_DIR, delete=False) as target:
        temporary = Path(target.name)
    try:
        with urlopen(url, timeout=30) as source, temporary.open("wb") as target:
            while chunk := source.read(1024 * 1024):
                target.write(chunk)
        if not verified(temporary, expected_digest):
            raise RuntimeError(f"Checksum did not match for {name}.")
        temporary.replace(path)
    finally:
        temporary.unlink(missing_ok=True)
    return str(path)
