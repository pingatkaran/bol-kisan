import type { DemoData, DraftRequest } from "../types";

const numberWords: Array<[string, number]> = [
  ["twenty five", 25],
  ["पंचवीस", 25],
  ["पच्चीस", 25],
  ["hundred", 100],
  ["शंभर", 100],
  ["सौ", 100],
  ["twenty", 20],
  ["वीस", 20],
  ["बीस", 20],
  ["fifteen", 15],
  ["पंधरा", 15],
  ["पंद्रह", 15],
  ["twelve", 12],
  ["बारा", 12],
  ["बारह", 12],
  ["eleven", 11],
  ["अकरा", 11],
  ["ग्यारह", 11],
  ["thirty", 30],
  ["तीस", 30],
  ["forty", 40],
  ["चाळीस", 40],
  ["चालीस", 40],
  ["fifty", 50],
  ["पन्नास", 50],
  ["पचास", 50],
  ["ten", 10],
  ["दहा", 10],
  ["दस", 10],
  ["nine", 9],
  ["नऊ", 9],
  ["नौ", 9],
  ["eight", 8],
  ["आठ", 8],
  ["seven", 7],
  ["सात", 7],
  ["six", 6],
  ["सहा", 6],
  ["छह", 6],
  ["five", 5],
  ["पाच", 5],
  ["पाँच", 5],
  ["पांच", 5],
  ["four", 4],
  ["चार", 4],
  ["three", 3],
  ["तीन", 3],
  ["two", 2],
  ["दोन", 2],
  ["दो", 2],
  ["one", 1],
  ["एक", 1],
  ["half", 0.5],
  ["अर्धा", 0.5],
  ["आधा", 0.5],
];

const DEVANAGARI_DIGITS = "०१२३४५६७८९";

function normalizeTranscript(transcript: string): string {
  const asciiDigits = transcript.replace(/[०-९]/g, (digit) => String(DEVANAGARI_DIGITS.indexOf(digit)));
  return asciiDigits
    .toLocaleLowerCase()
    // Join thousand-separated numbers like 1,000 or 1,00,000 before stripping punctuation.
    .replace(/(\d),(?=\d{2,3}(?:[^\d]|$))/g, "$1")
    .replace(/[,?।!]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function findTermIndex(text: string, alias: string): number {
  const normalizedAlias = alias.toLocaleLowerCase().trim();
  if (!normalizedAlias) return -1;

  // Match whole tokens first so short English words never match inside unrelated words.
  const boundaryRegex = new RegExp(`(?:^|[^\\p{L}\\p{N}])(${escapeRegExp(normalizedAlias)})(?=$|[^\\p{L}\\p{N}])`, "u");
  const exactMatch = boundaryRegex.exec(text);
  if (exactMatch) {
    return exactMatch.index + (exactMatch[0].length - exactMatch[1].length);
  }

  // Allow Devanagari case/postposition suffixes and oblique stems (e.g. कांदा -> कांद्यासाठी, अकोला -> अकोल्यात).
  if (/[\u0900-\u097F]/.test(normalizedAlias) && normalizedAlias.length >= 3) {
    const stems = [normalizedAlias];
    if (normalizedAlias.endsWith("ा")) {
      stems.push(`${normalizedAlias.slice(0, -1)}्या`);
    } else if (normalizedAlias.endsWith("ूस")) {
      stems.push(`${normalizedAlias.slice(0, -2)}स`);
    }
    for (const stem of stems) {
      const prefixRegex = new RegExp(`(?:^|[^\\p{L}\\p{N}])(${escapeRegExp(stem)}[\\p{L}\\p{M}]*)`, "u");
      const prefixMatch = prefixRegex.exec(text);
      if (prefixMatch) {
        return prefixMatch.index + (prefixMatch[0].length - prefixMatch[1].length);
      }
    }
  }

  return -1;
}

function findEarliestAliasIndex(text: string, aliases: string[]): number {
  let earliest = -1;
  for (const alias of aliases) {
    const index = findTermIndex(text, alias);
    if (index !== -1 && (earliest === -1 || index < earliest)) {
      earliest = index;
    }
  }
  return earliest;
}

export function parseTranscript(transcript: string, data: DemoData): DraftRequest {
  const normalized = normalizeTranscript(transcript);
  const crop = data.crops.find((item) => findEarliestAliasIndex(normalized, item.aliases) !== -1);

  const matchedMandis = data.mandis
    .map((item) => ({ id: item.id, index: findEarliestAliasIndex(normalized, item.aliases) }))
    .filter((entry) => entry.index !== -1)
    .sort((a, b) => a.index - b.index);

  const numericMatch = /(?:^|[^\p{L}\p{N}])(\d+(?:\.\d+)?)(?=$|[^\p{L}\p{N}])/u.exec(normalized);
  const wordNumber = numberWords.find(([word]) => findTermIndex(normalized, word) !== -1)?.[1];
  const quantity = numericMatch?.[1] ?? (wordNumber !== undefined ? String(wordNumber) : "");

  const mentionsKg =
    findTermIndex(normalized, "kg") !== -1 ||
    findTermIndex(normalized, "kgs") !== -1 ||
    findTermIndex(normalized, "kilo") !== -1 ||
    findTermIndex(normalized, "kilos") !== -1 ||
    findTermIndex(normalized, "kilogram") !== -1 ||
    findTermIndex(normalized, "kilograms") !== -1 ||
    findTermIndex(normalized, "किलो") !== -1 ||
    findTermIndex(normalized, "किलोग्राम") !== -1 ||
    findTermIndex(normalized, "किग्रॅ") !== -1;

  const mentionsQuintal =
    findTermIndex(normalized, "quintal") !== -1 ||
    findTermIndex(normalized, "quintals") !== -1 ||
    findTermIndex(normalized, "qtl") !== -1 ||
    findTermIndex(normalized, "क्विंटल") !== -1;

  const quantityUnit = mentionsKg && !mentionsQuintal ? "kg" : "quintal";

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
