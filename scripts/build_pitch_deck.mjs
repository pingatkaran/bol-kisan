import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const require = createRequire(path.join(ROOT, "frontend", "package.json"));
const { chromium } = require("playwright");

const OUT_PDF = path.join(ROOT, "output", "pdf", "bol-kisan-pitch-deck.pdf");
const TMP_SLIDES = path.join(ROOT, "tmp", "pdfs");

function imgDataUri(filename) {
  const filePath = path.join(ROOT, "docs", "screenshots", filename);
  const b64 = fs.readFileSync(filePath).toString("base64");
  return `data:image/png;base64,${b64}`;
}

function buildHtml() {
  const shotDesktop = imgDataUri("bol-kisan-welcome.png");
  const shotWelcome = imgDataUri("bol-kisan-mobile-welcome.png");
  const shotReview = imgDataUri("bol-kisan-review.png");
  const shotConfirm = imgDataUri("bol-kisan-confirmation.png");
  const shotResult = imgDataUri("bol-kisan-result.png");

  const slideFooter = (n) => `
    <footer class="slide-footer">
      <span>Bol Kisan · Voice-First Mandi Comparison</span>
      <span>${n} / 10</span>
    </footer>
  `;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Bol Kisan Pitch Deck</title>
<style>
  @page {
    size: 1280px 720px;
    margin: 0;
  }
  :root {
    --green-900: #143e29;
    --green-700: #225d3a;
    --green-600: #2d7049;
    --green-100: #dcebdc;
    --cream: #f7f1e4;
    --paper: #fffdf7;
    --yellow: #f4c85b;
    --orange: #b75521;
    --ink: #183125;
    --muted: #4c5d52;
    --line: #d9d5c9;
  }
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    background: var(--cream);
    color: var(--ink);
    font-family: "Avenir Next", "Noto Sans", "Noto Sans Devanagari", "Noto Sans Gujarati", system-ui, sans-serif;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .slide {
    width: 1280px;
    height: 720px;
    padding: 44px 56px 40px;
    background: var(--cream);
    position: relative;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    break-after: page;
    page-break-after: always;
  }
  .slide:last-child {
    break-after: auto;
    page-break-after: auto;
  }
  .slide.dark {
    background: var(--green-900);
    color: var(--paper);
  }
  .accent-rail {
    position: absolute;
    left: 0;
    top: 0;
    bottom: 0;
    width: 16px;
    background: var(--green-700);
  }
  .kicker {
    margin: 0 0 8px;
    font-size: 12px;
    font-weight: 800;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: var(--orange);
  }
  .slide.dark .kicker {
    color: var(--yellow);
  }
  h1, h2, h3 {
    margin: 0;
    font-family: Georgia, "Noto Serif Devanagari", "Noto Serif Gujarati", serif;
    font-weight: 700;
    letter-spacing: -0.02em;
  }
  .slide-title {
    font-size: 38px;
    line-height: 1.1;
    color: var(--green-900);
  }
  .slide.dark .slide-title {
    color: var(--paper);
  }
  .subtitle {
    margin: 8px 0 0;
    font-size: 17px;
    line-height: 1.38;
    color: var(--muted);
    max-width: 960px;
  }
  .slide.dark .subtitle {
    color: #d6e6d9;
  }
  .slide-body {
    flex: 1;
    margin-top: 24px;
    display: flex;
    flex-direction: column;
    justify-content: center;
  }
  .slide-footer {
    margin-top: 16px;
    padding-top: 10px;
    border-top: 1px solid var(--line);
    display: flex;
    justify-content: space-between;
    font-size: 12px;
    font-weight: 600;
    color: var(--muted);
  }
  .slide.dark .slide-footer {
    border-top-color: rgba(255, 253, 247, 0.18);
    color: #b9d2bf;
  }
  .card {
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: 16px;
    padding: 20px 22px;
    box-shadow: 0 8px 24px rgba(20, 62, 41, 0.06);
  }
  .card-tag {
    display: inline-block;
    margin-bottom: 10px;
    padding: 4px 10px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 800;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    background: var(--green-100);
    color: var(--green-900);
  }
  .card-tag.warn {
    background: #f8e2d8;
    color: var(--orange);
  }
  .card-tag.gold {
    background: #faecc1;
    color: #5a4306;
  }
  .card h3 {
    font-family: "Avenir Next", system-ui, sans-serif;
    font-size: 18px;
    font-weight: 800;
    color: var(--green-900);
    margin-bottom: 8px;
  }
  .card p, .card li {
    margin: 0;
    font-size: 14.5px;
    line-height: 1.45;
    color: var(--muted);
  }
  .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; }
  .grid-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 20px; }
  .grid-4 { display: grid; grid-template-columns: repeat(4, 1fr); gap: 18px; }
  .banner {
    margin-top: 18px;
    padding: 13px 20px;
    border-radius: 12px;
    font-size: 14.5px;
    font-weight: 700;
    text-align: center;
  }
  .banner.yellow { background: var(--yellow); color: #2d280d; }
  .banner.sage { background: var(--green-100); color: var(--green-900); }
  .banner.dark { background: #1c5035; color: var(--paper); border: 1px solid rgba(255,255,255,0.16); }

  /* Slide 1 cover layout */
  .cover-grid {
    display: grid;
    grid-template-columns: 1.08fr 0.92fr;
    gap: 32px;
    align-items: center;
    height: 100%;
  }
  .hero-brand {
    font-size: 62px;
    line-height: 1.0;
    color: var(--green-900);
    margin: 4px 0 14px;
  }
  .hero-lead {
    font-size: 20px;
    line-height: 1.42;
    color: var(--muted);
    margin: 0 0 22px;
    max-width: 560px;
  }
  .kpi-row {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 10px;
    margin-bottom: 18px;
  }
  .kpi-pill {
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: 12px;
    padding: 12px 10px;
    text-align: center;
  }
  .kpi-pill strong {
    display: block;
    font-size: 22px;
    font-weight: 800;
    color: var(--green-900);
  }
  .kpi-pill span {
    font-size: 11px;
    font-weight: 700;
    color: var(--muted);
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  .frame-card {
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: 18px;
    padding: 14px;
    box-shadow: 0 16px 36px rgba(20, 62, 41, 0.12);
  }
  .frame-card img {
    width: 100%;
    height: auto;
    border-radius: 10px;
    border: 1px solid #e7e2d5;
    display: block;
  }
  .meta-strip {
    display: flex;
    gap: 18px;
    font-size: 12.5px;
    font-weight: 700;
    color: var(--green-700);
  }

  /* Phone screenshot grid */
  .phone-grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 20px;
    align-items: start;
  }
  .phone-card {
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: 16px;
    padding: 12px;
    text-align: center;
    box-shadow: 0 10px 24px rgba(20, 62, 41, 0.08);
  }
  .phone-card .step-pill {
    display: inline-block;
    margin-bottom: 8px;
    padding: 3px 10px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 800;
    background: var(--green-700);
    color: #fff;
  }
  .phone-card img {
    width: 100%;
    height: 390px;
    object-fit: contain;
    background: #f5efe0;
    border-radius: 10px;
    border: 1px solid #e7e2d5;
    display: block;
  }
  .phone-card p {
    margin: 8px 0 0;
    font-size: 12.5px;
    font-weight: 700;
    color: var(--green-900);
  }

  /* Mode comparison rows */
  .stat-list {
    margin: 12px 0 0;
    padding: 0;
    list-style: none;
    display: grid;
    gap: 9px;
  }
  .stat-list li {
    display: flex;
    justify-content: space-between;
    padding-bottom: 7px;
    border-bottom: 1px dashed var(--line);
    font-size: 14px;
  }
  .stat-list li strong { color: var(--green-900); }
  .lang-card {
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: 14px;
    padding: 16px 18px;
  }
  .lang-native {
    font-size: 20px;
    font-weight: 800;
    color: var(--green-900);
    margin: 4px 0 6px;
  }
  .arch-flow {
    display: grid;
    grid-template-columns: 1fr 28px 1fr 28px 1.1fr 28px 1.05fr;
    align-items: stretch;
    gap: 6px;
  }
  .arch-arrow {
    display: grid;
    place-items: center;
    font-size: 26px;
    font-weight: 800;
    color: var(--green-700);
  }
  .score-box {
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: 16px;
    padding: 26px 16px;
    text-align: center;
  }
  .score-box.highlight {
    background: var(--green-100);
    border-color: var(--green-700);
  }
  .score-num {
    font-size: 54px;
    font-weight: 800;
    line-height: 1;
    color: var(--green-900);
  }
  .score-label {
    margin-top: 10px;
    font-size: 13px;
    font-weight: 800;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--muted);
  }
  .score-sub {
    margin-top: 6px;
    font-size: 12.5px;
    color: var(--muted);
  }
  ul.clean {
    margin: 10px 0 0;
    padding-left: 18px;
    display: grid;
    gap: 8px;
  }
  ul.clean li {
    font-size: 14.5px;
    line-height: 1.4;
    color: var(--muted);
  }
  .slide.dark .card-dark {
    background: rgba(255, 253, 247, 0.08);
    border: 1px solid rgba(255, 253, 247, 0.2);
    border-radius: 16px;
    padding: 22px 24px;
  }
  .slide.dark .card-dark h3 {
    color: var(--yellow);
    font-family: "Avenir Next", system-ui, sans-serif;
    font-size: 17px;
    margin-bottom: 10px;
  }
  .slide.dark .card-dark li {
    color: #eef5ef;
    font-size: 14.5px;
    line-height: 1.42;
  }
  .live-url-bar {
    margin-top: 18px;
    background: var(--paper);
    color: var(--green-900);
    border-radius: 14px;
    padding: 15px 24px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 15px;
    font-weight: 800;
  }
</style>
</head>
<body>

  <!-- SLIDE 1: COVER -->
  <section class="slide" style="padding-left: 64px;">
    <div class="accent-rail"></div>
    <div class="slide-body" style="margin-top: 0;">
      <div class="cover-grid">
        <div>
          <p class="kicker">Voice-First Agricultural Decision Aid</p>
          <h1 class="hero-brand">Bol Kisan</h1>
          <p class="hero-lead">Transparent mandi net-proceeds comparison across India—spoken in regional languages, reviewed field-by-field, and explicitly confirmed before calculation.</p>
          <div class="kpi-row">
            <div class="kpi-pill"><strong>25</strong><span>States &amp; UTs</span></div>
            <div class="kpi-pill"><strong>1,698</strong><span>Live Markets</span></div>
            <div class="kpi-pill"><strong>220</strong><span>Crops</span></div>
            <div class="kpi-pill"><strong>4 + 23</strong><span>UI + STT Locales</span></div>
          </div>
          <div class="meta-strip">
            <span>Demo + Official AGMARKNET Live Modes</span>
            <span>·</span>
            <span>Google Cloud Run (asia-south1)</span>
          </div>
        </div>
        <div class="frame-card">
          <img src="${shotDesktop}" alt="Bol Kisan desktop welcome screen" />
        </div>
      </div>
    </div>
    ${slideFooter(1)}
  </section>

  <!-- SLIDE 2: THE PROBLEM -->
  <section class="slide">
    <p class="kicker">The Farmer Decision</p>
    <h2 class="slide-title">Headline mandi price is not take-home value.</h2>
    <p class="subtitle">Comparing raw per-quintal quotes hides transport charges, lot sizing, and same-market name duplicates before a farmer travels.</p>
    <div class="slide-body">
      <div class="grid-3">
        <div class="card">
          <span class="card-tag warn">Problem 1 · Rate Trap</span>
          <h3>Gross quotes mislead</h3>
          <p>Mandi B may advertise a higher modal price per quintal than Mandi A, yet higher lot transport costs can erase or shrink the gain.</p>
        </div>
        <div class="card">
          <span class="card-tag gold">Problem 2 · Language Barrier</span>
          <h3>Voice tools mishear inputs</h3>
          <p>Voice transcripts frequently miss units (quintal vs. kg), drop one market, or trigger mismatched-language audio when voices aren't synced.</p>
        </div>
        <div class="card">
          <span class="card-tag">Problem 3 · Market Fragmentation</span>
          <h3>All-India APMC naming</h3>
          <p>The same market appears as “Akola” vs. “APMC Akola” or “Gondal” vs. “Gondal APMC”, making duplicate-mandi errors easy without canonical matching.</p>
        </div>
      </div>
      <div class="banner yellow">Bol Kisan exposes every line of arithmetic—gross proceeds, transport deduction, net estimate, and excluded fees—before the trip begins.</div>
    </div>
    ${slideFooter(2)}
  </section>

  <!-- SLIDE 3: PRODUCT EXPERIENCE -->
  <section class="slide">
    <p class="kicker">Product Experience</p>
    <h2 class="slide-title">Speak. Review. Confirm. Compare.</h2>
    <p class="subtitle">Single-window mobile-first flow: consequential fields stay editable and spoken confirmation locks intent prior to backend execution.</p>
    <div class="slide-body">
      <div class="phone-grid">
        <div class="phone-card">
          <span class="step-pill">1 · Speak or Type</span>
          <img src="${shotWelcome}" alt="Mobile welcome view" />
          <p>Voice mic, sample, or manual form</p>
        </div>
        <div class="phone-card">
          <span class="step-pill">2 · Editable Review</span>
          <img src="${shotReview}" alt="Review details view" />
          <p>Transcript + duplicate-mandi validation</p>
        </div>
        <div class="phone-card">
          <span class="step-pill">3 · Explicit Confirm</span>
          <img src="${shotConfirm}" alt="Confirmation view" />
          <p>Spoken summary in selected locale</p>
        </div>
        <div class="phone-card">
          <span class="step-pill">4 · Net Comparison</span>
          <img src="${shotResult}" alt="Estimated result view" />
          <p>Breakdown + replayable audio answer</p>
        </div>
      </div>
    </div>
    ${slideFooter(3)}
  </section>

  <!-- SLIDE 4: DUAL MODES (DEMO + LIVE ALL-INDIA) -->
  <section class="slide">
    <p class="kicker">Dual Comparison Engine</p>
    <h2 class="slide-title">Sample demo clarity meets All-India daily AGMARKNET data.</h2>
    <p class="subtitle">Switch seamlessly in the header between self-contained sample arithmetic and live official daily prices synced nationwide.</p>
    <div class="slide-body">
      <div class="grid-2">
        <div class="card">
          <span class="card-tag gold">Mode A · Demo Prices (demo-v1.0.0)</span>
          <h3>Illustrative Example: Onion (10 Quintals)</h3>
          <ul class="stat-list">
            <li><span>Akola Net Estimate (₹1,200/qtl − ₹500 transport)</span><strong>₹11,500</strong></li>
            <li><span>Washim Net Estimate (₹1,350/qtl − ₹1,000 transport)</span><strong>₹12,500</strong></li>
            <li><span>Recommended Advantage</span><strong>Washim (+₹1,000)</strong></li>
            <li><span>Catalog Coverage</span><strong>3 Crops · 5 Mandis</strong></li>
          </ul>
          <p style="margin-top: 12px;">Always ribbon-labeled as non-live illustrative data with explicit excluded-cost notice.</p>
        </div>
        <div class="card" style="border-color: var(--green-700);">
          <span class="card-tag">Mode B · Live Daily Prices (AGMARKNET)</span>
          <h3>All-India Snapshot + Cross-State Search</h3>
          <ul class="stat-list">
            <li><span>Snapshot Dataset (official_snapshot.json)</span><strong>19,013 Records</strong></li>
            <li><span>Geographic &amp; Crop Reach</span><strong>25 States · 220 Crops · 1,698 Markets</strong></li>
            <li><span>Cross-State Comparison</span><strong>Any 2 Distinct Markets in India</strong></li>
            <li><span>Freshness &amp; Transport Transparency</span><strong>Arrival Date + “Not entered” Flag</strong></li>
          </ul>
          <p style="margin-top: 12px;">Backed by Cloud Storage snapshot + direct data.gov.in fallback, avoiding datacenter WAF blocks.</p>
        </div>
      </div>
      <div class="banner sage">All-India Live results display variety, official arrival dates, and warning badges whenever records exceed 2 days old.</div>
    </div>
    ${slideFooter(4)}
  </section>

  <!-- SLIDE 5: MULTILINGUAL UI & VOICE -->
  <section class="slide">
    <p class="kicker">Multilingual Experience</p>
    <h2 class="slide-title">Unified UI, parser, crop labels, and TTS across Indian languages.</h2>
    <p class="subtitle">Switching the header language immediately translates UI text, updates metadata, resets incompatible voices, and re-speaks results.</p>
    <div class="slide-body">
      <div class="grid-4">
        <div class="lang-card">
          <span class="card-tag">en-IN · Full UI</span>
          <div class="lang-native">English</div>
          <p style="font-size:13px; color:var(--muted);">“Your crop. Your two mandis. One clear comparison.”</p>
        </div>
        <div class="lang-card">
          <span class="card-tag">hi-IN · Full UI</span>
          <div class="lang-native">हिन्दी (Hindi)</div>
          <p style="font-size:13px; color:var(--muted);">“आपकी फसल। आपकी दो मंडियाँ। एक साफ तुलना।”</p>
        </div>
        <div class="lang-card">
          <span class="card-tag">mr-IN · Full UI</span>
          <div class="lang-native">मराठी (Marathi)</div>
          <p style="font-size:13px; color:var(--muted);">“तुमचे पीक. तुमच्या दोन मंड्या. एक स्पष्ट तुलना।”</p>
        </div>
        <div class="lang-card" style="border-color: var(--green-700);">
          <span class="card-tag gold">gu-IN · Newly Shipped</span>
          <div class="lang-native">ગુજરાતી (Gujarati)</div>
          <p style="font-size:13px; color:var(--muted);">“તમારો પાક. તમારી બે મંડી. એક સ્પષ્ટ સરખામણી.”</p>
        </div>
      </div>
      <div class="grid-3" style="margin-top: 18px;">
        <div class="card">
          <h3>23 Indian STT Locales</h3>
          <p>Covers all 22 scheduled Indian languages + Indian English with Unicode script auto-detection in “Auto” mode.</p>
        </div>
        <div class="card">
          <h3>Regional Parser &amp; Digits</h3>
          <p>Extracts Devanagari (०–९) and Gujarati (૦–૯) numerals, units, and 30+ major Live crops across Hindi, Marathi, and Gujarati.</p>
        </div>
        <div class="card">
          <h3>Cartesia Sonic 3.6 + Sync</h3>
          <p>Supports 114 India-native voices across 11 languages, clearing stale voice IDs on language switch with browser fallback.</p>
        </div>
      </div>
    </div>
    ${slideFooter(5)}
  </section>

  <!-- SLIDE 6: ARCHITECTURE & RESILIENT DATA PIPELINE -->
  <section class="slide">
    <p class="kicker">Architecture</p>
    <h2 class="slide-title">Deterministic math, resilient AGMARKNET sync, optional AI speech.</h2>
    <p class="subtitle">Separating speech extraction from FastAPI Decimal computation keeps prices tamper-proof and eliminates edge HTTP 403 outages.</p>
    <div class="slide-body">
      <div class="arch-flow">
        <div class="card">
          <span class="card-tag">Client SPA</span>
          <h3>React + TypeScript</h3>
          <p>Owns workflow state machine, Browser Web Speech STT, deterministic parser, strict review/confirm UI, and client audio caching.</p>
        </div>
        <div class="arch-arrow">→</div>
        <div class="card">
          <span class="card-tag">Core API</span>
          <h3>FastAPI Backend</h3>
          <p>Canonical market normalization, duplicate detection (HTTP 422), Python <code>Decimal</code> arithmetic, half-up INR rounding, and metadata.</p>
        </div>
        <div class="arch-arrow">→</div>
        <div class="card" style="border-color: var(--green-700);">
          <span class="card-tag">Data Sources</span>
          <h3>Demo + AGMARKNET</h3>
          <p><strong>Live:</strong> Private GCS daily snapshot synced concurrently from data.gov.in + bundled snapshot fallback + direct API.<br/><strong>Demo:</strong> <code>demo_mandis.json</code>.</p>
        </div>
        <div class="arch-arrow">+</div>
        <div class="card">
          <span class="card-tag warn">Audio Layer</span>
          <h3>Cartesia Sonic 3.6</h3>
          <p><code>POST /api/tts</code> &amp; <code>/api/voices</code> with locale default mapping, per-IP rate limiting, and zero-key browser SpeechSynthesis fallback.</p>
        </div>
      </div>
      <div class="banner sage">Multi-stage Docker image hosted as one unified same-origin service on Google Cloud Run (asia-south1).</div>
    </div>
    ${slideFooter(6)}
  </section>

  <!-- SLIDE 7: TRUST, SAFETY & VALIDATION -->
  <section class="slide">
    <p class="kicker">Trust &amp; Guardrails</p>
    <h2 class="slide-title">Built-in validation that catches real-world errors cleanly.</h2>
    <p class="subtitle">Every safeguard is enforced both in interactive UI controls and in backend schema/service validation.</p>
    <div class="slide-body">
      <div class="grid-2">
        <div class="card">
          <span class="card-tag warn">Guardrail 1 · Canonical Dedupe</span>
          <h3>Same-mandi &amp; APMC variant blocking</h3>
          <p>Prevents comparing “Akola” vs. “APMC Akola” or “Gondal” vs. “Gondal APMC” (within the same state) immediately in Review datalist/selects and via HTTP 422 API validation.</p>
        </div>
        <div class="card">
          <span class="card-tag">Guardrail 2 · No Hidden Execution</span>
          <h3>Review &amp; Confirm before API calls</h3>
          <p>Unconfirmed quantities or unclear fields route to targeted single-question Clarification; Live comparisons only execute after explicit user confirmation.</p>
        </div>
        <div class="card">
          <span class="card-tag gold">Guardrail 3 · Cost Honesty</span>
          <h3>Explicit exclusion &amp; staleness notices</h3>
          <p>Displays excluded charges (mandi fees, loading, grading, wastage, storage), marks missing Live transport as “Not entered”, and flags official records older than 2 days.</p>
        </div>
        <div class="card">
          <span class="card-tag">Guardrail 4 · Privacy by Default</span>
          <h3>Zero PII or account friction</h3>
          <p>No login, database, OTP, PIN, Aadhaar, or bank details requested. Voice recognition and transcripts remain transient in the browser.</p>
        </div>
      </div>
    </div>
    ${slideFooter(7)}
  </section>

  <!-- SLIDE 8: ACCESSIBILITY & ERGONOMICS -->
  <section class="slide">
    <p class="kicker">Accessibility &amp; Ergonomics</p>
    <h2 class="slide-title">Keyboard-accessible, responsive, and zero-scroll desktop workflow.</h2>
    <p class="subtitle">Voice is always optional: low-friction manual entry, sample journeys, and recovery links work seamlessly on any device.</p>
    <div class="slide-body">
      <div class="grid-3">
        <div class="card">
          <span class="card-tag">Desktop Zero-Scroll</span>
          <h3>1280 × 720 single-screen fit</h3>
          <p>Welcome, Review, Confirm, and cross-state Live Result screens fit inside a standard laptop viewport without vertical scrolling or clipped controls.</p>
        </div>
        <div class="card">
          <span class="card-tag">Mobile Responsive</span>
          <h3>390 × 844 &amp; 320px verified</h3>
          <p>Full header wrapping, 44px+ minimum touch targets, readable regional typography, and zero horizontal overflow across all languages.</p>
        </div>
        <div class="card">
          <span class="card-tag">WCAG 2.0 / 2.1 AA</span>
          <h3>Screen reader &amp; keyboard flow</h3>
          <p>Synced <code>html[lang]</code> on switch, programmatic heading focus on step transitions, inline <code>aria-invalid</code> field descriptions, and <code>axe-core</code> clean.</p>
        </div>
      </div>
      <div class="banner yellow">Upstream 502/424 failures preserve all user form details and offer one-click switching between Retry and Demo prices.</div>
    </div>
    ${slideFooter(8)}
  </section>

  <!-- SLIDE 9: ENGINEERING EVIDENCE -->
  <section class="slide">
    <p class="kicker">Engineering Evidence</p>
    <h2 class="slide-title">Automated test gates and live production verification.</h2>
    <p class="subtitle">All counts below reflect post-edit runs verified before shipping Cloud Run revision bol-kisan-00013-cqd.</p>
    <div class="slide-body">
      <div class="grid-4">
        <div class="score-box">
          <div class="score-num">29</div>
          <div class="score-label">Backend Pytest</div>
          <div class="score-sub">87% total line coverage</div>
        </div>
        <div class="score-box">
          <div class="score-num">58</div>
          <div class="score-label">Frontend Vitest</div>
          <div class="score-sub">Hooks, parser &amp; app flows</div>
        </div>
        <div class="score-box highlight">
          <div class="score-num">17</div>
          <div class="score-label">Playwright E2E</div>
          <div class="score-sub">Chromium, axe-core &amp; viewports</div>
        </div>
        <div class="score-box">
          <div class="score-num">0</div>
          <div class="score-label">WCAG / Console Errors</div>
          <div class="score-sub">Verified across Cloud Run QA</div>
        </div>
      </div>
      <div class="card" style="margin-top: 20px;">
        <h3>Covered Verification Scenarios</h3>
        <p>Cold-start recovery · Permission &amp; no-speech error routing · Variant APMC dedupe (UI + HTTP 422) · All-India cross-state lookup · Gujarati &amp; Hindi UI/TTS payload sync · Sticky voice reset on language switch · Desktop 1280×720 &amp; mobile 320px/390px viewports.</p>
      </div>
    </div>
    ${slideFooter(9)}
  </section>

  <!-- SLIDE 10: HONEST LIMITS & CLOSING -->
  <section class="slide dark">
    <p class="kicker">Roadmap &amp; Live Demo</p>
    <h2 class="slide-title">Honest limits today. Clear next validation steps.</h2>
    <p class="subtitle">Working full-stack prototype ready for farmer usability testing—transparent about what still requires field validation.</p>
    <div class="slide-body">
      <div class="grid-2">
        <div class="card-dark">
          <h3>Verified Live Today</h3>
          <ul class="clean">
            <li>Demo comparison + All-India AGMARKNET Live catalog (25 states, 220 crops, 1,698 markets)</li>
            <li>Full English, Hindi, Marathi &amp; Gujarati UI + 23 Indian STT locales + Cartesia Sonic 3.6 TTS</li>
            <li>Strict duplicate-mandi validation, explicit review/confirm flow &amp; zero-PII privacy boundary</li>
            <li>Automated CI-grade test suite &amp; public Cloud Run deployment</li>
          </ul>
        </div>
        <div class="card-dark">
          <h3>Next Field Validation Priorities</h3>
          <ul class="clean">
            <li>Field audio &amp; dialect accuracy trials on budget Android devices in noisy mandis</li>
            <li>Optional per-route user transport/commission estimator inputs for Live mode</li>
            <li>Automated scheduled daily GCS snapshot refresh &amp; regional FPO/KVK pilot feedback</li>
            <li>Expanding full translated UI dictionaries beyond English, Hindi, Marathi &amp; Gujarati</li>
          </ul>
        </div>
      </div>
      <div class="live-url-bar">
        <span>Live Prototype: https://bol-kisan-910653759683.asia-south1.run.app</span>
        <span>Source: github.com/pingatkaran/bol-kisan</span>
      </div>
    </div>
    ${slideFooter(10)}
  </section>

</body>
</html>`;
}

async function main() {
  fs.mkdirSync(path.dirname(OUT_PDF), { recursive: true });
  fs.mkdirSync(TMP_SLIDES, { recursive: true });

  const html = buildHtml();
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });
    await page.setContent(html, { waitUntil: "load" });

    await page.pdf({
      path: OUT_PDF,
      width: "1280px",
      height: "720px",
      printBackground: true,
      margin: { top: "0px", right: "0px", bottom: "0px", left: "0px" },
    });

    const slides = page.locator("section.slide");
    const count = await slides.count();
    for (let i = 0; i < count; i += 1) {
      const idx = String(i + 1).padStart(2, "0");
      await slides.nth(i).screenshot({ path: path.join(TMP_SLIDES, `bol-kisan-${idx}.png`) });
    }
    console.log(`Generated ${OUT_PDF} (${count} slides) and ${count} PNG previews in ${TMP_SLIDES}`);
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
