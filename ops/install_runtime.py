"""Install the checksum-pinned PocketBase runtime into the local checkout."""

import argparse
import hashlib
import json
import platform
import shutil
import tempfile
import zipfile
from pathlib import Path
from urllib.request import urlopen


BACKEND = Path(__file__).resolve().parents[1] / "backend/pocketbase"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archive", type=Path)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    manifest = json.loads((BACKEND / "runtime.json").read_text(encoding="utf-8"))
    system = platform.system().lower()
    machine = {"x86_64": "amd64", "aarch64": "arm64"}.get(platform.machine().lower(), platform.machine().lower())
    asset = system + "_" + machine
    if asset not in manifest["sha256"]:
        parser.error("This platform is missing a pinned PocketBase checksum.")
    name = "pocketbase.exe" if system == "windows" else "pocketbase"
    output = (args.output or BACKEND / ".runtime" / name).absolute()
    output.parent.mkdir(parents=True, exist_ok=True)
    version = manifest["version"]
    with tempfile.TemporaryDirectory(prefix="pocketbase-install-") as folder:
        archive = args.archive
        if not archive:
            archive = Path(folder) / "pocketbase.zip"
            url = f"https://github.com/pocketbase/pocketbase/releases/download/v{version}/pocketbase_{version}_{asset}.zip"
            with urlopen(url, timeout=30) as response, archive.open("wb") as file:
                shutil.copyfileobj(response, file)
        with archive.open("rb") as file:
            if hashlib.file_digest(file, "sha256").hexdigest() != manifest["sha256"][asset]:
                parser.error("The PocketBase archive checksum does not match the manifest.")
        file = Path(folder) / name
        with zipfile.ZipFile(archive) as zipped, zipped.open(name) as source, file.open("wb") as out:
            shutil.copyfileobj(source, out)
        file.chmod(0o755)
        shutil.move(file, output)
    print(output)


if __name__ == "__main__":
    main()
