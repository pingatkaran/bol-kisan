# Bol Kisan — Expanded Agentic AI Implementation Plan

## Voice-first farm companion for India | Round 2 working prototype

**Document purpose:** This is the implementation specification for an agentic coding tool. Build the actual working application, tests, documentation, and submission assets—not merely a mockup or another plan.

**Product format:** A responsive **web application / Progressive Web App-style experience**, optimized first for Android mobile browsers. It is not a native Android APK in this round. The same web app must also work on a laptop for development and recording the demo.

**Core outcome:** A farmer can speak a request to compare two mandis, confirm the crop, quantity, unit, and market names, and hear/see which option has the better estimated net proceeds after transport costs.

**Submission constraints:** Public GitHub repository; `docker compose up --build` works without API keys or a pre-existing `.env`; `.env.example` is included; public or unlisted YouTube demo no longer than 3 minutes; pitch deck PDF no more than 30 pages and 10 MB. A live deployment is optional. Do not commit secrets.

---

# 1. Product decision and scope

## 1.1 Product statement

Build **Bol Kisan**, a voice-first farm companion designed for small and marginal farmers in India who may prefer speaking over typing and may use a shared, low-cost Android phone in a field or mandi.

The prototype should make one useful task easy:

> “Where should I sell my crop? Compare the likely proceeds at two mandis after estimated transport costs.”

This is a prototype of the interaction and decision logic, not a live commodity-price service. Every screen and spoken answer must make the sample-data status unmistakable.

## 1.2 Primary user journey

1. Farmer opens the app without an account.
2. Farmer chooses Marathi, Hindi, or English.
3. Farmer taps one large microphone button and speaks a request.
4. App displays the recognized transcript, where browser speech recognition is supported.
5. App extracts crop, quantity, unit, and two mandi names. If a field is missing or uncertain, it asks one short follow-up question.
6. App repeats all critical details and asks for confirmation.
7. Farmer explicitly confirms or corrects the details.
8. Backend compares the two markets using seeded demonstration records.
9. App displays the arithmetic and speaks a short explanation.
10. Farmer can repeat the answer, compare again, or start over.

## 1.3 In-scope for this submission

- Responsive web app with mobile-first layout.
- Marathi, Hindi, and English UI/voice selection, with honest support labels.
- Browser speech-to-text where supported, with manual/sample fallback.
- Deterministic parsing for the small set of demo utterances.
- One-question-at-a-time clarification.
- Explicit confirmation before calculation.
- A tested, deterministic mandi net-proceeds calculator.
- Clearly labelled local demonstration data.
- Browser text-to-speech as the no-key default.
- Optional server-side Cartesia TTS adapter, only if configured.
- FastAPI backend, React/TypeScript frontend, Docker Compose.
- Automated backend tests and basic frontend tests.
- `.env.example`, `.gitignore`, README, architecture diagram, known limitations.
- Demo recording plan and pitch deck outline.

## 1.4 Explicitly out of scope

Do not build or imply that the prototype has:

- Live Agmarknet, e-NAM, or other live mandi-price integration.
- Live weather or forecast integrations.
- Actual farmer profiles, accounts, authentication, or personal history.
- Real phone callbacks, IVR, WhatsApp messaging, SMS, or push notifications.
- Payments, loans, insurance, or financial transactions.
- Production crop-disease diagnosis, pesticide dosage, or high-stakes agronomic advice.
- Verified government-scheme eligibility or application submission.
- Guaranteed sale prices, buyer matching, or guaranteed income.
- A native Android/iOS application.
- A production database or cloud-dependent core calculation.

Keep these as roadmap items, not fake or simulated integrations presented as real.

## 1.5 Product success definition

The prototype is successful when a reviewer can clone the public repository, run `docker compose up --build` without secrets, open the web app, complete the core comparison flow on a supported browser, understand the result, and clearly see/hear that prices are sample data.

---

# 2. Technology stack and architecture

## 2.1 Required stack

| Layer | Choice | Responsibility |
|---|---|---|
| Web frontend | React + TypeScript + Vite | Responsive user interface and voice interaction |
| Styling | CSS modules or plain CSS with design tokens | Lightweight, accessible, predictable styling |
| Backend API | Python + FastAPI | Validation, comparison logic, health check, optional TTS |
| Validation | Pydantic | Request/response schemas and input validation |
| Demo data | Version-controlled JSON | Explicitly fictional mandi/crop prices and transport estimates |
| Tests | Pytest for backend; Vitest/React Testing Library for frontend where practical | Logic, state, and UI regression tests |
| Speech-to-text | Browser Web Speech API behind an adapter | No-key speech recognition where available |
| Default speech output | Browser `speechSynthesis` | No-key spoken responses |
| Optional enhanced TTS | Cartesia through backend-only adapter | Optional configured audio generation |
| Local runtime | Docker Compose | Reproducible frontend/backend startup |
| Optional hosting | Render or another compatible service | Public demo if needed, not required for local operation |
| Source control | Git + public GitHub repository | Reviewable implementation and submission |

Do not add a database, state-management library, LLM provider, analytics service, or UI framework unless there is a concrete need. Keep the prototype small and easy to run.

## 2.2 Application format: web app, not native Android

Build a responsive mobile-first web app. It should feel app-like when opened in Chrome on an Android phone, but it is still a web application served by the frontend container.

Requirements:
- Work at 360px mobile width and scale cleanly to tablet/desktop.
- Keep the primary action reachable with one thumb.
- Use semantic HTML and accessible controls.
- Do not require installation or account creation.
- Do not describe it as a native Android app or APK.
- A PWA manifest/service worker is optional; do not let PWA work delay the core workflow.
- If adding installability, label it as a web app install experience, not a native app.

## 2.3 High-level architecture

```text
Farmer / Reviewer
      |
      v
Mobile-first React + TypeScript web app
  - Language selection
  - Browser speech recognition adapter
  - Conversation state machine
  - Transcript + confirmation UI
  - Result card + browser TTS
      |
      | HTTP JSON requests
      v
FastAPI backend
  - Pydantic validation
  - Demo data repository
  - Deterministic mandi calculator
  - Health/config status
  - Optional Cartesia TTS adapter
      |
      +--> Version-controlled demo JSON
      |
      +--> Optional Cartesia service (server-side key only)
```

The core comparison must work locally without an internet connection to an external provider. The web app and API must be able to communicate within Docker Compose.

## 2.4 Repository structure

Use a clear structure similar to this; adjust only when there is a documented reason:

```text
bol-kisan/
├── frontend/
│   ├── src/
│   │   ├── app/
│   │   ├── components/
│   │   ├── features/
│   │   │   └── mandi-comparison/
│   │   ├── hooks/
│   │   ├── services/
│   │   ├── styles/
│   │   ├── types/
│   │   └── main.tsx
│   ├── public/
│   ├── Dockerfile
│   ├── package.json
│   └── vite.config.ts
├── backend/
│   ├── app/
│   │   ├── api/
│   │   ├── core/
│   │   ├── data/
│   │   ├── schemas/
│   │   ├── services/
│   │   └── main.py
│   ├── tests/
│   ├── Dockerfile
│   └── requirements.txt
├── docs/
│   ├── architecture.md
│   ├── demo-script.md
│   └── limitations.md
├── .env.example
├── .gitignore
├── compose.yaml
├── README.md
└── LICENSE
```

Do not create empty placeholder modules that pretend to implement functionality. Keep only files that are used.

## 2.5 Service boundaries

Frontend responsibilities:
- Request microphone access only after a deliberate user tap.
- Manage the conversation state machine.
- Show transcript and extracted fields.
- Ask clarification questions.
- Require explicit confirmation.
- Call backend comparison endpoint only after confirmation.
- Speak the result and show the result card.
- Explain browser/provider limitations.

Backend responsibilities:
- Validate crop, quantity, unit, and mandi identifiers.
- Load demo data.
- Perform deterministic arithmetic.
- Return structured results with units, data-status metadata, and explanatory notes.
- Provide health/config status without disclosing secrets.
- Optionally proxy TTS to Cartesia without exposing the key.

Never put the comparison formula only in the UI. The backend must be the source of truth for arithmetic.

---

# 3. User, environment, and design principles

## 3.1 Target user

The initial user is a small or marginal farmer who may use a shared or low-cost Android phone, have limited time and bandwidth, prefer speech, and speak Marathi, Hindi, English, or a mix of languages. Do not assume that all farmers have the same literacy, dialect, connectivity, or device capabilities.

## 3.2 Design principles

- Voice-first, but never voice-only: provide visible transcript and tap alternatives.
- Ask one question at a time.
- Use short, plain sentences; avoid technical market jargon unless explained.
- Use large tap targets (aim for at least 44–48 CSS pixels).
- High contrast and sunlight-friendly typography.
- Do not rely on color alone to indicate success, error, or recommendation.
- Make the microphone, listening, processing, confirmation, and speaking states explicit.
- Show when the microphone is active and how to stop.
- Do not silently infer or invent crop, quantity, unit, mandi, or transport values.
- Do not treat silence, timeout, unclear speech, or recognition failure as consent.
- Repeat consequential facts before calculating.
- Make demo-data warnings persistent and readable.
- Do not request OTPs, PINs, Aadhaar, bank details, or unnecessary personal data.
- Avoid dark-patterns, forced sign-in, and excessive permissions.
- If speech recognition fails twice, offer a safe retry or sample/demo path instead of guessing.

## 3.3 Main screen content

The landing screen should show:
1. Bol Kisan logo/wordmark and a simple one-line purpose.
2. Persistent badge/banner: **Prototype — sample mandi prices, not live prices**.
3. Language selector: Marathi / हिंदी / English.
4. One large primary action: **Speak to compare mandis**.
5. A secondary action: **Try sample question**.
6. A brief note that browser microphone/speech support varies.
7. No sign-in, account setup, dashboard clutter, or unrelated features.

## 3.4 Visual direction

Use a calm, practical, agriculture-relevant design. Do not create a generic AI dashboard. Use:
- Warm light background, dark readable text, restrained green accent.
- Simple iconography and clear labels.
- A single-column mobile flow.
- A result comparison card with the two mandis side by side on wide screens and stacked vertically on mobile.
- Consistent spacing, typography, focus states, and button behavior.
- No fake graphs, fake live tickers, or fabricated status indicators.
- No decorative animations that slow down or obscure the voice flow.

Do not copy a third-party brand’s visual identity. Keep the UI lightweight and readable on low-end devices.

---

# 4. Detailed conversation state machine

Represent the flow with an explicit typed state machine. Do not use a collection of loosely related booleans that can lead to contradictory states.

Suggested states:

```text
WELCOME
  -> LISTENING
  -> TRANSCRIPT_REVIEW
  -> CLARIFYING
  -> AWAITING_CONFIRMATION
  -> COMPARING
  -> RESULT
  -> WELCOME (new comparison)

Any state may transition to ERROR_RECOVERY where appropriate.
```

## 4.1 Welcome

Display the language selector and primary Speak action. On first use, say a short welcome line in the selected language when speech output is available.

Example English line:
“Namaste. Tell me your crop, how much you plan to sell, and the two mandis you want to compare.”

Do not autoplay audio before a user gesture if the browser blocks it.

## 4.2 Listening

- Start listening only after the user taps Speak.
- Request microphone permission at that moment, not at page load.
- Display an obvious listening indicator and Stop/Cancel control.
- Handle denied permission, unavailable microphone, unsupported API, empty transcript, interruption, and timeout.
- Stop recognition when a final transcript is received or the user cancels.
- Prevent duplicate submissions if the browser fires multiple recognition events.
- Do not leave the microphone active after navigating to another state.

## 4.3 Transcript review and extraction

Extract the following fields:
- `crop`
- `quantity`
- `quantity_unit`
- `mandi_a`
- `mandi_b`
- `language`
- `missing_fields`
- `uncertain_fields`
- `transcript`
- `parser_method`

Use a deterministic parser for the small, documented set of demo utterances. No LLM/API key should be needed for the main flow. Use an adapter interface so a future parser can replace it without changing UI behavior.

Rules:
- Normalize whitespace and common number words for supported demo phrases.
- Accept quantity only when parsed unambiguously.
- Do not silently assume quintals; ask or explicitly state the unit assumption and require confirmation.
- Resolve mandi names only against known demo-data identifiers/aliases.
- If a crop or mandi is unsupported, explain it and suggest a supported sample option.
- Keep the raw transcript visible so the user can correct a recognition mistake.
- Do not claim broad language understanding from a few hard-coded examples.

## 4.4 Clarification

Ask for only the first missing or uncertain field. Examples:
- “Which crop are you selling?”
- “How many quintals?”
- “Which two mandis should I compare?”
- “I heard ten quintals. Is the unit quintals?”

Keep the current confirmed fields visible so the user does not need to repeat everything. If the parser cannot safely recover a field, allow tapping a short list of demo choices as a fallback.

## 4.5 Explicit confirmation

Repeat the full request before calculation:

“I heard onion, 10 quintals, comparing Akola and Washim. Is that correct?”

Show editable/correctable field chips or a simple correction flow. Provide:
- **Yes, compare**
- **No, correct details**
- **Start again**

Only an explicit Yes tap or a recognized, unambiguous affirmative response can advance. Silence, “maybe,” unrelated speech, empty transcript, or timeout must not advance. On “No,” return to clarification/correction and repeat confirmation after the change.

## 4.6 Comparing

Show a short processing state. Call the backend only after the user has confirmed all required fields. Disable duplicate submit actions while the request is in flight. If the API fails, preserve the user’s confirmed input and offer Retry.

## 4.7 Result

Display and speak:
- Crop and quantity.
- Both mandi names.
- Price per unit and the selected price basis.
- Gross proceeds for the full quantity.
- Estimated transport cost and its basis.
- Estimated net proceeds for each mandi.
- Net difference.
- Recommendation and reason.
- Data status: **DEMO DATA — NOT LIVE**.
- Dataset timestamp/version and any limitations.

Example spoken response:
“For your 10 quintals of onion, Washim has the higher estimated net amount in this demo. After the sample transport estimate, Washim is ₹1,000 higher for the full lot. These are sample values, not current market prices. Check current prices and transport charges before deciding.”

The spoken amount must match the visible calculation. Do not use a hard-coded spoken amount.

## 4.8 Recovery and repeat

Controls:
- Repeat answer.
- Compare another crop/quantity/mandi pair.
- Start over.

After two recognition failures, explain that speech recognition is unavailable or unclear and offer the sample path. Do not endlessly retry or pretend a failed recording succeeded.

---

# 5. Mandi data model and calculation rules

## 5.1 Demo data policy

All initial data must be explicitly fictional or illustrative. It must never be labelled as current or official. Put the disclaimer in the UI, API response, README, demo video, and pitch deck.

Include metadata such as:
- `dataset_status: "demo"`
- `is_live: false`
- `dataset_version`
- `generated_at` or a fixed illustrative timestamp
- `price_basis`
- `notes`

Do not use the current date as a false “market update” timestamp. The timestamp should identify when the demo dataset was prepared, not imply live market freshness.

## 5.2 Example dataset

Seed a tiny, easy-to-understand dataset. Example only:

| Crop | Mandi | Demo modal price | Estimated transport per lot |
|---|---|---:|---:|
| Onion | Akola | ₹1,200/quintal | ₹500 |
| Onion | Washim | ₹1,350/quintal | ₹1,000 |

For a quantity of 10 quintals:
- Akola gross = 10 × ₹1,200 = ₹12,000
- Akola net estimate = ₹12,000 − ₹500 = ₹11,500
- Washim gross = 10 × ₹1,350 = ₹13,500
- Washim net estimate = ₹13,500 − ₹1,000 = ₹12,500
- Difference = ₹12,500 − ₹11,500 = ₹1,000
- Recommendation = Washim, because its estimated net is higher in this demo

These figures are illustrative test fixtures, not current market data or a claim about actual mandi prices.

## 5.3 Units and formula

For this prototype, support one canonical mass unit: quintal. If the user says kg, either implement a tested conversion (1 quintal = 100 kg) or ask the user to convert to quintals. Do not mix units silently.

Let:
- `quantity_quintals` be the confirmed quantity.
- `price_per_quintal` be the demo modal price.
- `transport_cost_per_lot` be the illustrative total cost for the whole stated lot.

Then:
- `gross_proceeds = quantity_quintals × price_per_quintal`
- `estimated_net_proceeds = gross_proceeds − transport_cost_per_lot`
- `net_difference = abs(net_a − net_b)`

The recommendation is based only on estimated net proceeds. If the net values are equal, say there is no estimated net advantage in the sample and avoid inventing a winner.

## 5.4 Input validation

- Quantity must be a finite number greater than zero.
- Apply a sensible demo maximum and explain it when exceeded.
- Reject unsupported units rather than silently coercing them.
- Validate crop and mandi IDs against the dataset.
- Do not accept arbitrary client-supplied prices or transport costs.
- Keep money calculations in integer paise or decimal-safe arithmetic; avoid floating-point rounding errors in currency.
- Format displayed currency as INR using a consistent locale.
- Clearly distinguish cost per lot from cost per quintal.

## 5.5 Future live-data boundary

Do not add a live price integration in the MVP. In a future iteration, use a verified, permitted source, retain source and fetch timestamp per record, show geographic/commodity coverage and freshness, and handle unavailable/stale data. Never silently fall back from live data to demo data without a visible label change.

---

# 6. API specification

Use versioned, documented JSON endpoints. Keep API contracts typed and predictable.

## 6.1 Required endpoints

### `GET /health`

Returns service status and non-sensitive configuration flags.

Example:
```json
{
  "status": "ok",
  "app": "bol-kisan-api",
  "demo_data_available": true,
  "optional_tts_configured": false
}
```

Do not return secret values, environment dumps, or full exception details.

### `GET /api/demo-data`

Returns supported demo crops, mandi identifiers/aliases, demo prices, transport estimates, dataset status, and disclaimer. This endpoint is for UI choices and transparency, not a claim of live prices.

### `POST /api/compare`

Request example:
```json
{
  "crop_id": "onion",
  "quantity": 10,
  "quantity_unit": "quintal",
  "mandi_a_id": "akola",
  "mandi_b_id": "washim",
  "confirmed_by_user": true
}
```

The backend must reject the request if `confirmed_by_user` is false or missing. This is not a security boundary against a malicious client; it is a workflow invariant that prevents accidental calculation in the prototype.

Response example:
```json
{
  "data_status": "demo",
  "is_live": false,
  "dataset_version": "demo-v1",
  "crop": {"id": "onion", "label": "Onion"},
  "quantity": {"value": 10, "unit": "quintal"},
  "results": [
    {
      "mandi_id": "akola",
      "mandi_name": "Akola",
      "price_per_quintal_inr": 1200,
      "gross_proceeds_inr": 12000,
      "transport_cost_per_lot_inr": 500,
      "estimated_net_proceeds_inr": 11500
    },
    {
      "mandi_id": "washim",
      "mandi_name": "Washim",
      "price_per_quintal_inr": 1350,
      "gross_proceeds_inr": 13500,
      "transport_cost_per_lot_inr": 1000,
      "estimated_net_proceeds_inr": 12500
    }
  ],
  "recommended_mandi_id": "washim",
  "net_difference_inr": 1000,
  "disclaimer": "Illustrative demo data only; not live market prices."
}
```

The actual response may use a cleaner schema, but frontend and backend must share one documented contract. Do not duplicate calculation logic in frontend code.

### `POST /api/tts` (optional)

Only expose this when the Cartesia adapter is implemented. Accept text and language, enforce a maximum text length, call the provider server-side, and return audio or a controlled error. If not configured, frontend should use browser speech synthesis instead. Do not make this endpoint necessary for the demo.

## 6.2 API behavior

- Return appropriate 4xx responses for invalid user inputs.
- Return safe 5xx responses for unexpected errors.
- Do not leak stack traces or credentials in public responses.
- Add a request timeout to optional external TTS calls.
- Keep API payloads small.
- Enable CORS only for the frontend origin(s) required by local/dev/deployment setup; do not use unrestricted wildcard origins in a production deployment with credentials.
- Document endpoints in FastAPI OpenAPI docs.
- Keep all demo results deterministic.

---

# 7. Voice architecture and optional Cartesia

## 7.1 Provider interfaces

Create provider adapters so the product flow is not tightly coupled to one speech vendor.

Suggested conceptual interfaces:
- `SpeechRecognitionProvider`: start, stop, supported languages, status/error callbacks.
- `SpeechSynthesisProvider`: speak, stop, availability, supported language indicator.
- `TTSProvider` backend interface: `is_configured()` and `synthesize(text, language)`.

The browser STT and browser TTS are the no-key defaults. The sample fallback must remain usable when speech recognition is unavailable.

## 7.2 Speech-to-text

- Use browser Web Speech API behind a wrapper.
- Set recognition language based on the selected UI language only where the browser supports it.
- Make clear that support depends on browser, OS, language, connection, and device.
- Do not claim dialect-level reliability without field testing.
- Do not store voice recordings or transcripts on a server by default.
- Do not upload microphone audio to a third party without a clear disclosure and deliberate action.
- Handle interim and final results without duplicate processing.
- Test Chrome/Android where available and a desktop browser. Document unsupported combinations.

## 7.3 Text-to-speech

- Use browser `speechSynthesis` as the default.
- Select a suitable available voice for the chosen language where possible; if none is available, use a readable on-screen answer and explain speech output limitations.
- Provide Stop and Repeat controls.
- Prevent overlapping speech.
- Never speak an unvalidated result before the backend response has arrived.
- Spoken numbers and displayed values must match.
- Do not rely on audio alone for disclaimers or error messages.

## 7.4 Optional Cartesia

Cartesia is an optional enhancement, not a prerequisite.

- Read current official Cartesia documentation before implementing the adapter.
- Keep API key and provider calls on the backend.
- Keep model ID, voice ID, and API version configurable as required.
- Do not assume one voice supports Marathi, Hindi, and English equally.
- Use a timeout and safe fallback to browser TTS.
- Show a generic configuration state (configured/not configured) without revealing values.
- Never log API keys or provider authorization headers.
- Test both unconfigured and configured/error paths.
- If Cartesia is not actually active, label the app as using browser speech synthesis.

---

# 8. Frontend UX and implementation requirements

## 8.1 Core components

Build reusable components with clear responsibilities:
- `AppShell`
- `LanguageSelector`
- `DemoDataBanner`
- `VoiceInputButton`
- `ListeningIndicator`
- `TranscriptPanel`
- `FieldConfirmation`
- `ClarificationPrompt`
- `ComparisonLoadingState`
- `MandiResultCard`
- `ErrorMessage`
- `SpeechPlaybackControls`
- `FooterLimitations`

Do not over-componentize every line of text. Keep state logic separate from visual components.

## 8.2 State and API handling

- Use TypeScript types for every API request/response.
- Keep conversation logic in a dedicated hook/reducer or state-machine module.
- Do not keep multiple competing sources of truth for the confirmed request.
- Preserve confirmed inputs when a backend request fails.
- Disable the Compare action while a request is in flight.
- Abort or ignore stale requests if the user starts over during a pending request.
- Display understandable error messages and a Retry button where appropriate.
- Do not render raw backend stack traces.

## 8.3 Mobile-first responsive behavior

- At 360px width, all core controls fit without horizontal scrolling.
- Use a single-column result card on narrow screens.
- Buttons and microphone control remain easy to tap.
- Keep the main action visible without requiring a long scroll.
- Do not use tiny grey disclaimer text; the demo-data warning must be legible.
- Test on desktop and narrow mobile emulation.
- Optimize images and avoid unnecessary large dependencies.

## 8.4 Accessibility

- Use semantic headings, buttons, labels, and live regions.
- Ensure keyboard operation and visible focus states.
- Provide `aria-label` or accessible names for icon-only buttons.
- Announce meaningful state changes to screen readers without repeatedly announcing the entire page.
- Do not convey state through color alone.
- Respect reduced-motion preferences.
- Use readable font sizes and sufficient contrast.
- Make text transcripts available even when audio output fails.

## 8.5 Offline and network behavior

The initial app can be served locally through Docker and should not depend on external AI APIs for its core calculation. If the backend becomes unavailable:
- Preserve the current confirmed form data.
- Show a clear retry action.
- Do not fabricate a result from a failed request.
- Do not describe the app as fully offline unless offline behavior is actually implemented and tested.
A PWA/offline cache can be a later enhancement; do not let it block the submission.

---

# 9. Backend design and calculation service

## 9.1 Service modules

Suggested responsibilities:
- `schemas/`: Pydantic request/response models.
- `services/comparison.py`: deterministic calculation and recommendation.
- `data/demo_mandis.json`: seed data with explicit demo metadata.
- `services/tts.py`: provider interface and optional Cartesia adapter.
- `api/routes.py`: HTTP endpoints.
- `core/config.py`: environment parsing and safe defaults.

Keep the comparison service independent from HTTP request handling so it can be unit-tested directly.

## 9.2 Deterministic behavior

Same valid input and same dataset version must produce the same output. No random prices, random recommendations, or generated values. If data is missing for either requested mandi/crop pair, return a clear unavailable response; do not interpolate or invent a price.

## 9.3 Financial wording

Use “estimated net proceeds in this demo” rather than “profit” unless all relevant costs are included. The current calculation deducts only the listed transport estimate; it does not include commissions, loading/unloading, wastage, quality deductions, market fees, or other costs unless the dataset explicitly includes them. The UI should state that limitation.

---

# 10. Security, privacy, and trust

- No user account or personal profile is required.
- Do not ask for sensitive identity or financial data.
- Do not persist transcripts by default.
- Avoid logging full transcripts; if debugging logs are needed, make them development-only and document them.
- Do not send speech or personal information to external services without clear disclosure.
- Keep provider keys in backend environment variables only.
- Never put a secret in a `VITE_*` variable, frontend bundle, Git history, screenshot, demo recording, or public issue.
- Add `.env`, `.env.*` (except `.env.example`), build outputs, virtual environments, `node_modules`, and local test artifacts to `.gitignore`.
- Run a secret scan before public release.
- Do not expose environment variables through health endpoints.
- Use pinned or bounded dependency versions where practical.
- Do not claim the prototype is production-ready, government-approved, or affiliated with an official agricultural agency.
- Include a clear disclaimer that market decisions should be checked against current prices and actual transport charges.

---

# 11. Environment and Docker setup

## 11.1 Required files

Include:
- `compose.yaml`
- `frontend/Dockerfile`
- `backend/Dockerfile`
- `.env.example`
- `.gitignore`
- README with exact commands

Example `.env.example` (adapt names to implementation):

```dotenv
# Optional Cartesia integration; leave empty for the no-key demo.
CARTESIA_API_KEY=
CARTESIA_MODEL_ID=
CARTESIA_VOICE_ID=
CARTESIA_API_VERSION=

# Local service configuration
BACKEND_PORT=8000
FRONTEND_PORT=5173
VITE_API_BASE_URL=http://localhost:8000
```

Never include a real API key in the example.

## 11.2 Docker requirements

- `docker compose up --build` starts the frontend and backend without `.env`.
- Use health checks where useful and avoid brittle startup ordering.
- Frontend calls the backend through a configurable API base URL appropriate to the browser environment.
- Container-to-container hostnames must not be confused with browser-accessible hostnames. Document how the frontend reaches the API in local development and in a deployed environment.
- Do not assume that `localhost` inside the frontend container means the user's browser or the backend container.
- Expose only necessary ports.
- Log concise startup status without secret values.
- Document a clean shutdown command.

## 11.3 README must include

- What Bol Kisan does and what it does not do.
- Screenshots or a short GIF of the actual working app.
- Architecture diagram.
- Tech stack and design decisions.
- Prerequisites.
- Exact run commands.
- How to run tests.
- How to use the demo flow.
- How to enable optional Cartesia.
- Known browser speech limitations.
- Demo-data disclaimer and calculation limitations.
- Deployment steps, if deployed.
- License and contribution notes.
- Confirmation that no key is needed for the default demo.

---

# 12. Error handling and recovery

Implement and test:
- Microphone permission denied.
- Microphone unavailable.
- Browser does not support speech recognition.
- No speech detected.
- Speech recognition interrupted.
- Recognition returns partial, duplicate, or empty results.
- Transcript is unclear.
- Crop, quantity, unit, or mandi missing.
- Unsupported crop or mandi.
- Invalid quantity or unit.
- User says No or changes a field.
- User remains silent or gives ambiguous confirmation.
- User starts over while a request is pending.
- Backend unavailable or returns invalid data.
- Comparison data missing.
- Cartesia absent, invalid, rate-limited, timed out, or unavailable.
- Browser speech synthesis unavailable or selected-language voice missing.

Recovery behavior:
- Use plain-language explanations.
- Preserve user input when possible.
- Offer retry, correction, sample interaction, or restart.
- Do not silently switch to a different crop, quantity, or market.
- Do not present stale or fabricated values as current.
- Do not expose secrets or stack traces.

---

# 13. Testing strategy

Automated tests are required. A polished UI without tested calculation logic is not sufficient.

## 13.1 Backend unit tests

- Correct gross proceeds.
- Correct transport deduction.
- Correct estimated net proceeds.
- Correct net difference.
- Recommendation is based on net proceeds, not highest price.
- Equal net outcomes do not falsely claim a winner.
- Quantity must be finite and greater than zero.
- Unit handling is explicit and tested.
- Unsupported crop/mandi returns a safe unavailable response.
- Demo status and disclaimer are always present.
- Unconfirmed comparison requests are rejected.
- Optional TTS missing does not break health or comparison endpoints.
- Provider failures do not leak credentials.
- Currency arithmetic does not introduce rounding errors.

## 13.2 Frontend tests

At minimum test:
- Welcome screen and demo-data banner render.
- State transitions follow the allowed order.
- Missing fields trigger clarification.
- Confirmation is required before the compare call.
- “No” does not trigger calculation.
- Empty transcript cannot advance the flow.
- Result card displays values from API response.
- Spoken response is generated from the result rather than hard-coded numbers.
- Backend failure preserves inputs and offers retry.
- Restart resets state.
- Unsupported speech-recognition path exposes the sample fallback.

Mock browser speech APIs in automated tests. Then perform manual tests in a real browser because mocked APIs do not prove microphone compatibility.

## 13.3 End-to-end manual tests

- Fresh clone, no `.env`: `docker compose up --build`.
- Open the app on a desktop browser.
- Open the app at narrow mobile width.
- Test supported-browser speech recognition with the sample utterance.
- Test unsupported/denied microphone fallback.
- Complete a valid comparison.
- Change one field after saying No.
- Confirm the recommendation changes correctly when demo inputs change.
- Repeat the answer and start another comparison.
- Verify that no live-data claim appears.
- Verify no key is present in browser source, network payloads, logs, or Git.
- Test Cartesia both absent and configured if the adapter is implemented.

## 13.4 Quality gates

Before declaring completion:
- Run backend tests and frontend tests.
- Run lint/type-check/build commands.
- Fix errors or document genuinely unresolved issues.
- Run the Docker stack from a clean checkout.
- Check browser console and backend logs.
- Run a secret scan.
- Record exactly which tests were run and their actual outcomes.

Never say “all tests passed” unless they were actually executed.

---

# 14. Agentic AI coding instructions and phased build

The coding agent must inspect the existing repository before editing, preserve useful existing work, and implement the smallest reliable solution. Do not rewrite working files unnecessarily.

## Execution sequence and phase evidence

The core sequence is 0 → 1 → 2 → 3 → 4 → 6 → 7. Phase 5 is optional and can follow Phase 4 independently of mobile and accessibility testing. Draft documentation and the demo outline as soon as the workflow is settled. Capture screenshots and video after the release candidate passes Phase 6.

| Phase | Deliverable | Evidence to record |
|---|---|---|
| 0 · Baseline | Repository inventory, scope, file-level build plan, and tool/device availability | Existing run and test results where available, open decisions, and candidate desktop and Android test setup |
| 1 · Local foundation | Frontend, API health route, and no-key Compose startup | Clean startup and page-to-API connectivity, including the intended phone access path |
| 2 · Compare API | Versioned demo fixture and validated comparison contract | Golden case of 10 quintals of onion with ₹11,500 net in Akola and ₹12,500 in Washim, plus tie, invalid quantity, duplicate mandi, and unconfirmed cases |
| 3 · Complete manual journey | Typed and sample entry, correction, confirmation, and result | Full journey with speech disabled, plus checks that changes invalidate confirmation and restart prevents stale results from appearing |
| 4 · Voice journey | Browser speech adapters and localized prompts | Real-browser run with permission granted, denied, and unavailable speech. Record browser, device, language, and whether input and output were each verified |
| 5 · Optional provider | Server-side Cartesia with browser fallback, if selected | No-key regression check and provider success or failure evidence when configuration is available |
| 6 · Release candidate | Mobile layout, accessible controls, recovery, and privacy checks | 360px layout, keyboard navigation, mic and playback stop behavior, retry after API failure, and visible and spoken demo labels |
| 7 · Reviewer handoff | Reproducible release, README, video, and pitch deck | Fresh checkout with no environment file, exact test results, release commit used for recording, and asset limit checks |

Resolve the unit policy, quantity limits, rounding rules, and localized fixture labels by Phase 2 so the API, UI, and spoken answer use the same contract. In Phase 0, identify a secure browser origin for phone microphone testing. Verify that setup early in Phase 1 to surface trust or connectivity problems before voice integration.

## Implementation status — 29 November 2026

| Phase | Status | Evidence / remaining gate |
|---|---|---|
| 0 · Baseline | Complete | Repository inspected, scope resolved, and file-level implementation completed. |
| 1 · Local foundation | Complete | React and FastAPI services run through Docker Compose; health checks and frontend-to-API proxy pass. |
| 2 · Compare API | Complete | Versioned demo data, deterministic net-proceeds calculation, validation, and golden/tie/error tests pass. |
| 3 · Manual journey | Complete | Sample and typed entry, clarification, correction, confirmation, result, retry, and restart paths are implemented and tested. |
| 4 · Browser voice | Complete for engineering release | Recognition and browser speech adapters, permission/error states, stale-session cancellation, stop controls, automatic detection, and all 23 Indian STT locale options are implemented. Chrome automation verifies speech state transitions and recovery; a physical Android regional-speaker run remains post-release field validation. |
| 5 · Cartesia | Complete | Server-side key handling, live TTS, browser fallback, locale-aware defaults, and the complete dynamic India-native voice catalog are verified. The live catalog currently returns 114 voices across 11 language groups. |
| 6 · Release candidate | Complete | Keyboard-only flow, focus management, associated validation errors, automated WCAG scan, reduced motion, responsive layouts from 320px through tablet, stale voice protection, lint, 23 frontend tests, and production build pass. Manual physical-device screen-reader evidence remains post-release validation. |
| 7 · Reviewer handoff | Complete | Public GitHub and Render deployment exist; actual screenshots, a 149-second narrated MP4, a 10-page 292 KB pitch deck PDF, reproducible build scripts, dated verification report, clean no-key startup evidence, production dependency audit, and Gitleaks history scan are complete. YouTube upload requires the channel owner's action. |

**Coverage summary:** 8 of 8 engineering and reviewer-handoff phases have met their release gates. Physical Android microphone/TalkBack trials, regional-speaker validation, and YouTube publication are external post-release actions and are not claimed as completed field evidence.

## Follow-on phases after Round 2

1. **Field usability research.** Work with consenting speakers in a proposed pilot geography. Measure independent task completion, correction and fallback rates by language and device, and whether users understand the price disclaimer. Include shared-phone users and women farmers in recruitment.
2. **Live mandi comparison.** Validate data access and market coverage, define freshness and missing-data behavior, and verify real transport estimates before a field pilot. Check whether farmers can distinguish a market record from an actual sale offer.
3. **Channel and support trials.** Evaluate WhatsApp, missed call, or IVR one channel at a time against access, consent, operating cost, and availability of human follow-up. Compare completion against the web baseline.
4. **Additional advisory and FPO workflows.** Evaluate schemes, weather-linked guidance, crop first checks, reminders, and collective selling as separate proposals. Set evidence and partner requirements per workflow before assigning implementation milestones.

## Phase 0 — Repository inspection and plan

1. List files and inspect existing code/configuration.
2. Identify the existing framework, package manager, and current run commands.
3. Note what already works and what is missing.
4. Propose a short file-level plan before major changes.
5. Do not delete or overwrite existing user work without a reason.

**Gate:** Report the repository state and planned changes.

## Phase 1 — Runnable application skeleton

1. Set up React + TypeScript + Vite frontend if no suitable frontend exists.
2. Set up FastAPI backend if no suitable backend exists.
3. Add Dockerfiles, Compose, `.env.example`, `.gitignore`, and README skeleton.
4. Add a health endpoint.
5. Build a landing screen with the persistent demo warning.
6. Verify the stack starts without a `.env` or provider key.

**Gate:** `docker compose up --build` works and the page loads.

## Phase 2 — Dataset and deterministic comparison

1. Add the demo data with clear metadata.
2. Implement request/response schemas.
3. Implement calculation and validation.
4. Add `/api/demo-data` and `/api/compare`.
5. Write backend tests before polishing the UI.
6. Confirm that the recommendation uses net proceeds.

**Gate:** API tests pass and results are deterministic.

## Phase 3 — Conversation state machine and typed fallback

1. Add the typed conversation state machine.
2. Add transcript review and extraction.
3. Add one-question-at-a-time clarification.
4. Add confirmation/correction.
5. Add a sample-input fallback that does not pretend to be speech recognition.
6. Complete the flow with typed/sample input before connecting microphone APIs.

**Gate:** The entire business flow works even without browser speech recognition.

## Phase 4 — Browser speech and spoken output

1. Wrap Web Speech API in a provider adapter.
2. Implement microphone permission, listening, stop, error, and retry states.
3. Add browser speech synthesis.
4. Make spoken response use the API result values.
5. Add language selection and honest support messaging.
6. Test on actual browsers/devices.

**Gate:** One supported browser completes the full voice flow; fallback remains usable.

## Phase 5 — Optional Cartesia

1. Read current official Cartesia documentation.
2. Implement the adapter server-side only.
3. Add configuration detection and timeout handling.
4. Fall back to browser speech synthesis on missing config/failure.
5. Test with no key and, if a key is available, a configured environment.
6. Do not block other work waiting for a key.

**Gate:** The no-key path still works. Do not claim Cartesia is active unless verified.

## Phase 6 — UX, accessibility, and resilience

1. Refine mobile layout and tap targets.
2. Add loading, empty, error, and retry states.
3. Verify keyboard and screen-reader basics.
4. Ensure the demo-data warning is prominent.
5. Remove dead code, placeholder controls, and misleading UI.
6. Run frontend tests, lint, type checks, and build.

**Gate:** The interface is clear and usable at narrow mobile widths.

## Phase 7 — Release and submission assets

1. Complete README and architecture documentation.
2. Add screenshots of the actual running app.
3. Verify clean Docker startup.
4. Run tests and a secret scan.
5. Prepare a 2–3 minute demo video using the real app.
6. Prepare a concise pitch deck PDF within submission limits.
7. Verify public repository access and remove accidental credentials.
8. If deployed, test the HTTPS URL in a fresh browser session.

**Gate:** A reviewer can reproduce the demo from the repository without keys.

## Required phase report

At the end of each phase, report:
- Files changed.
- Commands run.
- Test commands and actual results.
- Browser/device tested.
- Remaining defects and limitations.
- Whether the phase gate is met.
- Next phase.

Do not silently move past a failed gate. Fix it or clearly report why it remains unresolved.

---

# 15. Acceptance criteria and definition of done

## Must-have acceptance criteria

- App loads without login.
- Mobile-first responsive UI is usable at 360px width.
- Demo-data warning is visible before and after comparison.
- Main flow works without external API keys.
- User can select language.
- Speech input works on at least one tested supported browser.
- Unsupported speech path remains usable through the sample/typed fallback.
- Crop, quantity, unit, and both mandis are shown for confirmation.
- No calculation happens before explicit confirmation.
- Net proceeds and difference are correct.
- Recommendation is based on net proceeds.
- Spoken and visual results match.
- Missing data is handled safely.
- User can retry, correct, repeat, and restart.
- Backend and frontend automated tests run.
- Docker startup works from a clean checkout without `.env`.
- README documents the actual behavior and limitations.
- No secrets are committed.
- Demo video and pitch deck follow submission limits.

## Nice-to-have, only after must-haves

- PWA installability.
- Additional crops/mandis in the demo dataset.
- Better regional voice selection.
- Optional Cartesia TTS.
- Public deployment.
- Additional visual polish.

## Definition of done

The project is complete only when a reviewer can clone the public repository, run `docker compose up --build`, open the web app, complete the core flow, see the calculation and demo disclaimer, and understand which capabilities are real, optional, simulated, or future work.

---

# 16. Three-minute demo video plan

Record the actual running application. Keep the video at or below 3 minutes.

1. **0:00–0:20 — Problem:** A farmer needs to compare mandi price and transport costs.
2. **0:20–0:40 — Product:** Show Bol Kisan on a mobile-sized screen and point out the sample-data warning.
3. **0:40–1:15 — Speak:** Choose language and speak: “Compare onion, ten quintals, Akola and Washim.”
4. **1:15–1:40 — Confirm:** Show transcript, extracted details, and explicit confirmation.
5. **1:40–2:15 — Result:** Show the actual calculation, recommendation, and spoken result.
6. **2:15–2:35 — Recovery:** Demonstrate a correction/No path or speech-unavailable fallback.
7. **2:35–3:00 — Build quality:** Show the repository and `docker compose up --build`; explain no key is required.

Do not fabricate live API calls. Do not show sample prices as current market prices. Do not record a UI mockup and claim it is the working application.

---

# 17. Pitch deck outline

Prepare an 8–10 slide PDF, under 30 pages and 10 MB:

1. **Bol Kisan:** one-line product idea.
2. **Problem:** farmers need accessible, timely decision support and must account for travel costs.
3. **Target user:** small/marginal farmers, initial pilot geography and language scope.
4. **Solution:** voice-first mandi comparison and confirmation workflow.
5. **Working prototype:** actual screenshots and a short workflow.
6. **Impact hypothesis:** what the prototype aims to improve; separate proposed targets from measured results.
7. **Technical architecture:** web app, FastAPI, speech APIs, demo data, optional TTS.
8. **Trust and safety:** demo-data limits, no false live claims, explicit confirmation, future human escalation.
9. **Go-to-market hypothesis:** FPOs, KVK demonstrations, mandi touchpoints, and village-level sharing, subject to partner validation.
10. **Pilot plan and next steps:** proposed metrics, data partnerships, and milestones.

Use the uploaded Bol Kisan source documents for problem framing, target users, risks, impact framing, and proposed launch channels. Where external facts or market-size figures are used, cite dated credible sources. Do not invent traction, pilots, users, partnerships, revenue, or measured impact. Label every forecast and target as proposed.

---

# 18. Future roadmap — not part of the Round 2 acceptance gate

Only after the core prototype is reliable:

1. Replace illustrative prices with a verified, permitted data source.
2. Show source, last-updated time, coverage, and stale/unavailable status.
3. Add more crops, mandis, and transport estimation based on validated inputs.
4. Conduct consent-based speech tests with real speakers and dialects.
5. Evaluate voice notes, IVR, or missed-call access only after confirming provider availability and cost.
6. Add verified weather data and carefully bounded agricultural guidance.
7. Add government-scheme information from official sources.
8. Create human escalation to a KVK/agronomist only with a real partner and defined response expectations.
9. Explore farmer-approved memory and opt-in alerts.
10. Explore collective selling and FPO workflows.
11. Consider a native Android app only after the web prototype and field research validate the workflow.

Every new feature must preserve source attribution, freshness metadata, explicit confirmation for consequential values, privacy, and safe fallback.

---

# 19. Final non-negotiable instructions to the coding agent

**Build the working web application, not only a plan, design, or mockup.**

Before declaring the work finished:

1. Inspect the repository before making changes.
2. Implement the core journey in the specified stack unless the existing repository has a compelling, documented reason to differ.
3. Run `docker compose up --build` from a clean checkout with no `.env`.
4. Run backend and frontend tests, lint/type checks, and production builds.
5. Test the full journey in a real browser.
6. Test the unsupported-microphone fallback.
7. Verify that visible and spoken results use the same returned calculation.
8. Verify the sample-data disclaimer is visible and spoken.
9. Check for secrets in the repository and frontend bundle.
10. Update README with exact commands and actual limitations.
11. Provide a final implementation report distinguishing completed, tested, optional, simulated, and not implemented features.

Do not broaden scope until the single voice-first mandi-comparison flow is reliable.

# 20. Source alignment and controlled extensions

This section reconciles the implementation plan with the accompanying Bol Kisan source documents. The source documents describe the broader product vision and submission framing; they do not override the Round 2 prototype scope above or authorize implementation of every future feature they mention.

## 20.1 Broader product vision captured for later phases

The source materials describe Bol Kisan as a dialect-first farm companion that may eventually support missed-call callbacks, WhatsApp voice notes, a small web or Android experience, mandi decisions, weather-linked spray/wait guidance, crop-disease first checks, scheme deadlines, memory, proactive alerts, human escalation, and FPO collective-selling workflows.

These are product-direction inputs, not Round 2 acceptance criteria. The current build remains a mobile-first web prototype for one deterministic mandi comparison flow. Do not represent the broader vision as implemented, tested, live, or available in the prototype.

## 20.2 Controlled MVP extensions

The following additions should be incorporated where they improve trust and extensibility without expanding the core build materially:

- **Dialect-ready interfaces:** Keep language and speech-provider interfaces extensible for Bhojpuri, Marathi, Telugu, Hindi, and mixed-language input, but only claim support for languages actually tested in the browser and parser. Do not claim dialect recognition from a few example utterances.
- **Human escalation boundary:** Add a documented future interface and UI copy for “I’m not sure” or “connect to a human,” especially for high-stakes agronomy, insurance, or scheme questions. A real callback, IVR, KVK, or agronomist integration is out of scope unless separately approved and implemented.
- **Shared-phone and inclusive use:** Avoid account assumptions and keep the flow usable by a family member on a shared phone. Treat women farmers and other household decision-makers as first-class users in the research and future pilot plan; do not add profiles or persistent memory to the MVP without consent design.
- **Source and freshness metadata:** Preserve a response shape that can later carry source, fetched-at time, geographic coverage, and stale/unavailable status. For the current demo, use fixed illustrative dataset metadata and never imply that it came from Agmarknet, IMD, or another live source.
- **Trust language:** The UI, spoken response, README, demo script, and pitch materials must say that Bol Kisan never needs an OTP, PIN, Aadhaar number, bank details, or other sensitive information for this prototype. Do not add collection of such data.
- **Impact instrumentation design only:** Document proposed pilot measures such as repeat use, recognition failures by language, human escalations, acted-on selling decisions, and harm incidents. Do not add analytics, farmer tracking, or claims of impact without an approved privacy design and real pilot data.

## 20.3 Explicitly deferred channels and capabilities

The following remain roadmap items and must not appear as working features, simulated integrations, or implied commitments in the Round 2 demo:

- Missed-call callback, IVR, feature-phone access, WhatsApp voice-note delivery, SMS alerts, and outbound notifications.
- Live mandi, weather, crop-disease, scheme, or insurance data; source-specific claims; or real-time price freshness.
- Crop-disease diagnosis, pesticide or spray doses, weather-linked agronomic recommendations, and scheme eligibility decisions.
- Farmer memory, farm profiles, proactive alerts, shared household profiles, and opt-in notification scheduling.
- FPO buyer quotes, collective selling, commissions, monetization, partner onboarding, and paid pilot claims.
- Native Android packaging or a claim that the web app is an Android app.

If any deferred item is later requested, update the plan first with its data source, consent/privacy model, safety review, human fallback, test plan, and revised acceptance criteria before implementation begins.

## 20.4 Evidence and claim discipline for submission assets

The submission draft and impact document contain dated statistics, vendor claims, proposed pilot reach, proposed targets, and research-based framing. When reusing them:

- Cite the original dated source for external facts and keep the access date where relevant.
- Label first-year reach, active-use targets, FPO counts, revenue ideas, and other forecasts as proposals or hypotheses, never results.
- Do not claim pilots, users, partnerships, measured income improvement, recognition accuracy, or harm-free operation until they are actually observed and documented.
- Keep sample prices and sample conversations clearly illustrative and separate from live-market claims.
- Use screenshots and video of the actual working prototype only; do not use the broader concept narrative to imply unsupported channels or features.

## 20.5 Revised planning gate

Before starting any implementation phase, check the requested change against this boundary:

1. Does it directly support the single confirmed mandi-comparison journey?
2. Can it work without external keys or live data in the default demo?
3. Can it be explained honestly in the UI and submission materials?
4. Does it preserve explicit confirmation, safe fallback, and visible demo-data status?
5. If it is a future capability, has the plan been extended with its source, safety, privacy, human-escalation, and acceptance requirements first?

If the answer to the fifth question is yes, stop at a plan update and wait for explicit authorization before building that capability.
