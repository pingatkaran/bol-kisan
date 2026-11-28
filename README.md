# Bol Kisan

Bol Kisan is a voice-first web prototype for comparing the estimated net proceeds from selling a crop at two mandis. A farmer can speak or enter a crop, quantity, unit, and two markets, review the recognized details, confirm them, and receive the arithmetic in text and speech.

All prices and transport costs are fixed demonstration records. The application does not fetch current mandi prices and must not be used as a live market-price source.

![Bol Kisan welcome screen](docs/screenshots/bol-kisan-welcome.png)

## What works

- English, Hindi, and Marathi interface copy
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
```

Then complete the manual checklist in [docs/testing.md](docs/testing.md).

## Voice behavior

Chrome and other Chromium-based browsers may expose browser speech recognition. Availability and language accuracy depend on the browser, operating system, installed voices, device, and connection. Microphone access starts only after the microphone button is pressed. The app does not upload or persist recordings or transcripts.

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

## Deploy to Render

The root `render.yaml` defines two Docker web services:

- `bol-kisan-api` builds `backend/Dockerfile` and exposes `/health`.
- `bol-kisan-web` builds `frontend/Dockerfile` and proxies API traffic over Render's private network.

Deployment steps:

1. Create an empty GitHub repository and push this project to its default branch.
2. In Render, select **New → Blueprint**, connect GitHub, and choose the repository. Render detects the root `render.yaml`.
3. During Blueprint creation, enter `CARTESIA_API_KEY` for `bol-kisan-api`. It is optional for the core demo but required for the enhanced voice catalog and audio.
4. Apply the Blueprint. It creates `bol-kisan-api` and `bol-kisan-web` as Docker web services and connects the frontend to the API over Render's private network.
5. Wait until the API `/health` and frontend `/healthz` checks pass, then open the public `bol-kisan-web` URL.
6. Test one sample comparison, all three UI languages, voice playback, microphone permission, and the mobile layout on the deployed HTTPS URL.

No Docker registry or manual image upload is required: Render builds both Dockerfiles from the GitHub repository. Render supplies `PORT` to each service, and both containers bind to it. Keep the API key only in the API service's secret environment variables; never add it to GitHub or the frontend service.

Free Render web services can spin down after inactivity. The first request after a pause can take longer while a service starts.

## Repository map

```text
backend/       FastAPI schemas, comparison service, fixtures, tests, Dockerfile
frontend/      React interface, speech adapters, parser, tests, Nginx container
docs/          Architecture, limitations, manual testing, and demo script
compose.yaml   Local two-service runtime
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
