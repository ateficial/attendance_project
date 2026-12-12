"""Shared local ESP32 settings for CLI and Windows desktop launcher."""
import ipaddress
import json
import os
from pathlib import Path
from urllib.parse import urlsplit

CONFIG = Path(__file__).resolve().parent / ".local" / "esp32_camera.json"
DEFAULT_URL = "http://192.168.1.2/capture"
DEFAULT_ROTATION = 270


def validate(url, rotation):
    url = str(url).strip()
    try:
        parts = urlsplit(url)
        ip = ipaddress.ip_address(parts.hostname or "")
        valid = (parts.scheme == "http" and ip.version == 4 and
                 (ip.is_private or ip.is_loopback) and not ip.is_unspecified and
                 parts.path == "/capture" and not parts.query and not parts.fragment and
                 not parts.username and not parts.password and
                 (parts.port is None or 1 <= parts.port <= 65535))
        rotation = int(rotation)
    except (ValueError, TypeError):
        valid = False
    if not valid or rotation not in (0, 90, 180, 270):
        raise RuntimeError("Use a local IPv4 URL http://<ESP32-IP>/capture and rotation 0, 90, 180 or 270. Do not use /stream.")
    return url, rotation


def camera_settings():
    # The saved setting is shared by shortcuts, browser launcher and CLI.
    # Environment variables are used only before configuration is saved.
    if CONFIG.exists():
        try:
            data = json.loads(CONFIG.read_text(encoding="utf-8"))
            return validate(data["url"], data["rotation"])
        except (OSError, ValueError, TypeError, KeyError) as exc:
            raise RuntimeError("Invalid camera configuration. Run check_esp32.py --configure again.") from exc
    return validate(os.environ.get("ESP32_CAMERA_URL", "").strip() or DEFAULT_URL,
                    os.environ.get("ESP32_CAMERA_ROTATION", "").strip() or DEFAULT_ROTATION)


def save_settings(url, rotation):
    url, rotation = validate(url, rotation)
    CONFIG.parent.mkdir(parents=True, exist_ok=True)
    temporary = CONFIG.with_suffix(".tmp")
    temporary.write_text(json.dumps({"url": url, "rotation": rotation}, indent=2) + "\n", encoding="utf-8")
    temporary.replace(CONFIG)
    return url, rotation
