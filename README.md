# Bol Kisan

For the complete product history, architecture, implementation phases, data model, deployment notes, test evidence, artifacts, and limitations, see [BOL_KISAN_PROJECT_DOSSIER.md](BOL_KISAN_PROJECT_DOSSIER.md). The preserved expanded implementation specification is [Bol_Kisan_Agentic_AI_Implementation_Plan.md](Bol_Kisan_Agentic_AI_Implementation_Plan.md).

Bol Kisan is a voice-first web prototype for comparing the estimated net proceeds from selling a crop at two mandis. A farmer can speak or enter a crop, quantity, unit, and two markets, review the recognized details, confirm them, and receive the arithmetic in text and speech.

Demo mode uses fixed demonstration records. Optional Live mode previews official daily mandi records from data.gov.in when configured; it is not a real-time or guaranteed sale-price source.

![Bol Kisan mobile welcome screen](docs/screenshots/bol-kisan-mobile-welcome.png)

## What works

- English, Hindi, and Marathi interface copy
- Manual speech-recognition selection for India's 22 scheduled languages plus Indian English, with script detection after the browser returns a transcript
- Browser speech recognition where the browser exposes the Web Speech API
- Manual and sample-question fallbacks
- Deterministic parsing for the documented sample phrases
- Explicit review and confirmation before calculation
- Onion, cotton, and tomato demonstration fixtures for Akola, Washim, and Amravati
- Quintal input and tested kilogram conversion
- FastAPI calculation service with validated request and response schemas
- Browser text-to-speech with stop and repeat controls
- Optional server-side Cartesia endpoint when credentials are configured
- Responsive layout, keyboard focus styles, reduced-motion support, and readable result cards
- Docker Compose for local use and a Render Blueprint for deployment

## Demonstration data

The versioned fixture is in `backend/app/data/demo_mandis.json`. Its date identifies when the fixture was prepared. It does not indicate price freshness.

The calculation is:

```text
gross proceeds = quantity in quintals × sample price per quintal
estimated net proceeds = gross proceeds − sample transport cost for the full lot
```

The estimate excludes market fees, commission, loading, unloading, quality deductions, wastage, and storage. The recommendation uses estimated net proceeds. A tie returns no recommended mandi.

## Run with Docker

Prerequisite: Docker Desktop or another working Docker Engine.

```bash
docker compose up --build
```

Open <http://localhost:4173>. The API documentation is available at <http://localhost:8000/docs>.

No `.env` file or API key is required. Stop the stack with:

```bash
docker compose down
```

## Run for development

Backend:

```bash
cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements-dev.txt
.venv/bin/uvicorn app.main:app --reload --port 8000
```

Frontend in another terminal:

```bash
cd frontend
npm install
npm run dev
```

Open <http://localhost:5173>. Vite proxies `/api` and `/health` to port 8000.

## Test and verify

```bash
cd backend
.venv/bin/pytest -q --cov=app --cov-report=term-missing

cd ../frontend
npm run lint
npm test
npm run build
npm run test:e2e
```

See the dated release evidence and explicitly deferred physical-device checks in [docs/testing.md](docs/testing.md).

The deterministic Playwright suite starts a local production build and covers delayed startup, keyboard-only completion, accessibility scanning, permission denial, automatic language switching, all 23 Indian STT options, and mobile/landscape/tablet layouts. Set `E2E_BASE_URL=https://bol-kisan.onrender.com` to run the same browser checks against the deployed service.

## Voice behavior

Chrome and other Chromium-based browsers may expose browser speech recognition. The language selector includes India's 22 scheduled languages plus Indian English. Automatic mode starts with the device/browser locale, detects distinctive writing systems from the returned transcript, and switches the active speech locale. Languages that share a script, especially Devanagari and Perso-Arabic languages, may require manual selection.

The browser must choose a recognition locale before it can transcribe speech, so automatic mode cannot guarantee pre-transcription language detection. The selector states which browser locale is being used. If recognition fails, the app reports the actual failure category, focuses the language selector, and offers a microphone retry. Selecting the spoken language manually is the most reliable path for a live demonstration.

Availability and language accuracy depend on the browser, operating system, device, and connection. Microphone access starts only after the microphone button is pressed. The app does not upload or persist recordings or transcripts.

Browser speech synthesis is the no-key output. If the selected language voice is unavailable, the visible result remains usable.

## Optional Cartesia

The backend includes `POST /api/tts` and a cached `GET /api/voices` catalog. With a Cartesia key, the app loads every current India-native voice and groups them by language in the voice selector. Copy `.env.example` to `.env` and set:

```dotenv
CARTESIA_API_KEY=
CARTESIA_MODEL_ID=sonic-3.6
CARTESIA_API_VERSION=2026-08-14
```

`CARTESIA_VOICE_ID` is optional. Leave it blank to use the automatic locale-aware defaults (Krishna for Indian English, Sneha for Hindi, and Tanvi for Marathi) and allow the user to choose from the full India-native catalog. The current provider catalog includes Indian English, Hindi, Marathi, Tamil, Telugu, Kannada, Malayalam, Gujarati, Punjabi, Odia, and Urdu voices; the endpoint remains dynamic so newly added voices appear without a code release.

When configured, the frontend requests server-generated audio and falls back to browser speech if the provider fails. The browser path remains available when this configuration is absent. Keys belong only in environment variables. Never use a `VITE_` variable for a provider key.

## Optional official daily mandi prices

The backend includes an opt-in `GET /api/market-prices` adapter for the Government of India AGMARKNET dataset published through data.gov.in resource `9ef84268-d588-465a-a308-a864a43d0070`. It returns source attribution, arrival date, min/modal/max wholesale prices per quintal, and a stale-data flag.

Create a personal API key at data.gov.in and configure:

```dotenv
DATA_GOV_IN_API_KEY=
DATA_GOV_IN_RESOURCE_ID=9ef84268-d588-465a-a308-a864a43d0070
```

Example after configuration:

```text
/api/market-prices?state=Maharashtra&commodity=Onion&market=Akola&market=Washim
```

This source is official daily reported data, not a real-time executable sale price. It is deliberately not used by the recommendation flow until the configured feed is verified for the selected markets, commodity names, freshness, and missing-record behavior. The existing sample calculation remains the safe fallback.

## Deploy to Render

The root `render.yaml` defines one Docker web service. Its multi-stage root `Dockerfile` builds the React frontend, copies it into the FastAPI image, and serves the UI and API from one HTTPS origin. Local Docker Compose intentionally remains split into frontend and backend services for development.

Deployment steps:

1. Create an empty GitHub repository and push this project to its default branch.
2. In Render, select **New → Blueprint**, connect GitHub, and choose the repository. Render detects the root `render.yaml`.
3. During Blueprint creation, enter `CARTESIA_API_KEY` for enhanced voices. Optionally enter your personal `DATA_GOV_IN_API_KEY` to enable the official daily-price preview endpoint.
4. Apply the Blueprint. It builds the root Dockerfile and creates the `bol-kisan` web service.
5. Wait until the `/health` check passes, then open the service's public `.onrender.com` URL.
6. Test one sample comparison, all three UI languages, voice playback, microphone permission, and the mobile layout on the deployed HTTPS URL.

No Docker registry or manual image upload is required: Render builds the root Dockerfile from the GitHub repository. Render supplies `PORT`, and the container binds to it. Keep the API key only in the service's secret environment variables; never add it to GitHub or frontend code.

Free Render web services can spin down after inactivity. The first request after a pause can take longer while a service starts.

Live deployment: <https://bol-kisan.onrender.com>

## Submission assets

- [2 minute 29 second narrated demo](output/video/bol-kisan-demo.mp4)
- [10-page pitch deck PDF](output/pdf/bol-kisan-pitch-deck.pdf)
- [Mobile review screenshot](docs/screenshots/bol-kisan-review.png)
- [Confirmation screenshot](docs/screenshots/bol-kisan-confirmation.png)
- [Result screenshot](docs/screenshots/bol-kisan-result.png)

The video and PDF are reproducible with `python3 scripts/build_demo_video.py` and `scripts/build_pitch_deck.py`. The demo video uses the deployed optional Cartesia endpoint for narration and therefore needs network access; the application itself remains fully usable without that provider.

## Repository map

```text
backend/       FastAPI schemas, comparison service, fixtures, tests, Dockerfile
frontend/      React interface, speech adapters, parser, tests, Nginx container
docs/          Architecture, limitations, manual testing, and demo script
compose.yaml   Local two-service runtime
Dockerfile     Single-service production image for Render
render.yaml    Render Blueprint
```

## Security and privacy

- No account, profile, database, analytics, or transcript storage
- No request for OTP, PIN, Aadhaar number, bank details, or payment information
- Provider secrets remain server-side
- Health responses expose only boolean configuration status
- Errors return controlled messages without environment variables or stack traces

See [docs/limitations.md](docs/limitations.md) before demonstrating or extending the project.

## License

MIT. See [LICENSE](LICENSE).
