from pathlib import Path
import subprocess
import sys


ROOT = Path(__file__).resolve().parents[1]
MJS_SCRIPT = ROOT / "scripts" / "build_pitch_deck.mjs"


def build() -> None:
    subprocess.run(["node", str(MJS_SCRIPT)], check=True, cwd=str(ROOT))


if __name__ == "__main__":
    try:
        build()
    except subprocess.CalledProcessError as exc:
        sys.exit(exc.returncode)
