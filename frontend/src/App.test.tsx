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
});
