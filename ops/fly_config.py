"""Render separate Fly configuration for an approved environment and release."""

import argparse
import re
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
PRODUCTION_APPS = {"attend-pb-mohamed-260417", "attend-web-mohamed-260417"}


def app_name(value):
    if not re.fullmatch(r"[a-z][a-z0-9-]{1,61}[a-z0-9]", value):
        raise argparse.ArgumentTypeError("Use a valid Fly application name.")
    return value


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--environment", choices=("staging", "production"), required=True)
    parser.add_argument("--backend-app", type=app_name, required=True)
    parser.add_argument("--gateway-app", type=app_name, required=True)
    parser.add_argument("--region", required=True)
    parser.add_argument("--volume", required=True)
    parser.add_argument("--release", required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    if args.backend_app == args.gateway_app:
        parser.error("The backend and gateway require different apps.")
    if args.environment == "staging" and PRODUCTION_APPS.intersection({args.backend_app, args.gateway_app}):
        parser.error("Staging cannot use either known production application.")
    if not re.fullmatch(r"[a-z]{3}", args.region) or not re.fullmatch(r"[a-zA-Z0-9_]{1,30}", args.volume):
        parser.error("Supply a Fly region code and a valid volume name.")
    if not re.fullmatch(r"[a-f0-9]{40}", args.release):
        parser.error("Supply the full Git commit associated with the release artifacts.")
    if args.output.exists():
        parser.error("Choose a new output directory.")
    args.output.mkdir(parents=True)
    for source, name, app, values in (
        (ROOT / "backend/pocketbase/fly.toml", "backend.toml", args.backend_app, {
            "ATTENDANCE_PUBLIC_ORIGIN": f"https://{args.gateway_app}.fly.dev",
            "source": args.volume,
        }),
        (ROOT / "frontend/fly.toml", "gateway.toml", args.gateway_app, {
            "POCKETBASE_UPSTREAM": f"{args.backend_app}.internal:8090",
        }),
    ):
        content = source.read_text(encoding="utf-8")
        for field, value in {"app": app, "primary_region": args.region, **values}.items():
            content = re.sub(rf'^{re.escape(field)} = "[^"]*"$', f'{field} = "{value}"', content, flags=re.M)
        content = content.replace("[env]\n", f'[env]\n  ATTENDANCE_RELEASE = "{args.release}"\n', 1)
        (args.output / name).write_text(content, encoding="utf-8")


if __name__ == "__main__":
    main()
