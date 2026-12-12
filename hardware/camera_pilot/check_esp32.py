"""Configure and check the real V10 camera, models and local PocketBase."""
import argparse
import sys
from urllib.request import build_opener, ProxyHandler
from camera_source import camera_settings, save_settings
from camera import ESP32Camera
from models import MODELS, get_model


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--configure", metavar="IP", help="Save ESP32 IPv4 address (no path)")
    parser.add_argument("--rotation", type=int, default=270)
    parser.add_argument("--save-only", action="store_true", help="Save settings without performing live checks")
    args = parser.parse_args()
    if args.configure:
        save_settings(f"http://{args.configure}/capture", args.rotation)
    url, rotation = camera_settings()
    print(f"Camera: {url} | rotation: {rotation}", flush=True)
    if args.save_only:
        return 0
    failed = False
    try:
        import cv2
        cap = ESP32Camera(cv2, url, rotation, attempts=1)
        try:
            for i in range(3):
                ok, frame = cap.read()
                print(f"CAMERA OK {i+1}/3: {frame.shape[1]}x{frame.shape[0]} BGR", flush=True)
        finally:
            cap.release()
    except Exception as exc:
        print(f"CAMERA FAILED: {exc}", flush=True)
        failed = True
    try:
        for name in MODELS:
            get_model(name)
        from camera import Vision
        Vision()
        print("MODELS OK: YuNet and SFace loaded", flush=True)
    except Exception as exc:
        print(f"MODELS FAILED: {exc}", flush=True)
        failed = True
    try:
        opener = build_opener(ProxyHandler({}))
        for name, address in [("BACKEND", "http://127.0.0.1:8090/api/health"), ("FRONTEND", "http://127.0.0.1:3000/")]:
            try:
                with opener.open(address, timeout=5) as response:
                    if response.status != 200:
                        raise RuntimeError(f"HTTP {response.status}")
                print(f"{name} OK: HTTP 200", flush=True)
            except Exception as exc:
                print(f"{name} FAILED: {exc}", flush=True)
                failed = True
        opener.close()
    except Exception as exc:
        print(f"LOCAL SERVICES FAILED: {exc}", flush=True)
        failed = True
    print("CHECKS PASSED" if not failed else "CHECKS INCOMPLETE - see FAILED lines", flush=True)
    return int(failed)


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (OSError, RuntimeError, ValueError) as exc:
        sys.exit(str(exc))
