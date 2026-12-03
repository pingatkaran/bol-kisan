"""Sync official AGMARKNET daily prices (All India by default) into a rolling snapshot and optionally upload to GCS."""

import argparse
import asyncio
import os
import subprocess
import sys
from pathlib import Path

import httpx

ROOT_BACKEND = Path(__file__).resolve().parents[1]
if str(ROOT_BACKEND) not in sys.path:
    sys.path.insert(0, str(ROOT_BACKEND))

from app.core.config import Settings
from app.services.snapshot_sync import ROLLING_WINDOW_DAYS, sync_official_snapshot


def main() -> int:
    parser = argparse.ArgumentParser(description="Sync official AGMARKNET daily snapshot.")
    parser.add_argument(
        "--output",
        type=Path,
        default=ROOT_BACKEND / "app" / "data" / "official_snapshot.json",
        help="Destination JSON snapshot file path.",
    )
    parser.add_argument(
        "--state",
        default="",
        help="Optional state filter (defaults to All India).",
    )
    parser.add_argument(
        "--api-key",
        default="",
        help="data.gov.in API key (falls back to DATA_GOV_IN_API_KEY env/.env).",
    )
    parser.add_argument(
        "--upload-gcs",
        default="",
        help="Optional gs://bucket/object path to upload via gcloud storage cp.",
    )
    parser.add_argument("--lookback-days", type=int, default=3, help="Recent days to backfill from historical API.")
    parser.add_argument("--window-days", type=int, default=ROLLING_WINDOW_DAYS, help="Rolling window days to keep.")
    parser.add_argument("--require-live", action="store_true", help="Fail instead of keeping cached records if upstream fetch returns 0 rows.")
    args = parser.parse_args()

    api_key = args.api_key.strip() or os.environ.get("DATA_GOV_IN_API_KEY", "").strip()
    settings = Settings(data_gov_in_api_key=api_key) if api_key else Settings(_env_file=ROOT_BACKEND.parent / ".env")
    payload = asyncio.run(
        sync_official_snapshot(
            settings=settings,
            output_path=args.output,
            state=args.state.strip() or None,
            lookback_days=args.lookback_days,
            window_days=args.window_days,
            require_live=args.require_live,
        )
    )
    print(f"Synced {payload['record_count']} records ({payload['state']}) -> {args.output} (synced_at={payload['synced_at']})")

    if args.upload_gcs:
        gcs_uri = args.upload_gcs.strip()
        if gcs_uri.startswith("gs://") and "/" in gcs_uri[5:]:
            bucket, obj_name = gcs_uri[5:].split("/", 1)
            token = os.environ.get("GCS_ACCESS_TOKEN", "").strip()
            if not token:
                try:
                    token = subprocess.check_output(["gcloud", "auth", "print-access-token"], text=True).strip()
                except (OSError, subprocess.CalledProcessError):
                    token = ""
            if token:
                upload_resp = httpx.post(
                    f"https://storage.googleapis.com/upload/storage/v1/b/{bucket}/o",
                    params={"uploadType": "media", "name": obj_name},
                    content=args.output.read_bytes(),
                    headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
                    timeout=120.0,
                )
                upload_resp.raise_for_status()
                print(f"Uploaded snapshot to {gcs_uri} ({upload_resp.json().get('size')} bytes)")
                return 0
        subprocess.run(["gcloud", "storage", "cp", str(args.output), gcs_uri], check=True)
        print(f"Uploaded snapshot to {gcs_uri}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
