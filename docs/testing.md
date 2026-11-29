# Manual Test Checklist

Record the browser, operating system, device or emulator, viewport, and result for each run.

## Clean startup

- Clone into a new directory.
- Confirm that no `.env` exists.
- Run `docker compose up --build`.
- Open `http://localhost:4173` and `http://localhost:8000/health`.
- Confirm that the web app loads and the health response reports optional TTS as false.

## Core journey

- Select each language and verify that all visible workflow text changes.
- Use the sample question.
- Verify onion, 10 quintals, Akola, and Washim before confirming.
- Choose correction and change the quantity. Confirm that no API call occurs before the final confirmation action.
- Complete the golden comparison. Verify Akola net ₹11,500, Washim net ₹12,500, difference ₹1,000, and Washim recommendation.
- Verify that the spoken amount matches the screen.
- Stop and repeat speech output.
- Start another comparison and confirm that the old result disappears.

## Input and recovery

- Submit an incomplete manual form and verify the field message.
- Select the same mandi twice and verify that comparison is blocked.
- Enter 1,000 kg and verify that it is treated as 10 quintals.
- Stop the backend after entering confirmed details. Verify that the error screen preserves the details and offers retry and correction.
- Restart the backend and retry.
- Start a request and immediately choose start again. Verify that a late response does not reopen the result.

## Browser voice

- In a supported Chromium browser, allow microphone access and speak the documented sample phrase.
- Deny microphone access and verify the manual and sample paths remain available.
- Test in a browser without recognition support and verify the visible fallback message.
- Confirm that the microphone stops when recognition ends, the user stops it, or the workflow advances.
- Confirm the selector contains all 22 scheduled Indian languages plus Indian English.
- In automatic mode, speak or inject English, Hindi, Marathi, Tamil, Telugu, Kannada, Malayalam, Gujarati, Bengali, and Punjabi samples; verify the active speech locale changes to the detected language.
- Manually select languages that share Devanagari or Perso-Arabic scripts and verify the recognition locale passed to the browser matches the selection.
- Record recognition errors and corrections by browser, device, and language.

## Enhanced Indian voices

- With `CARTESIA_API_KEY` configured, confirm the voice selector loads and groups every India-native catalog voice by language.
- Leave the selector on automatic and verify English, Hindi, and Marathi each produce audio with their locale-aware default.
- Select one voice manually and verify it is retained for confirmation, result, and repeat playback.
- Make the provider unavailable and verify the visible result remains intact and browser speech is attempted as a fallback.

## Responsive and accessible use

- Test at 360 × 800, 768 × 1024, and desktop width.
- Confirm there is no horizontal scrolling.
- Complete the manual journey with keyboard only.
- Confirm visible focus indicators and meaningful button names.
- Enable reduced motion and verify that pulsing and transitions are effectively removed.
- Confirm the sample-data warning remains visible at welcome and result stages.

## Release checks

- Run backend tests, frontend tests, lint, and production build.
- Run `npm audit --omit=dev` and review production dependency findings.
- Search tracked files and built frontend assets for API keys and known secret prefixes.
- Verify the README commands from a clean checkout.
