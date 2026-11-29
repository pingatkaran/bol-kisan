# Release Verification Report

**Date:** 29 November 2026

**Release:** `v1.0.1`

**Deployment:** <https://bol-kisan.onrender.com>

**Test host:** macOS, Apple Silicon

**Browser automation:** Google Chrome via Playwright, production Vite build

## Gate decision

The engineering and reviewer-handoff gates pass. The application, tests, screenshots, narrated demo, PDF deck, Docker configuration, deployment configuration, and release documentation are complete. A physical Android microphone trial with regional speakers and a manual screen-reader session remain field-validation work; they are not represented as completed research.

## Commands and actual results

| Check | Command | Result |
|---|---|---|
| Backend | `backend/.venv/bin/python -m pytest -q` | 15 passed; one upstream Starlette deprecation warning |
| Frontend | `npm test -- --reporter=dot` | 25 passed across 5 files |
| Lint | `npm run lint` | Passed |
| Production build | `npm run build` | Passed; 35 modules transformed |
| Browser E2E | `npm run test:e2e -- --reporter=line` | 12 passed |
| Production dependency audit | `npm audit --omit=dev` | 0 vulnerabilities |
| Secret history scan | `gitleaks git . --redact` | 5 commits scanned; no leaks found |
| PDF validation | `pdfinfo output/pdf/bol-kisan-pitch-deck.pdf` | 10 pages; 960 x 540; about 292 KB |
| Video validation | `ffprobe output/video/bol-kisan-demo.mp4` | 149.43 seconds; 1280 x 720; H.264/AAC; about 3.9 MB |

## Browser evidence

The deterministic Chrome suite verifies:

- 23 Indian speech-recognition locale options plus automatic mode.
- Automatic transcript-language switching without mislabelling English UI copy for screen readers.
- Keyboard-only sample journey with focus moved to each new workflow heading.
- Empty-form error focus, `aria-invalid`, and associated visible error text.
- WCAG 2 A/AA automated scan on the completed result.
- Permission-denied microphone recovery with the manual path preserved.
- Delayed startup recovery representative of a Render cold start.
- No horizontal overflow at 320 x 568, 390 x 844, 667 x 375 landscape, and 768 x 1024.
- Actual mobile screenshots for welcome, review, confirmation, and result.

Unit tests additionally verify that stale speech-recognition events cannot overwrite a newer state, an old utterance cannot end a newer one, and enhanced-audio failure cannot leave the interface permanently speaking.

The voice recovery suite also verifies that a browser transcript is retained when Chrome ends without marking it final, browser error categories are preserved, and a no-speech result focuses the language selector with an immediate retry action.

The official data adapter is configured on Render, but the first deployed upstream query returned HTTP 502 and therefore did not enter the recommendation flow. The adapter was corrected to use the data.gov.in keyword filter syntax; it must be rechecked after deployment before official prices are enabled in the user journey.

## Clean startup evidence

A clean exported source tree with no `.env` was built through Docker Compose. Both containers became healthy, the frontend loaded, and `/health` reported `optional_tts_configured: false`. The core comparison therefore does not depend on Cartesia or another external provider.

## Release limitations

- Browser speech recognition still depends on browser, device, network, and regional pronunciation.
- Physical Android microphone and TalkBack/VoiceOver evidence requires a real device/user session and remains a field-validation task.
- The data is version-controlled demonstration data, not live mandi prices.
- UI translation is English, Hindi, and Marathi. Speech-recognition locale choices cover India's 22 scheduled languages plus Indian English.
- The generated video is ready for a public or unlisted upload; uploading to a personal YouTube channel requires the channel owner's action or explicit authorization.

## Phase result

Phases 0 through 7 are complete for the engineering release and reviewer handoff. The remaining real-device and regional-speaker checks are explicitly tracked as post-release field validation rather than silently claimed.
