import type { DemoData, DraftRequest } from "../types";

const numberWords: Record<string, number> = {
  one: 1,
  two: 2,
  five: 5,
  ten: 10,
  twelve: 12,
  twenty: 20,
  एक: 1,
  दोन: 2,
  दो: 2,
  पाच: 5,
  पाँच: 5,
  दहा: 10,
  दस: 10,
  बारा: 12,
  बारह: 12,
  वीस: 20,
  बीस: 20,
};

export function parseTranscript(transcript: string, data: DemoData): DraftRequest {
  const normalized = transcript.toLocaleLowerCase().replace(/[,?]/g, " ").replace(/\s+/g, " ").trim();
  const crop = data.crops.find((item) => item.aliases.some((alias) => normalized.includes(alias.toLocaleLowerCase())));
  const matchedMandis = data.mandis.filter((item) =>
    item.aliases.some((alias) => normalized.includes(alias.toLocaleLowerCase())),
  );
  const numeric = normalized.match(/\b\d+(?:\.\d+)?\b/)?.[0];
  const wordNumber = Object.entries(numberWords).find(([word]) => normalized.includes(word))?.[1];
  const quantity = numeric ?? (wordNumber ? String(wordNumber) : "");
  const mentionsKg = /\bkg\b|kilogram|किलो|किलोग्राम/.test(normalized);
  const mentionsQuintal = /quintal|क्विंटल/.test(normalized);
  const quantityUnit = mentionsKg ? "kg" : "quintal";

  return {
    crop_id: crop?.id ?? "",
    quantity,
    quantity_unit: quantityUnit,
    quantity_unit_confirmed: mentionsKg || mentionsQuintal,
    mandi_a_id: matchedMandis[0]?.id ?? "",
    mandi_b_id: matchedMandis[1]?.id ?? "",
    transcript,
  };
}
