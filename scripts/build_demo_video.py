import json
import subprocess
import urllib.request
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
WORK = ROOT / "tmp" / "demo-video"
OUT = ROOT / "output" / "video" / "bol-kisan-demo.mp4"
TTS_URL = "https://bol-kisan.onrender.com/api/tts"

SEGMENTS = [
    (
        ROOT / "docs/screenshots/bol-kisan-mobile-welcome.png",
        "Bol Kisan is a voice-first web prototype for one practical farmer decision: which of two mandis may leave more money after a sample transport cost. The yellow ribbon is deliberate. These are prototype sample prices, not live market data. There is no login, and speech is optional. A farmer can always use the sample question or enter details manually.",
    ),
    (
        ROOT / "docs/screenshots/bol-kisan-review.png",
        "The input becomes a structured review. Here the farmer can inspect the transcript and correct the crop, quantity, unit, first mandi, or second mandi. Bol Kisan supports automatic transcript-based language switching and manual selection across twenty-three Indian speech-recognition locales. The interface itself currently ships in English, Hindi, and Marathi, and every field remains editable before any calculation.",
    ),
    (
        ROOT / "docs/screenshots/bol-kisan-confirmation.png",
        "No recommendation happens silently. The app reads back the important details and requires explicit confirmation. If anything is wrong, Correct details returns to the form. Start again clears the journey. This extra step is intentional because crop, quantity, unit, and mandi choice all change the result.",
    ),
    (
        ROOT / "docs/screenshots/bol-kisan-result.png",
        "After confirmation, the comparison exposes the arithmetic. For ten quintals of onion, Akola has sample gross proceeds of twelve thousand rupees and a sample transport cost of five hundred, leaving an estimated net of eleven thousand five hundred. Washim has sample gross proceeds of thirteen thousand five hundred and transport of one thousand, leaving twelve thousand five hundred. Washim is higher by one thousand rupees. Fees, loading, quality deductions, wastage, and storage are explicitly excluded.",
    ),
    (
        ROOT / "tmp/pdfs/bol-kisan-08.png",
        "The release gate is reproducible: thirteen backend tests, twenty-three frontend tests, and eleven deterministic browser scenarios. Coverage includes cold starts, keyboard navigation, an accessibility scan, all speech locale choices, denied microphone permission, and responsive layouts from three hundred and twenty pixels through landscape and tablet. The app also starts without a Cartesia key; enhanced Cartesia voices are optional.",
    ),
    (
        ROOT / "tmp/pdfs/bol-kisan-10.png",
        "The prototype is public on GitHub and deployed on Render. The next step is field validation on real Android devices with regional speakers, followed by evaluation of a permitted live-price source. Today, Bol Kisan makes one honest promise: show a clear, reviewable sample comparison before the farmer travels.",
    ),
]


def run(*args):
    subprocess.run(args, check=True)


def duration(path):
    result = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", str(path)],
        check=True,
        capture_output=True,
        text=True,
    )
    return float(result.stdout.strip())


def tts(text, target):
    body = json.dumps({"text": text, "language": "en-IN", "voice_id": None}).encode()
    request = urllib.request.Request(TTS_URL, data=body, headers={"Content-Type": "application/json"}, method="POST")
    with urllib.request.urlopen(request, timeout=120) as response:
        if response.status != 200:
            raise RuntimeError(f"TTS returned {response.status}")
        target.write_bytes(response.read())


def build():
    WORK.mkdir(parents=True, exist_ok=True)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    pdf = ROOT / "output/pdf/bol-kisan-pitch-deck.pdf"
    run("pdftoppm", "-f", "8", "-l", "8", "-singlefile", "-png", "-r", "90", str(pdf), str(ROOT / "tmp/pdfs/bol-kisan-08"))
    run("pdftoppm", "-f", "10", "-l", "10", "-singlefile", "-png", "-r", "90", str(pdf), str(ROOT / "tmp/pdfs/bol-kisan-10"))

    segment_files = []
    for index, (image, narration) in enumerate(SEGMENTS, start=1):
        audio = WORK / f"segment-{index:02}.wav"
        video = WORK / f"segment-{index:02}.mp4"
        tts(narration, audio)
        seconds = duration(audio) + 0.15
        run(
            "ffmpeg", "-y", "-loglevel", "error", "-loop", "1", "-i", str(image), "-i", str(audio),
            "-filter_complex", "[0:v]scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2:color=0xF7F1E4,format=yuv420p[v]",
            "-map", "[v]", "-map", "1:a", "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-r", "30",
            "-c:a", "aac", "-b:a", "160k", "-t", f"{seconds:.3f}", "-shortest", str(video),
        )
        segment_files.append(video)

    manifest = WORK / "segments.txt"
    manifest.write_text("".join(f"file '{path.as_posix()}'\n" for path in segment_files))
    combined = WORK / "combined.mp4"
    run("ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", str(manifest), "-c", "copy", str(combined))
    run(
        "ffmpeg", "-y", "-loglevel", "error", "-i", str(combined), "-c:v", "copy",
        "-af", "loudnorm=I=-16:TP=-1.5:LRA=11", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", str(OUT),
    )
    print(f"{OUT}\nDuration: {duration(OUT):.2f} seconds")


if __name__ == "__main__":
    build()
