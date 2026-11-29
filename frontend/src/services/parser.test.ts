import { describe, expect, it } from "vitest";
import { parseTranscript } from "./parser";
import type { DemoData } from "../types";

const data = {
  crops: [
    { id: "onion", labels: { en: "Onion", hi: "प्याज़", mr: "कांदा" }, aliases: ["onion", "प्याज", "प्याज़", "कांदा", "कांद्या", "कांद्यासाठी"], markets: {} },
    { id: "cotton", labels: { en: "Cotton", hi: "कपास", mr: "कापूस" }, aliases: ["cotton", "कपास", "कापूस"], markets: {} },
  ],
  mandis: [
    { id: "akola", labels: { en: "Akola", hi: "अकोला", mr: "अकोला" }, aliases: ["akola", "अकोला", "अकोल्यात"] },
    { id: "washim", labels: { en: "Washim", hi: "वाशिम", mr: "वाशिम" }, aliases: ["washim", "वाशिम", "वाशिमची"] },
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

  it("extracts the built-in Hindi sample", () => {
    const result = parseTranscript("दस क्विंटल प्याज़ के लिए अकोला और वाशिम की तुलना करें", data);
    expect(result).toMatchObject({
      crop_id: "onion",
      quantity: "10",
      quantity_unit: "quintal",
      quantity_unit_confirmed: true,
      mandi_a_id: "akola",
      mandi_b_id: "washim",
    });
  });

  it("extracts the built-in Marathi sample with inflected crop and mandi words", () => {
    const result = parseTranscript("दहा क्विंटल कांद्यासाठी अकोला आणि वाशिमची तुलना करा", data);
    expect(result).toMatchObject({
      crop_id: "onion",
      quantity: "10",
      quantity_unit: "quintal",
      quantity_unit_confirmed: true,
      mandi_a_id: "akola",
      mandi_b_id: "washim",
    });
  });

  it("preserves comma-formatted quantities and spoken mandi order", () => {
    const result = parseTranscript("Compare cotton, 1,000 kg, Washim and Akola", data);
    expect(result).toMatchObject({
      crop_id: "cotton",
      quantity: "1000",
      quantity_unit: "kg",
      quantity_unit_confirmed: true,
      mandi_a_id: "washim",
      mandi_b_id: "akola",
    });
  });

  it("does not match number words inside unrelated English words", () => {
    const result = parseTranscript("Compare cotton, listen to Washim and Akola", data);
    expect(result.crop_id).toBe("cotton");
    expect(result.quantity).toBe("");
  });

  it("parses Devanagari numerals", () => {
    const result = parseTranscript("१५ क्विंटल कांदा अकोला वाशिम", data);
    expect(result).toMatchObject({
      crop_id: "onion",
      quantity: "15",
      quantity_unit: "quintal",
      quantity_unit_confirmed: true,
    });
  });

  const minimalMarathiData = {
    crops: [
      { id: "onion", labels: { en: "Onion", hi: "प्याज़", mr: "कांदा" }, aliases: ["कांदा"], markets: {} },
      { id: "cotton", labels: { en: "Cotton", hi: "कपास", mr: "कापूस" }, aliases: ["कापूस"], markets: {} },
    ],
    mandis: [
      { id: "akola", labels: { en: "Akola", hi: "अकोला", mr: "अकोला" }, aliases: ["अकोला"] },
      { id: "washim", labels: { en: "Washim", hi: "वाशिम", mr: "वाशिम" }, aliases: ["वाशिम"] },
    ],
  } as DemoData;

  it("extracts the built-in Marathi sample even with only base aliases", () => {
    const result = parseTranscript("दहा क्विंटल कांद्यासाठी अकोला आणि वाशिमची तुलना करा", minimalMarathiData);
    expect(result).toMatchObject({
      crop_id: "onion",
      quantity: "10",
      quantity_unit: "quintal",
      quantity_unit_confirmed: true,
      mandi_a_id: "akola",
      mandi_b_id: "washim",
    });
  });

  it("extracts inflected cotton and Akola forms from base aliases", () => {
    const result = parseTranscript("दहा क्विंटल कापसासाठी अकोल्यात आणि वाशिम", minimalMarathiData);
    expect(result).toMatchObject({
      crop_id: "cotton",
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
