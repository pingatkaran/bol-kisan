import type { DemoData, DraftRequest, LiveCatalogResponse } from "../types";

const numberWords: Array<[string, number]> = [
  ["twenty five", 25],
  ["पंचवीस", 25],
  ["पच्चीस", 25],
  ["પચ્ચીસ", 25],
  ["hundred", 100],
  ["शंभर", 100],
  ["सौ", 100],
  ["સો", 100],
  ["twenty", 20],
  ["वीस", 20],
  ["बीस", 20],
  ["વીસ", 20],
  ["fifteen", 15],
  ["पंधरा", 15],
  ["पंद्रह", 15],
  ["પંદર", 15],
  ["twelve", 12],
  ["बारा", 12],
  ["बारह", 12],
  ["બાર", 12],
  ["eleven", 11],
  ["अकरा", 11],
  ["ग्यारह", 11],
  ["અગિયાર", 11],
  ["thirty", 30],
  ["तीस", 30],
  ["ત્રીસ", 30],
  ["forty", 40],
  ["चाळीस", 40],
  ["चालीस", 40],
  ["ચાળીસ", 40],
  ["fifty", 50],
  ["पन्नास", 50],
  ["पचास", 50],
  ["પચાસ", 50],
  ["ten", 10],
  ["दहा", 10],
  ["दस", 10],
  ["દસ", 10],
  ["nine", 9],
  ["नऊ", 9],
  ["नौ", 9],
  ["નવ", 9],
  ["eight", 8],
  ["आठ", 8],
  ["આઠ", 8],
  ["seven", 7],
  ["सात", 7],
  ["સાત", 7],
  ["six", 6],
  ["सहा", 6],
  ["छह", 6],
  ["છ", 6],
  ["five", 5],
  ["पाच", 5],
  ["पाँच", 5],
  ["पांच", 5],
  ["પાંચ", 5],
  ["four", 4],
  ["चार", 4],
  ["ચાર", 4],
  ["three", 3],
  ["तीन", 3],
  ["ત્રણ", 3],
  ["two", 2],
  ["दोन", 2],
  ["दो", 2],
  ["બે", 2],
  ["one", 1],
  ["एक", 1],
  ["એક", 1],
  ["half", 0.5],
  ["अर्धा", 0.5],
  ["आधा", 0.5],
  ["અડધો", 0.5],
  ["અડધી", 0.5],
];

const DEVANAGARI_DIGITS = "०१२३४५६७८९";
const GUJARATI_DIGITS = "૦૧૨૩૪૫૬૭૮૯";

function normalizeTranscript(transcript: string): string {
  const asciiDigits = transcript
    .replace(/[०-९]/g, (digit) => String(DEVANAGARI_DIGITS.indexOf(digit)))
    .replace(/[૦-૯]/g, (digit) => String(GUJARATI_DIGITS.indexOf(digit)));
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

  // Allow Devanagari and Gujarati case/postposition suffixes (e.g. कांदा -> कांद्यासाठी, અકોલા -> અકોલામાં).
  if (/[\u0900-\u097F\u0A80-\u0AFF]/.test(normalizedAlias) && normalizedAlias.length >= 3) {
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

const LIVE_CROP_ALIASES: Array<[string, string[]]> = [
  ["Onion", ["onion", "प्याज", "प्याज़", "कांदा", "कांद्या", "ડુંગળી", "કાંદા", "kanda"]],
  ["Tomato", ["tomato", "टमाटर", "टोमॅटो", "ટામેટા", "ટામેટું", "tamatar"]],
  ["Cotton", ["cotton", "कपास", "कापूस", "કપાસ", "kapas"]],
  ["Wheat", ["wheat", "गेहूं", "गेहूँ", "गहू", "ઘઉં", "gehu", "gahu"]],
  ["Potato", ["potato", "आलू", "बटाटा", "બટાકા", "બટાટા", "batata", "aloo"]],
  ["Soyabean", ["soyabean", "soybean", "सोयाबीन", "સોયાબીન"]],
  ["Paddy(Dhan)(Common)", ["paddy", "धान", "भात", "ડાંગર", "rice", "चावल", "तांदूळ", "ચોખા"]],
  ["Rice", ["rice", "चावल", "तांदूळ", "ચોખા"]],
  ["Maize", ["maize", "corn", "मक्का", "मका", "મકાઈ"]],
  ["Mustard", ["mustard", "सरसों", "मोहरी", "રાઈ"]],
  ["Groundnut", ["groundnut", "peanut", "मूंगफली", "मूँगफली", "भुईमूग", "મગફળી"]],
  ["Garlic", ["garlic", "लहसुन", "लसूण", "લસણ"]],
  ["Cummin Seed(Jeera)", ["cumin", "jeera", "जीरा", "जिरे", "જીરું"]],
  ["Castor Seed", ["castor", "अरंडी", "एरंडी", "એરંડા"]],
  ["Bengal Gram(Gram)(Whole)", ["gram", "chana", "चना", "हरभरा", "ચણા"]],
  ["Banana", ["banana", "केला", "केळी", "કેળા"]],
  ["Apple", ["apple", "सेब", "सफरचंद", "સફરજન"]],
];

function stripMarketAffixes(value: string): string {
  return value
    .replace(/\([^)]*\)/g, " ")
    .replace(/\b(apmc|market|committee|sub yard|frui|veg|krishi|mandi)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseTranscript(
  transcript: string,
  data: DemoData,
  liveCatalog?: LiveCatalogResponse | null,
): DraftRequest {
  const normalized = normalizeTranscript(transcript);
  const demoCrop = data.crops.find((item) => findEarliestAliasIndex(normalized, item.aliases) !== -1);

  let resolvedCropId = demoCrop?.id ?? "";
  if (liveCatalog && liveCatalog.crops.length > 0) {
    if (demoCrop) {
      const exactLive = liveCatalog.crops.find((c) => c.toLowerCase() === demoCrop.labels.en.toLowerCase());
      resolvedCropId = exactLive ?? demoCrop.labels.en;
    } else {
      let bestIdx = -1;
      for (const [targetName, aliases] of LIVE_CROP_ALIASES) {
        if (!liveCatalog.crops.includes(targetName)) continue;
        const pos = findEarliestAliasIndex(normalized, aliases);
        if (pos !== -1 && (bestIdx === -1 || pos < bestIdx)) {
          bestIdx = pos;
          resolvedCropId = targetName;
        }
      }
      if (!resolvedCropId) {
        for (const cropName of liveCatalog.crops) {
          const base = cropName.split("(")[0].trim().toLowerCase();
          if (base.length < 3) continue;
          const pos = findTermIndex(normalized, base);
          if (pos !== -1 && (bestIdx === -1 || pos < bestIdx)) {
            bestIdx = pos;
            resolvedCropId = cropName;
          }
        }
      }
    }
  }

  let matchedMandiA = "";
  let matchedMandiB = "";
  let matchedStateA: string | undefined;
  let matchedStateB: string | undefined;

  if (liveCatalog && liveCatalog.markets.length > 0) {
    const liveMatches: Array<{ value: string; state: string; index: number }> = [];
    const seenMarkets = new Set<string>();
    for (const demoMandi of data.mandis) {
      const pos = findEarliestAliasIndex(normalized, demoMandi.aliases);
      if (pos !== -1) {
        const hit = liveCatalog.markets.find(
          (m) => stripMarketAffixes(m.market).toLowerCase() === demoMandi.labels.en.toLowerCase()
            || m.district.toLowerCase() === demoMandi.labels.en.toLowerCase(),
        );
        if (hit) {
          const formatted = `${hit.market} (${hit.district}, ${hit.state})`;
          if (!seenMarkets.has(formatted)) {
            seenMarkets.add(formatted);
            liveMatches.push({ value: formatted, state: hit.state, index: pos });
          }
        }
      }
    }
    for (const item of liveCatalog.markets) {
      const root = stripMarketAffixes(item.market);
      const candidates = [item.market, root, item.district].filter((term) => term.length >= 4);
      const pos = findEarliestAliasIndex(normalized, candidates);
      if (pos !== -1) {
        const formatted = `${item.market} (${item.district}, ${item.state})`;
        if (!seenMarkets.has(formatted)) {
          seenMarkets.add(formatted);
          liveMatches.push({ value: formatted, state: item.state, index: pos });
        }
      }
    }
    liveMatches.sort((a, b) => a.index - b.index);
    if (liveMatches[0]) {
      matchedMandiA = liveMatches[0].value;
      matchedStateA = liveMatches[0].state;
    }
    if (liveMatches[1]) {
      matchedMandiB = liveMatches[1].value;
      matchedStateB = liveMatches[1].state;
    }
  } else {
    const matchedMandis = data.mandis
      .map((item) => ({ id: item.id, index: findEarliestAliasIndex(normalized, item.aliases) }))
      .filter((entry) => entry.index !== -1)
      .sort((a, b) => a.index - b.index);
    matchedMandiA = matchedMandis[0]?.id ?? "";
    matchedMandiB = matchedMandis[1]?.id ?? "";
  }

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
    findTermIndex(normalized, "किग्रॅ") !== -1 ||
    findTermIndex(normalized, "કિલો") !== -1 ||
    findTermIndex(normalized, "કિલોગ્રામ") !== -1 ||
    findTermIndex(normalized, "કિગ્રા") !== -1;

  const mentionsQuintal =
    findTermIndex(normalized, "quintal") !== -1 ||
    findTermIndex(normalized, "quintals") !== -1 ||
    findTermIndex(normalized, "qtl") !== -1 ||
    findTermIndex(normalized, "क्विंटल") !== -1 ||
    findTermIndex(normalized, "ક્વિન્ટલ") !== -1;

  const quantityUnit = mentionsKg && !mentionsQuintal ? "kg" : "quintal";

  return {
    crop_id: resolvedCropId,
    quantity,
    quantity_unit: quantityUnit,
    quantity_unit_confirmed: mentionsKg || mentionsQuintal,
    mandi_a_id: matchedMandiA,
    mandi_b_id: matchedMandiB,
    state_a: matchedStateA,
    state_b: matchedStateB,
    transcript,
  };
}
