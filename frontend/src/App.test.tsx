import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";

const demoData = {
  dataset_status: "demo",
  is_live: false,
  dataset_version: "demo-v1.0.0",
  prepared_at: "2026-11-28",
  price_basis: "illustrative",
  disclaimer: "Demo only",
  excluded_costs: ["fees"],
  crops: [{
    id: "onion",
    labels: { en: "Onion", hi: "प्याज़", mr: "कांदा" },
    aliases: ["onion", "प्याज़", "कांदा"],
    markets: {},
  }],
  mandis: [
    { id: "akola", labels: { en: "Akola", hi: "अकोला", mr: "अकोला" }, aliases: ["akola", "अकोला"] },
    { id: "washim", labels: { en: "Washim", hi: "वाशिम", mr: "वाशिम" }, aliases: ["washim", "वाशिम"] },
  ],
};

const comparison = {
  data_status: "demo",
  is_live: false,
  dataset_version: "demo-v1.0.0",
  prepared_at: "2026-11-28",
  crop: { id: "onion", labels: { en: "Onion", hi: "प्याज़", mr: "कांदा" } },
  quantity: { entered_value: "10", entered_unit: "quintal", quintals: "10" },
  results: [
    { mandi_id: "akola", mandi_name: "Akola", price_per_quintal_inr: 1200, gross_proceeds_inr: 12000, transport_cost_per_lot_inr: 500, estimated_net_proceeds_inr: 11500 },
    { mandi_id: "washim", mandi_name: "Washim", price_per_quintal_inr: 1350, gross_proceeds_inr: 13500, transport_cost_per_lot_inr: 1000, estimated_net_proceeds_inr: 12500 },
  ],
  recommended_mandi_id: "washim",
  net_difference_inr: 1000,
  outcome: "recommendation",
  disclaimer: "Demo only",
  excluded_costs: ["fees"],
};

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    const body = url.endsWith("/health")
      ? { status: "ok", optional_tts_configured: false }
      : url.includes("compare") ? comparison : demoData;
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }));
  Object.defineProperty(window, "speechSynthesis", {
    configurable: true,
    value: { cancel: vi.fn(), speak: vi.fn(), getVoices: vi.fn(() => []) },
  });
  vi.stubGlobal("SpeechSynthesisUtterance", vi.fn(function (this: Record<string, unknown>, text: string) { this.text = text; }));
});

describe("Bol Kisan flow", () => {
  it("shows a persistent sample-data warning and fallback", async () => {
    render(<App />);
    expect(screen.getByText("PROTOTYPE · SAMPLE PRICES · NOT LIVE")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Try a sample question" })).toBeEnabled());
    expect(screen.getByText(/Speech recognition is unavailable/)).toBeInTheDocument();
  });

  it("requires explicit confirmation before comparing", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Try a sample question" }));
    expect(screen.getByText("Check the details")).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledTimes(2);
    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByText("Ready to compare?")).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledTimes(2);
    await user.click(screen.getByRole("button", { name: "Yes, compare" }));
    await screen.findByText(/Higher estimated net at Washim/);
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("keeps the user in review when details are incomplete", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Enter details" }));
    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Please complete every field");
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("does not compare after choosing correction", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Try a sample question" }));
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.click(screen.getByRole("button", { name: "Correct details" }));
    expect(screen.getByText("Check the details")).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("renders values returned by the API", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Try a sample question" }));
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.click(screen.getByRole("button", { name: "Yes, compare" }));
    expect(await screen.findByText("₹12,500")).toBeInTheDocument();
    expect(screen.getAllByText("₹1,000").length).toBeGreaterThan(0);
  });

  it("allows manual correction of a parsed quantity", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Try a sample question" }));
    const quantity = screen.getByLabelText("Quantity");
    fireEvent.change(quantity, { target: { value: "12" } });
    expect(quantity).toHaveValue(12);
  });

  it("disables live mode when official mandi data is unconfigured", async () => {
    render(<App />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Try a sample question" })).toBeEnabled());
    const liveOption = screen.getByRole("option", { name: /Live daily prices/ }) as HTMLOptionElement;
    expect(liveOption.disabled).toBe(true);
  });

  it("supports live daily comparisons with official labels and error recovery", async () => {
    const user = userEvent.setup();
    let failLive = true;
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/health")) {
        return new Response(
          JSON.stringify({ status: "ok", optional_tts_configured: false, official_mandi_data_configured: true }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("compare")) {
        if (failLive) {
          failLive = false;
          return new Response(
            JSON.stringify({ detail: "No official daily price was found for: Washim" }),
            { status: 424, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response(
          JSON.stringify({
            ...comparison,
            data_status: "official_daily",
            dataset_version: "AGMARKNET/2026-11-29",
            prepared_at: "2026-11-29",
            latest_arrival_date: "2026-11-29",
            results: comparison.results.map((item) => ({ ...item, variety: "Other" })),
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(JSON.stringify(demoData), { status: 200, headers: { "Content-Type": "application/json" } });
    }));

    render(<App />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Try a sample question" })).toBeEnabled());
    const modeSelect = screen.getByLabelText("Data mode");
    await user.selectOptions(modeSelect, "live");
    expect(screen.getByText(/LIVE DAILY DATA/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Try a sample question" }));
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.click(screen.getByRole("button", { name: "Yes, compare" }));

    expect(await screen.findByText("No official daily price was found for: Washim")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Use demo prices" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Official daily")).toBeInTheDocument();
    expect(screen.getAllByText("Modal price / quintal").length).toBe(2);
    expect(screen.getAllByText("Other").length).toBe(2);
  });

  it("blocks oversized quantities above 1,000 quintals before confirmation", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Try a sample question" }));
    const quantity = screen.getByLabelText("Quantity");
    fireEvent.change(quantity, { target: { value: "1001" } });
    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByRole("alert")).toHaveTextContent("1,000 quintals");
  });

  it("shows live-specific upstream error details on 502 and switches cleanly to Demo prices", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/health")) {
        return new Response(
          JSON.stringify({ status: "ok", optional_tts_configured: false, official_mandi_data_configured: true }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("compare")) {
        const body = JSON.parse(String(init?.body ?? "{}"));
        if (body.data_mode === "live") {
          return new Response(
            JSON.stringify({ detail: "Official mandi data source is unavailable (upstream HTTP 403)" }),
            { status: 502, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response(JSON.stringify(comparison), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      return new Response(JSON.stringify(demoData), { status: 200, headers: { "Content-Type": "application/json" } });
    }));

    render(<App />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Try a sample question" })).toBeEnabled());
    await user.selectOptions(screen.getByLabelText("Data mode"), "live");
    await user.click(screen.getByRole("button", { name: "Try a sample question" }));
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.click(screen.getByRole("button", { name: "Yes, compare" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Official daily prices from data.gov.in could not be fetched right now");
    expect(alert).toHaveTextContent("upstream HTTP 403");

    await user.click(screen.getByRole("button", { name: "Use demo prices" }));
    expect(await screen.findByText(/Higher estimated net at Washim/)).toBeInTheDocument();
    expect(screen.getAllByText("PROTOTYPE · SAMPLE PRICES · NOT LIVE")).toHaveLength(2);
  });

  it("blocks duplicate mandis and focuses the second mandi field", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Enter details" }));
    await user.selectOptions(screen.getByLabelText("Crop"), "onion");
    fireEvent.change(screen.getByLabelText("Quantity"), { target: { value: "10" } });
    await user.selectOptions(screen.getByLabelText("First mandi"), "akola");
    await user.selectOptions(screen.getByLabelText("Second mandi"), "akola");
    await user.click(screen.getByRole("button", { name: "Continue" }));

    expect(screen.getByRole("alert")).toHaveTextContent("choose two different mandis");
    await waitFor(() => expect(screen.getByLabelText("Second mandi")).toHaveFocus());
    expect(screen.getByLabelText("Second mandi")).toHaveAttribute("aria-invalid", "true");
  });

  it("completes the one-question-at-a-time clarify flow for incomplete speech", async () => {
    const user = userEvent.setup();
    const instances: Array<{ onresult: ((event: unknown) => void) | null }> = [];
    class PartialRecognition {
      lang = "en-IN";
      interimResults = false;
      continuous = false;
      onresult: ((event: unknown) => void) | null = null;
      onerror = null;
      onend = null;
      onnomatch = null;
      constructor() {
        instances.push(this);
      }
      start() {}
      stop() {}
      abort() {}
    }
    Object.defineProperty(window, "SpeechRecognition", { configurable: true, value: PartialRecognition });

    render(<App />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Speak to compare mandis" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "Speak to compare mandis" }));

    instances[0]?.onresult?.({
      results: [{ 0: { transcript: "Onion ten Akola" }, isFinal: true }],
    });

    expect(await screen.findByRole("heading", { name: "Which unit should I use?" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Please complete every field");

    await user.selectOptions(screen.getByLabelText("Unit"), "kg");
    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByRole("heading", { name: "Which other mandi should I compare?" })).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Second mandi"), "washim");
    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByRole("heading", { name: "Check the details" })).toBeInTheDocument();
  });

  it("handles tie results without falsely highlighting a winner", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/health")) {
        return new Response(JSON.stringify({ status: "ok", optional_tts_configured: false }), { status: 200 });
      }
      if (url.includes("compare")) {
        return new Response(
          JSON.stringify({
            ...comparison,
            outcome: "tie",
            recommended_mandi_id: null,
            net_difference_inr: 0,
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify(demoData), { status: 200 });
    }));

    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Try a sample question" }));
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.click(screen.getByRole("button", { name: "Yes, compare" }));

    expect(await screen.findByRole("heading", { name: "The estimated net amount is the same" })).toBeInTheDocument();
    expect(screen.queryByText("✓")).not.toBeInTheDocument();
  });

  it("recovers from startup error via Try again even when optional voices fail", async () => {
    const user = userEvent.setup();
    let failInitialDemo = true;
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/api/demo-data")) {
        if (failInitialDemo) {
          failInitialDemo = false;
          return new Response("down", { status: 503 });
        }
        return new Response(JSON.stringify(demoData), { status: 200 });
      }
      if (url.endsWith("/health")) {
        return new Response(
          JSON.stringify({ status: "ok", optional_tts_configured: true, official_mandi_data_configured: false }),
          { status: 200 },
        );
      }
      if (url.endsWith("/api/voices")) {
        return new Response(JSON.stringify({ detail: "Voice catalog unavailable" }), { status: 502 });
      }
      return new Response(JSON.stringify(comparison), { status: 200 });
    }));

    render(<App />);
    expect(await screen.findByRole("heading", { name: "We could not complete the comparison" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Try a sample question" })).toBeEnabled());
  });

  it("uses Akola and Amravati for the live sample question when Amravati is present", async () => {
    const user = userEvent.setup();
    const expandedData = {
      ...demoData,
      mandis: [
        ...demoData.mandis,
        { id: "amravati", labels: { en: "Amravati", hi: "अमरावती", mr: "अमरावती" }, aliases: ["amravati", "अमरावती"] },
      ],
    };
    const liveCompare = vi.fn(async () =>
      new Response(
        JSON.stringify({
          ...comparison,
          data_status: "official_daily",
          dataset_version: "AGMARKNET/2026-11-28",
          prepared_at: "2026-11-28",
          results: [
            { mandi_id: "akola", mandi_name: "Akola", price_per_quintal_inr: 2800, gross_proceeds_inr: 28000, transport_cost_per_lot_inr: 500, estimated_net_proceeds_inr: 27500 },
            { mandi_id: "amravati", mandi_name: "Amravati", price_per_quintal_inr: 3100, gross_proceeds_inr: 31000, transport_cost_per_lot_inr: 650, estimated_net_proceeds_inr: 30350 },
          ],
          recommended_mandi_id: "amravati",
          net_difference_inr: 2850,
          source_name: "AGMARKNET daily snapshot",
          latest_arrival_date: "2026-11-28",
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/api/demo-data")) return new Response(JSON.stringify(expandedData), { status: 200 });
      if (url.endsWith("/health")) {
        return new Response(
          JSON.stringify({ status: "ok", optional_tts_configured: false, official_mandi_data_configured: true }),
          { status: 200 },
        );
      }
      if (url.endsWith("/api/compare")) return liveCompare();
      return new Response(null, { status: 404 });
    }));

    render(<App />);
    const modeSelect = await screen.findByLabelText("Data mode");
    await waitFor(() => expect((screen.getByRole("option", { name: "Live daily prices" }) as HTMLOptionElement).disabled).toBe(false));
    await user.selectOptions(modeSelect, "live");
    await user.click(screen.getByRole("button", { name: "Try a sample question" }));
    expect(screen.getByLabelText("Second mandi")).toHaveValue("amravati");
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.click(screen.getByRole("button", { name: "Yes, compare" }));
    expect(await screen.findByRole("heading", { name: "Higher estimated net at Amravati" })).toBeInTheDocument();
  });

  it("supports All-India states, crops, and mandis in Live mode", async () => {
    const user = userEvent.setup();
    const liveCatalog = {
      synced_at: "2026-11-29T16:40:00+00:00",
      latest_arrival_date: "2026-11-29",
      states: ["Gujarat", "Madhya Pradesh"],
      crops: ["Wheat"],
      markets: [
        { market: "Gondal APMC", district: "Rajkot", state: "Gujarat", crop_indices: [0] },
        { market: "Indore APMC", district: "Indore", state: "Madhya Pradesh", crop_indices: [0] },
      ],
    };
    let sentBody: Record<string, unknown> | null = null;
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/api/demo-data")) return new Response(JSON.stringify(demoData), { status: 200 });
      if (url.endsWith("/health")) {
        return new Response(
          JSON.stringify({ status: "ok", optional_tts_configured: false, official_mandi_data_configured: true }),
          { status: 200 },
        );
      }
      if (url.endsWith("/api/live-catalog")) return new Response(JSON.stringify(liveCatalog), { status: 200 });
      if (url.endsWith("/api/compare")) {
        sentBody = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
        return new Response(
          JSON.stringify({
            ...comparison,
            data_status: "official_daily",
            dataset_version: "AGMARKNET/2026-11-29",
            prepared_at: "2026-11-29",
            crop: { id: "Wheat", labels: { en: "Wheat", hi: "Wheat", mr: "Wheat" } },
            results: [
              { mandi_id: "Gondal APMC", mandi_name: "Gondal APMC (Gujarat)", price_per_quintal_inr: 2650, gross_proceeds_inr: 26500, transport_cost_per_lot_inr: 0, estimated_net_proceeds_inr: 26500 },
              { mandi_id: "Indore APMC", mandi_name: "Indore APMC (Madhya Pradesh)", price_per_quintal_inr: 2900, gross_proceeds_inr: 29000, transport_cost_per_lot_inr: 0, estimated_net_proceeds_inr: 29000 },
            ],
            recommended_mandi_id: "Indore APMC",
            net_difference_inr: 2500,
            latest_arrival_date: "2026-11-29",
          }),
          { status: 200 },
        );
      }
      return new Response(null, { status: 404 });
    }));

    render(<App />);
    const modeSelect = await screen.findByLabelText("Data mode");
    await waitFor(() => expect((screen.getByRole("option", { name: "Live daily prices" }) as HTMLOptionElement).disabled).toBe(false));
    await user.selectOptions(modeSelect, "live");
    await user.click(screen.getByRole("button", { name: "Enter details" }));
    expect(screen.getByLabelText("State")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Crop"), "Wheat");
    await user.type(screen.getByLabelText("Quantity"), "10");
    await user.type(screen.getByLabelText("First mandi"), "Gondal APMC (Rajkot, Gujarat)");
    await user.type(screen.getByLabelText("Second mandi"), "Indore APMC (Indore, Madhya Pradesh)");
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.click(screen.getByRole("button", { name: "Yes, compare" }));

    expect(await screen.findByRole("heading", { name: "Higher estimated net at Indore APMC (Madhya Pradesh)" })).toBeInTheDocument();
    expect(screen.getAllByText("Not entered").length).toBe(2);
    expect(sentBody).toMatchObject({
      crop_id: "Wheat",
      mandi_a_id: "Gondal APMC",
      state_a: "Gujarat",
      mandi_b_id: "Indore APMC",
      state_b: "Madhya Pradesh",
    });
  });

  it("blocks variant-spelled duplicate mandis in Live mode immediately and on submit", async () => {
    const user = userEvent.setup();
    const liveCatalog = {
      states: ["Gujarat", "Madhya Pradesh"],
      crops: ["Wheat"],
      markets: [
        { market: "Gondal APMC", district: "Rajkot", state: "Gujarat", crop_indices: [0] },
        { market: "Indore APMC", district: "Indore", state: "Madhya Pradesh", crop_indices: [0] },
      ],
    };
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/api/demo-data")) return new Response(JSON.stringify(demoData), { status: 200 });
      if (url.endsWith("/health")) {
        return new Response(
          JSON.stringify({ status: "ok", optional_tts_configured: false, official_mandi_data_configured: true }),
          { status: 200 },
        );
      }
      if (url.endsWith("/api/live-catalog")) return new Response(JSON.stringify(liveCatalog), { status: 200 });
      return new Response(null, { status: 404 });
    }));

    render(<App />);
    const modeSelect = await screen.findByLabelText("Data mode");
    await waitFor(() => expect((screen.getByRole("option", { name: "Live daily prices" }) as HTMLOptionElement).disabled).toBe(false));
    await user.selectOptions(modeSelect, "live");
    await user.click(screen.getByRole("button", { name: "Enter details" }));
    await user.type(screen.getByLabelText("Crop"), "Wheat");
    await user.type(screen.getByLabelText("Quantity"), "10");
    await user.type(screen.getByLabelText("First mandi"), "Gondal");
    await user.type(screen.getByLabelText("Second mandi"), "Gondal APMC (Rajkot, Gujarat)");

    expect(screen.getByRole("alert")).toHaveTextContent("First and second mandi cannot be the same");
    expect(screen.getByLabelText("Second mandi")).toHaveAttribute("aria-invalid", "true");
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await waitFor(() => expect(screen.getByLabelText("Second mandi")).toHaveFocus());
    expect(screen.queryByRole("heading", { name: "Ready to compare?" })).not.toBeInTheDocument();
  });

  it("translates website UI, clears mismatched voice, and speaks Hindi/Gujarati via /api/tts", async () => {
    const user = userEvent.setup();
    const ttsCalls: Array<{ text: string; language: string; voice_id: string | null }> = [];
    const guDemoData = {
      ...demoData,
      crops: [{
        id: "onion",
        labels: { en: "Onion", hi: "प्याज़", mr: "कांदा", gu: "ડુંગળી" },
        aliases: ["onion", "प्याज़", "कांदा", "ડુંગળી"],
        markets: {},
      }],
      mandis: [
        { id: "akola", labels: { en: "Akola", hi: "अकोला", mr: "अकोला", gu: "અકોલા" }, aliases: ["akola", "અકોલા"] },
        { id: "washim", labels: { en: "Washim", hi: "वाशिम", mr: "वाशिम", gu: "વાશિમ" }, aliases: ["washim", "વાશિમ"] },
      ],
    };
    const guComparison = {
      ...comparison,
      crop: { id: "onion", labels: { en: "Onion", hi: "प्याज़", mr: "कांदा", gu: "ડુંગળી" } },
    };

    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/health")) {
        return new Response(
          JSON.stringify({ status: "ok", optional_tts_configured: true, official_mandi_data_configured: false }),
          { status: 200 },
        );
      }
      if (url.endsWith("/api/demo-data")) return new Response(JSON.stringify(guDemoData), { status: 200 });
      if (url.endsWith("/api/voices")) {
        return new Response(
          JSON.stringify({
            voices: [
              { id: "v-en", name: "Krishna", language: "en", language_name: "Indian English", gender: "male", tagline: "Warm" },
              { id: "v-hi", name: "Sneha", language: "hi", language_name: "Hindi", gender: "female", tagline: "Clear" },
              { id: "v-gu", name: "Amit", language: "gu", language_name: "Gujarati", gender: "male", tagline: "Friendly" },
            ],
            count: 3,
            default_voice_ids: { "en-IN": "v-en", "hi-IN": "v-hi", "gu-IN": "v-gu" },
          }),
          { status: 200 },
        );
      }
      if (url.endsWith("/api/compare")) return new Response(JSON.stringify(guComparison), { status: 200 });
      if (url.endsWith("/api/tts")) {
        ttsCalls.push(JSON.parse(String(init?.body ?? "{}")) as { text: string; language: string; voice_id: string | null });
        return new Response(new Blob(["fake-mp3"], { type: "audio/mpeg" }), { status: 200 });
      }
      return new Response(null, { status: 404 });
    }));

    render(<App />);
    const voiceSelect = await screen.findByLabelText("Voice");
    await user.selectOptions(voiceSelect, "v-en");
    expect(voiceSelect).toHaveValue("v-en");

    // Switch Language to Gujarati: UI translates, html lang updates, incompatible English voice clears.
    await user.selectOptions(screen.getByLabelText("Language"), "gu-IN");
    expect(document.documentElement.lang).toBe("gu-IN");
    expect(screen.getByRole("heading", { name: "તમારો પાક. તમારી બે મંડી. એક સ્પષ્ટ સરખામણી." })).toBeInTheDocument();
    expect(screen.getByLabelText("અવાજ")).toHaveValue("");

    await user.click(screen.getByRole("button", { name: "નમૂનો પ્રશ્ન અજમાવો" }));
    expect(await screen.findByRole("heading", { name: "માહિતી તપાસો" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "આગળ વધો" }));

    expect(await screen.findByRole("heading", { name: "સરખામણી માટે તૈયાર?" })).toBeVisible();
    expect(screen.getByText(/ડુંગળી, 10 ક્વિન્ટલ, અકોલા — વાશિમ/)).toBeInTheDocument();
    expect(ttsCalls.at(-1)).toMatchObject({
      language: "gu-IN",
      voice_id: null,
    });
    expect(ttsCalls.at(-1)?.text).toContain("ડુંગળી");

    await user.click(screen.getByRole("button", { name: "હા, સરખામણી કરો" }));
    expect(await screen.findByRole("heading", { name: "વધુ અંદાજિત ચોખ્ખી રકમ વાશિમ" })).toBeVisible();
    expect(ttsCalls.at(-1)).toMatchObject({
      language: "gu-IN",
      voice_id: null,
    });
    expect(ttsCalls.at(-1)?.text).toContain("વધુ અંદાજિત ચોખ્ખી રકમ વાશિમ");

    // Switching Language on the Result screen to Hindi updates UI and speaks Hindi immediately.
    await user.selectOptions(screen.getByLabelText("ભાષા"), "hi-IN");
    expect(document.documentElement.lang).toBe("hi-IN");
    expect(screen.getByRole("heading", { name: "अधिक अनुमानित शुद्ध राशि वाशिम" })).toBeVisible();
    expect(ttsCalls.at(-1)).toMatchObject({
      language: "hi-IN",
      voice_id: null,
    });
    expect(ttsCalls.at(-1)?.text).toContain("प्याज़");
    expect(ttsCalls.at(-1)?.text).toContain("अधिक अनुमानित शुद्ध राशि वाशिम");
  });

  it("localizes common All-India crops and states in Hindi and Gujarati Live results", async () => {
    const user = userEvent.setup();
    const liveCatalog = {
      states: ["Gujarat", "Madhya Pradesh"],
      crops: ["Wheat"],
      markets: [
        { market: "Gondal APMC", district: "Rajkot", state: "Gujarat", crop_indices: [0] },
        { market: "Indore APMC", district: "Indore", state: "Madhya Pradesh", crop_indices: [0] },
      ],
    };
    const ttsCalls: Array<{ text: string; language: string }> = [];

    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/api/demo-data")) return new Response(JSON.stringify(demoData), { status: 200 });
      if (url.endsWith("/health")) {
        return new Response(
          JSON.stringify({ status: "ok", optional_tts_configured: true, official_mandi_data_configured: true }),
          { status: 200 },
        );
      }
      if (url.endsWith("/api/voices")) {
        return new Response(JSON.stringify({ voices: [], count: 0, default_voice_ids: {} }), { status: 200 });
      }
      if (url.endsWith("/api/live-catalog")) return new Response(JSON.stringify(liveCatalog), { status: 200 });
      if (url.endsWith("/api/compare")) {
        return new Response(
          JSON.stringify({
            ...comparison,
            data_status: "official_daily",
            crop: { id: "Wheat", labels: { en: "Wheat", hi: "गेहूँ", mr: "गहू", gu: "ઘઉં" } },
            results: [
              { mandi_id: "Gondal APMC", mandi_name: "Gondal APMC (Gujarat)", price_per_quintal_inr: 2650, gross_proceeds_inr: 26500, transport_cost_per_lot_inr: 0, estimated_net_proceeds_inr: 26500, variety: "Lokwan" },
              { mandi_id: "Indore APMC", mandi_name: "Indore APMC (Madhya Pradesh)", price_per_quintal_inr: 2900, gross_proceeds_inr: 29000, transport_cost_per_lot_inr: 0, estimated_net_proceeds_inr: 29000, variety: "Sharbati" },
            ],
            recommended_mandi_id: "Indore APMC",
            net_difference_inr: 2500,
          }),
          { status: 200 },
        );
      }
      if (url.endsWith("/api/tts")) {
        ttsCalls.push(JSON.parse(String(init?.body ?? "{}")) as { text: string; language: string });
        return new Response(new Blob(["fake-mp3"], { type: "audio/mpeg" }), { status: 200 });
      }
      return new Response(null, { status: 404 });
    }));

    render(<App />);
    const modeSelect = await screen.findByLabelText("Data mode");
    await waitFor(() => expect((screen.getByRole("option", { name: "Live daily prices" }) as HTMLOptionElement).disabled).toBe(false));
    await user.selectOptions(modeSelect, "live");
    await user.selectOptions(screen.getByLabelText("Language"), "gu-IN");
    await user.click(screen.getByRole("button", { name: "માહિતી ભરો" }));
    await user.type(screen.getByLabelText("પાક"), "Wheat");
    await user.type(screen.getByLabelText("જથ્થો"), "10");
    await user.type(screen.getByLabelText("પહેલી મંડી"), "Gondal APMC (Rajkot, Gujarat)");
    await user.type(screen.getByLabelText("બીજી મંડી"), "Indore APMC (Indore, Madhya Pradesh)");
    await user.click(screen.getByRole("button", { name: "આગળ વધો" }));

    expect(screen.getByText(/ઘઉં, 10 ક્વિન્ટલ, Gondal APMC \(Rajkot, ગુજરાત\) — Indore APMC \(Indore, મધ્ય પ્રદેશ\)/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "હા, સરખામણી કરો" }));
    expect(await screen.findByRole("heading", { name: "વધુ અંદાજિત ચોખ્ખી રકમ Indore APMC (મધ્ય પ્રદેશ)" })).toBeVisible();
    expect(screen.getByText("ઘઉં")).toBeInTheDocument();
    expect(screen.getAllByText("જાત")).toHaveLength(2);
    expect(ttsCalls.at(-1)?.language).toBe("gu-IN");
    expect(ttsCalls.at(-1)?.text).toContain("ઘઉં");
    expect(ttsCalls.at(-1)?.text).toContain("મધ્ય પ્રદેશ");
  });
});
