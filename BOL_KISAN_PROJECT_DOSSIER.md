# Bol Kisan — Complete Project Dossier

**Project:** Bol Kisan, a voice-first mandi comparison assistant for Indian farmers  
**Repository:** [github.com/pingatkaran/bol-kisan](https://github.com/pingatkaran/bol-kisan)  
**Live deployment:** [bol-kisan.onrender.com](https://bol-kisan.onrender.com)  
**Document date:** 29 November 2026  
**Documented commit:** `ec5fe3d`

This is the single project-level reference for the product idea, scope, architecture, implementation plan, current status, deployment, evidence, limitations, and handoff materials. The original expanded implementation plan is preserved in [Bol_Kisan_Agentic_AI_Implementation_Plan.md](Bol_Kisan_Agentic_AI_Implementation_Plan.md).

## 1. Product summary

Bol Kisan helps a farmer compare the estimated net proceeds from selling a crop at two mandis. The farmer can speak or type a request, review the recognized crop, quantity, unit, and markets, explicitly confirm the details, and receive an explanation of the arithmetic in text and speech.

The product is a responsive web application / PWA-style prototype optimized for Android browsers. It is not a native Android app. The core comparison is deterministic and safe to run without external services.

### Core user journey

1. Choose a UI language or use automatic mode.
2. Tap the microphone, speak, or use the sample/manual fallback.
3. Review the recognized transcript and extracted fields.
4. Correct missing or uncertain details.
5. Explicitly confirm the crop, quantity, unit, and two mandis.
6. Compare estimated gross and net proceeds.
7. Hear or read the recommendation, repeat it, compare again, or start over.

### Product boundaries

The demonstration mode is not a live price service. The live mode is an opt-in preview of official daily wholesale records from the Government of India data.gov.in / AGMARKNET dataset; it is not a guaranteed executable sale price or real-time quote. Transport remains an estimate, and the application does not claim to include every cost or market condition.

## 2. Current capabilities

- English, Hindi, and Marathi interface copy.
- Browser speech recognition with all 22 scheduled Indian languages plus Indian English as selectable STT locales.
- Automatic-mode fallback to the browser/device locale before transcription, followed by script detection when a transcript is returned.
- Continuous/interim microphone handling, retry states, permission/error messaging, and manual/sample fallback.
- Deterministic parsing for the supported prototype utterances.
- Explicit review and confirmation before calculation.
- Demo and Live data-mode selector.
- Onion, cotton, and tomato fixtures for Akola, Washim, and Amravati.
- Quintal input plus tested kilogram conversion.
- FastAPI validation and comparison service.
- Browser speech synthesis with repeat/stop controls.
- Optional server-side Cartesia TTS and dynamic India-native voice catalog.
- Optional official daily mandi-price adapter through data.gov.in.
- Responsive layout, keyboard focus styles, reduced-motion support, and readable result cards.
- Docker Compose local runtime and Render Blueprint deployment.
- Backend, frontend, browser E2E, accessibility, security-scan, PDF, and demo-video evidence.

## 3. Modes and data model

### Demo mode

Demo mode is deterministic and requires no API key. Its versioned records live in `backend/app/data/demo_mandis.json`. The record date identifies when the fixture was prepared; it must not be interpreted as price freshness.

Calculation:

```text
gross proceeds = quantity in quintals × price per quintal
estimated net proceeds = gross proceeds − estimated transport for the full lot
```

The estimate excludes market fees, commission, loading, unloading, quality deductions, wastage, storage, taxes, and other negotiated costs.

### Live mode

Live mode calls the official data adapter for daily wholesale records. The resource is `9ef84268-d588-465a-a308-a864a43d0070`, published through [data.gov.in APIs](https://www.data.gov.in/apis). The adapter returns state, district, market, commodity, variety, grade, arrival date, minimum price, modal price, maximum price, source attribution, and a stale-data flag.

The current UI uses curated mandi identifiers for the prototype comparison journey. The adapter can query official market records, but a complete searchable all-India market directory and production-grade market matching are future work. Live records are daily reports, not a promise that a farmer can transact at the displayed modal price.

### Data freshness and safety

- No user account, database, transcript persistence, or recording upload.
- Missing, stale, malformed, or unavailable official data must be surfaced as unavailable rather than silently presented as current.
- The demo calculation remains the reliable no-key fallback.
- Provider and government API keys are server-side only and must never be placed in `VITE_` variables or committed.

## 4. Technology stack

| Layer | Technology | Responsibility |
|---|---|---|
| Frontend | React, TypeScript, Vite | Mobile-first interface and state flow |
| Styling | CSS | Responsive layout, focus states, reduced motion |
| Browser STT | Web Speech API | Microphone transcription where supported |
| Browser TTS | SpeechSynthesis API | No-key spoken output and fallback |
| Optional TTS | Cartesia API | Server-side generated audio |
| Backend | Python, FastAPI, Pydantic | Validation, comparison API, adapters |
| Testing | Pytest, Vitest, Testing Library, Playwright | Unit, integration, E2E, accessibility |
| Runtime | Docker, Docker Compose | Reproducible local development |
| Hosting | Render Docker web service | Public single-origin deployment |
| Data | JSON fixtures + data.gov.in adapter | Demo records and official daily preview |

## 5. Architecture and data flow

```text
Browser
  ├─ Web Speech API (optional microphone STT)
  ├─ React parser/review/confirmation state
  ├─ Browser SpeechSynthesis (default TTS)
  └─ /api/compare, /api/tts, /api/voices, /api/market-prices
          │
          ▼
FastAPI
  ├─ request/response schemas
  ├─ comparison service
  ├─ demo fixture repository
  ├─ official data.gov.in market adapter
  └─ optional Cartesia adapter
          │
          ├─ local JSON fixtures
          ├─ data.gov.in / AGMARKNET (optional key)
          └─ Cartesia (optional key)
```

The frontend owns interaction state and confirmation. The backend owns validated calculations and external-service access. Secrets never reach the browser.

## 6. API contract

- `GET /health` — service status and boolean configuration indicators.
- `GET /api/demo-data` — available demonstration crops and mandis.
- `POST /api/compare` — validates crop, quantity, unit, two market IDs, confirmation, and `data_mode` (`demo` or `live`); returns comparison arithmetic and recommendation.
- `POST /api/tts` — optional Cartesia audio generation; browser TTS remains the fallback.
- `GET /api/voices` — cached provider voice catalog grouped by supported language.
- `GET /api/market-prices?state=...&commodity=...&market=...` — official daily price preview and source metadata.

The comparison request must include `confirmed_by_user: true`. This is an intentional safety boundary: no recommendation is calculated before the user reviews and confirms critical fields.

## 7. Implementation phases and status

### Phase 0 — Product baseline and evidence inventory — Complete

Converted the supplied product brief, impact material, prototype prompt, and implementation plan into an executable scope. Defined the voice-first journey, demo constraints, accessibility expectations, and submission requirements.

### Phase 1 — Repository and runtime foundation — Complete

Created the React/Vite frontend, FastAPI backend, typed contracts, Docker Compose runtime, production Dockerfile, Render Blueprint, environment template, and repository documentation.

### Phase 2 — Comparison engine and demo data — Complete

Implemented crop/quantity/unit/market validation, kg-to-quintal conversion, gross/net arithmetic, transport estimates, tie handling, deterministic fixtures, and backend tests.

### Phase 3 — Guided user journey — Complete

Implemented input, transcript/review, clarification, explicit confirmation, result, repeat, reset, keyboard flow, mobile layout, and visible sample-data labeling.

### Phase 4 — Browser voice and Indian language coverage — Engineering complete

Implemented Web Speech API recognition, interim/continuous handling, microphone permission/error recovery, language selection, automatic-mode locale behavior, script detection, browser TTS fallback, all 23 Indian STT locale options, and tests. Physical Android microphone and TalkBack validation remains an external device check.

### Phase 5 — Cartesia voice integration — Complete as optional enhancement

Implemented server-side Cartesia TTS, cached voice discovery, locale-aware defaults, India-native voice grouping, and browser fallback. Cartesia is used for speech output only; browser Web Speech remains the STT path. Never expose the API key to the frontend.

### Phase 6 — Official data preview and Demo/Live separation — Complete for prototype

Added the data.gov.in / AGMARKNET adapter, official source metadata, stale-data behavior, market-name normalization, and the UI selector that clearly separates deterministic Demo from opt-in Live data. A full all-India market directory and production-grade market identity matching remain roadmap items.

### Phase 7 — Release candidate, deployment, and handoff — Complete

Validated Docker and Render configuration, automated tests, accessibility checks, security scanning, screenshots, pitch deck PDF, and narrated demo video. External handoff items are real-device testing, final reviewer sign-off, and any YouTube upload/distribution step.

## 8. Repository map

```text
backend/
  app/main.py                         FastAPI application and static serving
  app/api/routes.py                   API routes
  app/core/config.py                  environment configuration
  app/schemas/comparison.py           request/response models
  app/services/comparison.py          comparison and calculation logic
  app/services/market_data.py         demo and official data adapters
  app/services/tts.py                 Cartesia integration and voice catalog
  app/data/demo_mandis.json           deterministic demo fixture
  tests/test_api.py                   backend tests
frontend/
  src/App.tsx                         main product journey
  src/i18n.ts                         interface translations
  src/speechLanguages.ts              23 Indian STT locale options
  src/hooks/useSpeechRecognition.ts   microphone recognition lifecycle
  src/hooks/useSpeechSynthesis.ts     spoken output lifecycle
  src/services/api.ts                 backend client
  e2e/release.spec.ts                 browser release checks
docs/                                 architecture, testing, limitations, demo script
output/pdf/                           generated pitch deck
output/video/                         generated demo video
scripts/                              reproducible deck/video builders
Dockerfile                            production single-image build
compose.yaml                          local development stack
render.yaml                           Render Blueprint
README.md                             quick-start project documentation
```

## 9. Local development and deployment

### Docker

```bash
docker compose up --build
```

Open `http://localhost:4173`; API docs are at `http://localhost:8000/docs`. Stop with `docker compose down`.

### Source development

```bash
cd backend && python3 -m venv .venv
.venv/bin/pip install -r requirements-dev.txt
.venv/bin/uvicorn app.main:app --reload --port 8000

cd frontend
npm install
npm run dev
```

### Render

1. Connect the GitHub repository in Render and create a Blueprint from the root `render.yaml`.
2. Enter `CARTESIA_API_KEY` only as a Render secret if enhanced TTS is required.
3. Enter `DATA_GOV_IN_API_KEY` only as a Render secret if Live official-price preview is required.
4. Apply the Blueprint and wait for `/health` to pass.
5. Verify Demo mode, Live mode, speech playback, microphone permission, language selection, and mobile layout on the HTTPS URL.

Render builds the root Dockerfile; no registry or manual image upload is required. Render supplies the `PORT` environment variable. Free services can sleep after inactivity, so the first request may be slower.

## 10. Environment variables

See [.env.example](.env.example). The important variables are:

```dotenv
CARTESIA_API_KEY=
CARTESIA_MODEL_ID=sonic-3.6
CARTESIA_API_VERSION=2026-08-14
CARTESIA_VOICE_ID=
DATA_GOV_IN_API_KEY=
DATA_GOV_IN_RESOURCE_ID=9ef84268-d588-465a-a308-a864a43d0070
```

The actual keys supplied during setup are intentionally not documented here. Because credentials were shared during development, rotate them if they were exposed outside the intended secret stores.

## 11. Testing and release evidence

The project includes:

- Backend Pytest coverage for health, validation, demo comparison, conversion, errors, TTS configuration, official-data mapping, and stale behavior.
- Frontend unit tests for speech recognition, speech synthesis, parsing, and key interaction states.
- ESLint and production build checks.
- Playwright release checks for delayed startup, keyboard completion, accessibility, permission denial, automatic language switching, all 23 Indian STT options, and mobile/tablet/landscape layouts.
- Gitleaks scanning with no committed secret findings in the recorded release evidence.
- Generated pitch deck and narrated demo-video artifacts.

Run the main checks:

```bash
cd backend && .venv/bin/pytest -q --cov=app --cov-report=term-missing
cd ../frontend && npm run lint && npm test && npm run build && npm run test:e2e
```

The remaining validation that cannot be fully simulated in CI is a physical Android microphone test, screen-reader pass, and final network/provider behavior from the deployed Render instance.

## 12. Submission and project artifacts

- [Expanded implementation plan](Bol_Kisan_Agentic_AI_Implementation_Plan.md)
- [Pitch deck PDF](output/pdf/bol-kisan-pitch-deck.pdf)
- [Narrated demo video](output/video/bol-kisan-demo.mp4)
- [Architecture notes](docs/architecture.md)
- [Testing evidence](docs/testing.md)
- [Known limitations](docs/limitations.md)
- [Demo script](docs/demo-script.md)
- [Welcome screenshot](docs/screenshots/bol-kisan-welcome.png)
- [Mobile welcome screenshot](docs/screenshots/bol-kisan-mobile-welcome.png)
- [Review screenshot](docs/screenshots/bol-kisan-review.png)
- [Confirmation screenshot](docs/screenshots/bol-kisan-confirmation.png)
- [Result screenshot](docs/screenshots/bol-kisan-result.png)
- [License](LICENSE)

The repository contains one generated pitch-deck PDF. The other supplied source documents were planning inputs; the expanded implementation plan is the one copied into the repository because it is the project’s actionable specification.

## 13. Known limitations and roadmap

1. Browser STT cannot reliably identify a language before transcription; Automatic mode must start with a browser/device locale. Manual selection is the reliable demo path.
2. Speech recognition and voices vary by browser, operating system, device, connectivity, and microphone quality.
3. Live official records are daily reports and may be absent or stale; they do not guarantee a sale price.
4. The current comparison UI uses curated mandi choices. A searchable, normalized, all-India mandi directory is the next data-product increment.
5. Transport estimates are prototype estimates, not route-engine quotes.
6. No authentication, profiles, saved comparisons, offline sync, or production database exists.
7. The current UI copy is concentrated in English, Hindi, and Marathi even though STT locale coverage is broader.
8. Physical Android and assistive-technology validation must be completed before claiming production readiness.

Recommended next build increments are a normalized market directory, district/state-aware market search, transparent transport source, freshness indicators in the result card, real-device test matrix, and a reviewable provider/data observability panel.

## 14. Change history

- `a193782` — release-candidate and submission assets.
- `788f03b` — speech recovery and official price adapter.
- `3366386` — corrected official API filtering.
- `d7057f7` — normalized official mandi names.
- `a411d55` — continuous/interim microphone recognition.
- `6e7a16b` — Demo and Live data modes.
- `ec5fe3d` — refreshed screenshots with data-mode selector.

## 15. Source and policy links

- [Government of India Open Government Data Platform](https://www.data.gov.in/)
- [data.gov.in API catalog](https://www.data.gov.in/apis)
- [AGMARKNET resource used by the adapter](https://www.data.gov.in/resource/9ef84268-d588-465a-a308-a864a43d0070)
- [Cartesia documentation](https://docs.cartesia.ai/)
- [Render Docker deployment documentation](https://render.com/docs/docker)

## 16. Handoff checklist

- [x] Root Dockerfile and Render Blueprint present.
- [x] `.env.example` present and secrets excluded from source control.
- [x] Demo mode works without API keys.
- [x] Live official-price adapter is isolated and clearly labeled.
- [x] Voice fallback exists when browser or Cartesia is unavailable.
- [x] Implementation plan copied into the repository root.
- [x] Pitch deck PDF, demo video, and screenshots linked above.
- [ ] Run final physical Android microphone and TalkBack checks.
- [ ] Rotate any credentials that were shared outside secret stores.
- [ ] Complete final reviewer submission/upload steps.
