import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import path from "node:path";

const demoData = {
  dataset_status: "demo", is_live: false, dataset_version: "demo-v1.0.0", prepared_at: "2026-11-28",
  price_basis: "illustrative", disclaimer: "Demo only", excluded_costs: ["fees"],
  crops: [{ id: "onion", labels: { en: "Onion", hi: "प्याज़", mr: "कांदा" }, aliases: ["onion", "प्याज़", "कांदा"], markets: {} }],
  mandis: [
    { id: "akola", labels: { en: "Akola", hi: "अकोला", mr: "अकोला" }, aliases: ["akola", "अकोला"] },
    { id: "washim", labels: { en: "Washim", hi: "वाशिम", mr: "वाशिम" }, aliases: ["washim", "वाशिम"] },
  ],
};

const comparison = {
  data_status: "demo", is_live: false, dataset_version: "demo-v1.0.0", prepared_at: "2026-11-28",
  crop: { id: "onion", labels: { en: "Onion", hi: "प्याज़", mr: "कांदा" } },
  quantity: { entered_value: "10", entered_unit: "quintal", quintals: "10" },
  results: [
    { mandi_id: "akola", mandi_name: "Akola", price_per_quintal_inr: 1200, gross_proceeds_inr: 12000, transport_cost_per_lot_inr: 500, estimated_net_proceeds_inr: 11500 },
    { mandi_id: "washim", mandi_name: "Washim", price_per_quintal_inr: 1350, gross_proceeds_inr: 13500, transport_cost_per_lot_inr: 1000, estimated_net_proceeds_inr: 12500 },
  ],
  recommended_mandi_id: "washim", net_difference_inr: 1000, outcome: "recommendation", disclaimer: "Demo only", excluded_costs: ["fees"],
};

async function stubApis(page: import("@playwright/test").Page, delayMs = 0) {
  await page.route("**/health", async (route) => {
    if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs));
    await route.fulfill({ json: { status: "ok", optional_tts_configured: false } });
  });
  await page.route("**/api/demo-data", async (route) => {
    if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs));
    await route.fulfill({ json: demoData });
  });
  await page.route("**/api/compare", (route) => route.fulfill({ json: comparison }));
  await page.route("**/api/tts", (route) => route.fulfill({ status: 503, body: "Unavailable in E2E" }));
}

test.beforeEach(async ({ page }) => stubApis(page));

test("mobile welcome supports every Indian STT locale", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");
  const language = page.getByLabel("Language");
  await expect(language).toBeEnabled();
  await expect(language.locator("option")).toHaveCount(24);
  await expect(page.getByRole("button", { name: "Speak to compare mandis" })).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});

test("sample comparison is keyboard usable and has no accessibility violations", async ({ page }) => {
  await page.goto("/");
  const sample = page.getByRole("button", { name: "Try a sample question" });
  await expect(sample).toBeEnabled();
  await sample.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Check the details" })).toBeFocused();
  await page.getByRole("button", { name: "Continue" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Ready to compare?" })).toBeFocused();
  await page.getByRole("button", { name: "Yes, compare" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Higher estimated net at Washim" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Higher estimated net at Washim" })).toBeFocused();
  await expect(page.getByText("₹12,500")).toBeVisible();

  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations).toEqual([]);
});

test("automatic mode switches the active locale from the transcript", async ({ page }) => {
  await page.addInitScript(() => {
    class FakeRecognition {
      lang = "en-IN";
      interimResults = false;
      continuous = false;
      onresult: ((event: unknown) => void) | null = null;
      onerror = null;
      onend: (() => void) | null = null;
      start() {
        setTimeout(() => {
          const result = { 0: { transcript: "பத்து குவிண்டால் வெங்காயம்" }, isFinal: true };
          this.onresult?.({ results: [result] });
          this.onend?.();
        }, 0);
      }
      stop() { this.onend?.(); }
      abort() {}
    }
    Object.defineProperty(window, "SpeechRecognition", { configurable: true, value: FakeRecognition });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Speak to compare mandis" }).click();
  await expect(page.locator(".app-shell")).toHaveAttribute("lang", "en-IN");
  await expect(page.getByLabel("Language").locator("option:checked")).toHaveText("Auto · browser language · ta-IN");
});

test("startup remains usable after a delayed cold start", async ({ page }) => {
  await page.unrouteAll();
  await stubApis(page, 1200);
  await page.goto("/");
  const sample = page.getByRole("button", { name: "Try a sample question" });
  await expect(sample).toBeDisabled();
  await expect(sample).toBeEnabled({ timeout: 5000 });
  await sample.press("Enter");
  await expect(page.getByRole("heading", { name: "Check the details" })).toBeVisible();
});

test("empty manual form focuses and describes the first invalid field", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Enter details" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  const crop = page.getByLabel("Crop");
  await expect(crop).toBeFocused();
  await expect(crop).toHaveAttribute("aria-invalid", "true");
  await expect(crop).toHaveAttribute("aria-describedby", "review-error");
});

for (const viewport of [
  { width: 320, height: 568 }, { width: 390, height: 844 }, { width: 667, height: 375 }, { width: 768, height: 1024 },
]) {
  test(`sample result fits ${viewport.width}x${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto("/");
    await page.getByRole("button", { name: "Try a sample question" }).click();
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("button", { name: "Yes, compare" }).click();
    await expect(page.getByRole("heading", { name: "Higher estimated net at Washim" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });
}

test("microphone permission errors preserve the manual path", async ({ page }) => {
  await page.addInitScript(() => {
    class DeniedRecognition {
      lang = "en-IN";
      interimResults = false;
      continuous = false;
      onresult = null;
      onerror: ((event: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      start() { this.onerror?.({ error: "not-allowed" }); }
      stop() { this.onend?.(); }
      abort() {}
    }
    Object.defineProperty(window, "SpeechRecognition", { configurable: true, value: DeniedRecognition });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Speak to compare mandis" }).click();
  await expect(page.getByText("Microphone permission was denied. You can still enter the details.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Enter details" })).toBeEnabled();
});

test("no-speech explains the locale and focuses language recovery", async ({ page }) => {
  await page.addInitScript(() => {
    class NoSpeechRecognition {
      lang = "en-IN";
      interimResults = false;
      continuous = false;
      onresult = null;
      onerror: ((event: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      onnomatch = null;
      start() { this.onerror?.({ error: "no-speech" }); }
      stop() { this.onend?.(); }
      abort() {}
    }
    Object.defineProperty(window, "SpeechRecognition", { configurable: true, value: NoSpeechRecognition });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Speak to compare mandis" }).click();
  await expect(page.getByText(/No speech reached the browser/)).toBeVisible();
  await expect(page.getByLabel("Language")).toBeFocused();
  await expect(page.getByRole("button", { name: "Try microphone again" })).toBeVisible();
});

test("Marathi sample question extracts all fields directly into review", async ({ page }) => {
  await page.goto("/");
  const language = page.getByLabel("Language");
  await expect(language).toBeEnabled();
  await language.selectOption("mr-IN");
  await page.getByRole("button", { name: "नमुना प्रश्न वापरा" }).click();
  await expect(page.getByRole("heading", { name: "माहिती तपासा" })).toBeVisible();
  await expect(page.getByLabel("पीक")).toHaveValue("onion");
  await expect(page.getByLabel("प्रमाण")).toHaveValue("10");
  await expect(page.getByLabel("पहिली मंडी")).toHaveValue("akola");
  await expect(page.getByLabel("दुसरी मंडी")).toHaveValue("washim");
});

test("live upstream 502 shows actionable message and recovers via Use demo prices", async ({ page }) => {
  await page.unroute("**/health");
  await page.route("**/health", (route) =>
    route.fulfill({ json: { status: "ok", optional_tts_configured: false, official_mandi_data_configured: true } }),
  );
  await page.unroute("**/api/compare");
  await page.route("**/api/compare", async (route) => {
    const body = route.request().postDataJSON() as { data_mode?: string };
    if (body.data_mode === "live") {
      await route.fulfill({
        status: 502,
        json: { detail: "Official mandi data source is unavailable (upstream HTTP 403)" },
      });
      return;
    }
    await route.fulfill({ json: comparison });
  });

  await page.goto("/");
  await page.getByLabel("Data mode").selectOption("live");
  await page.getByRole("button", { name: "Try a sample question" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Yes, compare" }).click();

  await expect(page.getByRole("alert")).toContainText("Official daily prices from data.gov.in could not be fetched right now");
  await expect(page.getByRole("alert")).toContainText("upstream HTTP 403");
  await page.getByRole("button", { name: "Use demo prices" }).click();
  await expect(page.getByRole("heading", { name: "Higher estimated net at Washim" })).toBeVisible();
});

test("header controls do not overflow or clip when voice catalog is loaded", async ({ page }) => {
  await page.unroute("**/health");
  await page.route("**/health", (route) =>
    route.fulfill({ json: { status: "ok", optional_tts_configured: true, official_mandi_data_configured: true } }),
  );
  await page.route("**/api/voices", (route) =>
    route.fulfill({
      json: {
        voices: [{ id: "v-1", name: "Krishna", language: "en", language_name: "Indian English", gender: "male", tagline: "Friendly Pal" }],
        count: 1,
        default_voice_ids: { "en-IN": "v-1" },
      },
    }),
  );

  for (const viewport of [{ width: 900, height: 800 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await page.goto("/");
    await expect(page.getByLabel("Voice")).toBeVisible();
    const fitsViewport = await page.evaluate(() => {
      const langRect = document.querySelector(".language-control select")?.getBoundingClientRect();
      return (
        document.documentElement.scrollWidth <= document.documentElement.clientWidth &&
        Boolean(langRect && langRect.right <= document.documentElement.clientWidth + 1)
      );
    });
    expect(fitsViewport).toBe(true);
  }
});

test("all primary workflow screens fit within a 1280x720 desktop window without scroll", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Try a sample question" })).toBeEnabled();
  const fitsWindow = () =>
    page.evaluate(
      () =>
        document.documentElement.scrollHeight <= document.documentElement.clientHeight &&
        document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    );
  expect(await fitsWindow()).toBe(true);

  await page.getByRole("button", { name: "Try a sample question" }).click();
  await expect(page.getByRole("heading", { name: "Check the details" })).toBeVisible();
  expect(await fitsWindow()).toBe(true);

  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Ready to compare?" })).toBeVisible();
  expect(await fitsWindow()).toBe(true);

  await page.getByRole("button", { name: "Yes, compare" }).click();
  await expect(page.getByRole("heading", { name: "Higher estimated net at Washim" })).toBeVisible();
  expect(await fitsWindow()).toBe(true);
});

test("captures submission screenshots", async ({ page }) => {
  const screenshotDir = path.resolve("../docs/screenshots");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Try a sample question" })).toBeEnabled();
  await page.screenshot({ path: path.join(screenshotDir, "bol-kisan-mobile-welcome.png"), fullPage: true });
  await page.getByRole("button", { name: "Try a sample question" }).click();
  await page.screenshot({ path: path.join(screenshotDir, "bol-kisan-review.png"), fullPage: true });
  await page.getByRole("button", { name: "Continue" }).click();
  await page.screenshot({ path: path.join(screenshotDir, "bol-kisan-confirmation.png"), fullPage: true });
  await page.getByRole("button", { name: "Yes, compare" }).click();
  await expect(page.getByRole("heading", { name: "Higher estimated net at Washim" })).toBeVisible();
  await page.screenshot({ path: path.join(screenshotDir, "bol-kisan-result.png"), fullPage: true });
});

test("switching language to Gujarati and Hindi updates UI,TTS locale, and fits 1280x720", async ({ page }) => {
  const ttsPayloads: Array<{ text: string; language: string; voice_id: string | null }> = [];
  await page.unroute("**/health");
  await page.route("**/health", (route) =>
    route.fulfill({ json: { status: "ok", optional_tts_configured: true, official_mandi_data_configured: false } }),
  );
  await page.route("**/api/voices", (route) =>
    route.fulfill({
      json: {
        voices: [
          { id: "v-en", name: "Krishna", language: "en", language_name: "Indian English", gender: "male", tagline: "Warm" },
          { id: "v-gu", name: "Amit", language: "gu", language_name: "Gujarati", gender: "male", tagline: "Friendly" },
          { id: "v-hi", name: "Sneha", language: "hi", language_name: "Hindi", gender: "female", tagline: "Clear" },
        ],
        count: 3,
        default_voice_ids: { "en-IN": "v-en", "gu-IN": "v-gu", "hi-IN": "v-hi" },
      },
    }),
  );
  await page.unroute("**/api/demo-data");
  await page.route("**/api/demo-data", (route) =>
    route.fulfill({
      json: {
        ...demoData,
        crops: [{ id: "onion", labels: { en: "Onion", hi: "प्याज़", mr: "कांदा", gu: "ડુંગળી" }, aliases: ["onion", "ડુંગળી"], markets: {} }],
        mandis: [
          { id: "akola", labels: { en: "Akola", hi: "अकोला", mr: "अकोला", gu: "અકોલા" }, aliases: ["akola", "અકોલા"] },
          { id: "washim", labels: { en: "Washim", hi: "वाशिम", mr: "वाशिम", gu: "વાશિમ" }, aliases: ["washim", "વાશિમ"] },
        ],
      },
    }),
  );
  await page.unroute("**/api/compare");
  await page.route("**/api/compare", (route) =>
    route.fulfill({
      json: {
        ...comparison,
        crop: { id: "onion", labels: { en: "Onion", hi: "प्याज़", mr: "कांदा", gu: "ડુંગળી" } },
      },
    }),
  );
  await page.unroute("**/api/tts");
  await page.route("**/api/tts", async (route) => {
    ttsPayloads.push(route.request().postDataJSON() as { text: string; language: string; voice_id: string | null });
    await route.fulfill({ status: 200, contentType: "audio/mpeg", body: Buffer.from("fake-mp3") });
  });

  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  await page.getByLabel("Voice").selectOption("v-en");
  await page.getByLabel("Language").selectOption("gu-IN");
  await expect(page.locator(".app-shell")).toHaveAttribute("lang", "gu-IN");
  await expect(page.getByLabel("અવાજ")).toHaveValue("");
  await expect(page.getByRole("heading", { name: "તમારો પાક. તમારી બે મંડી. એક સ્પષ્ટ સરખામણી." })).toBeVisible();

  const fitsWindow = () =>
    page.evaluate(
      () =>
        document.documentElement.scrollHeight <= document.documentElement.clientHeight &&
        document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    );
  expect(await fitsWindow()).toBe(true);

  await page.getByRole("button", { name: "નમૂનો પ્રશ્ન અજમાવો" }).click();
  await expect(page.getByRole("heading", { name: "માહિતી તપાસો" })).toBeVisible();
  expect(await fitsWindow()).toBe(true);

  await page.getByRole("button", { name: "આગળ વધો" }).click();
  await expect(page.getByRole("heading", { name: "સરખામણી માટે તૈયાર?" })).toBeVisible();
  expect(await fitsWindow()).toBe(true);

  await page.getByRole("button", { name: "હા, સરખામણી કરો" }).click();
  await expect(page.getByRole("heading", { name: "વધુ અંદાજિત ચોખ્ખી રકમ વાશિમ" })).toBeVisible();
  expect(await fitsWindow()).toBe(true);
  expect(ttsPayloads.at(-1)?.language).toBe("gu-IN");
  expect(ttsPayloads.at(-1)?.voice_id).toBeNull();
  expect(ttsPayloads.at(-1)?.text).toContain("ડુંગળી");

  await page.getByLabel("ભાષા").selectOption("hi-IN");
  await expect(page.locator(".app-shell")).toHaveAttribute("lang", "hi-IN");
  await expect(page.getByRole("heading", { name: "अधिक अनुमानित शुद्ध राशि वाशिम" })).toBeVisible();
  expect(await fitsWindow()).toBe(true);
  expect(ttsPayloads.at(-1)?.language).toBe("hi-IN");
  expect(ttsPayloads.at(-1)?.text).toContain("प्याज़");
});
