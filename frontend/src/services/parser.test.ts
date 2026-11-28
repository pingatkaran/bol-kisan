import { describe, expect, it } from "vitest";
import { parseTranscript } from "./parser";
import type { DemoData } from "../types";

const data = {
  crops: [{ id: "onion", labels: { en: "Onion", hi: "प्याज़", mr: "कांदा" }, aliases: ["onion", "प्याज़", "कांदा"], markets: {} }],
  mandis: [
    { id: "akola", labels: { en: "Akola", hi: "अकोला", mr: "अकोला" }, aliases: ["akola", "अकोला"] },
    { id: "washim", labels: { en: "Washim", hi: "वाशिम", mr: "वाशिम" }, aliases: ["washim", "वाशिम"] },
  ],
} as DemoData;

describe("sample phrase parser", () => {
  it("extracts the complete English sample", () => {
    const result = parseTranscript("Compare onion, ten quintals, Akola and Washim", data);
    expect(result).toMatchObject({
      crop_id: "onion",
      quantity: "10",
      quantity_unit: "quintal",
      quantity_unit_confirmed: true,
      mandi_a_id: "akola",
      mandi_b_id: "washim",
    });
  });

  it("leaves an unstated unit unconfirmed", () => {
    const result = parseTranscript("Onion ten Akola Washim", data);
    expect(result.quantity).toBe("10");
    expect(result.quantity_unit_confirmed).toBe(false);
  });
});
