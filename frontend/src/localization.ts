import type { Crop, Labels, Language, Mandi } from "./types";

type NonEnglishLanguage = Exclude<Language, "en">;

export const COMMON_CROP_TRANSLATIONS: Record<string, Record<NonEnglishLanguage, string>> = {
  onion: { hi: "प्याज़", mr: "कांदा", gu: "ડુંગળી" },
  cotton: { hi: "कपास", mr: "कापूस", gu: "કપાસ" },
  tomato: { hi: "टमाटर", mr: "टोमॅटो", gu: "ટામેટા" },
  wheat: { hi: "गेहूँ", mr: "गहू", gu: "ઘઉં" },
  potato: { hi: "आलू", mr: "बटाटा", gu: "બટાકા" },
  soyabean: { hi: "सोयाबीन", mr: "सोयाबीन", gu: "સોયાબીન" },
  soybean: { hi: "सोयाबीन", mr: "सोयाबीन", gu: "સોયાબીન" },
  "paddy(dhan)(common)": { hi: "धान", mr: "भात", gu: "ડાંગર" },
  rice: { hi: "चावल", mr: "तांदूळ", gu: "ચોખા" },
  maize: { hi: "मक्का", mr: "मका", gu: "મકાઈ" },
  mustard: { hi: "सरसों", mr: "मोहरी", gu: "રાઈ" },
  groundnut: { hi: "मूँगफली", mr: "भुईमूग", gu: "મગફળી" },
  garlic: { hi: "लहसुन", mr: "लसूण", gu: "લસણ" },
  "cummin seed(jeera)": { hi: "जीरा", mr: "जिरे", gu: "જીરું" },
  "castor seed": { hi: "अरंडी", mr: "एरंडी", gu: "એરંડા" },
  banana: { hi: "केला", mr: "केळी", gu: "કેળા" },
  apple: { hi: "सेब", mr: "सफरचंद", gu: "સફરજન" },
  "green chilli": { hi: "हरी मिर्च", mr: "हिरवी मिरची", gu: "લીલા મરચા" },
  "coriander(leaves)": { hi: "हरा धनिया", mr: "कोथिंबीर", gu: "લીલા ધાણા" },
  "coriander seed": { hi: "धनिया", mr: "धणे", gu: "ધાણા" },
  turmeric: { hi: "हल्दी", mr: "हळद", gu: "હળદર" },
  "bengal gram(gram)(whole)": { hi: "चना", mr: "हरभरा", gu: "ચણા" },
  "arhar (tur/red gram)(whole)": { hi: "अरहर (तूर)", mr: "तूर", gu: "તુવેર" },
  "green gram (moong)(whole)": { hi: "मूँग", mr: "मूग", gu: "મગ" },
  "black gram (urd beans)(whole)": { hi: "उड़द", mr: "उडीद", gu: "અડદ" },
  "bajra(pearl millet/cumbu)": { hi: "बाजरा", mr: "बाजरी", gu: "બાજરી" },
  "jowar(sorghum)": { hi: "ज्वार", mr: "ज्वारी", gu: "જુવાર" },
  brinjal: { hi: "बैंगन", mr: "वांगी", gu: "રીંગણ" },
  cabbage: { hi: "पत्तागोभी", mr: "कोबी", gu: "કોબીજ" },
  cauliflower: { hi: "फूलगोभी", mr: "फ्लॉवर", gu: "ફુલાવર" },
  "bhindi(ladies finger)": { hi: "भिंडी", mr: "भेंडी", gu: "ભીંડા" },
  lemon: { hi: "नींबू", mr: "लिंबू", gu: "લીંબુ" },
  mango: { hi: "आम", mr: "आंबा", gu: "કેરી" },
  pomegranate: { hi: "अनार", mr: "डाळिंब", gu: "દાડમ" },
  "ginger(green)": { hi: "अदरक", mr: "आले", gu: "આદુ" },
  "sesamum(sesame,gingelly,til)": { hi: "तिल", mr: "तीळ", gu: "તલ" },
};

const CROP_TRANSLATION_TO_ENGLISH: Record<string, string> = {
  प्याज: "Onion",
  प्याज़: "Onion",
  कांदा: "Onion",
  ડુંગળી: "Onion",
  कपास: "Cotton",
  कापूस: "Cotton",
  કપાસ: "Cotton",
  टमाटर: "Tomato",
  टोमॅटो: "Tomato",
  ટામેટા: "Tomato",
  टाમેટું: "Tomato",
  गेहूं: "Wheat",
  गेहूँ: "Wheat",
  गहू: "Wheat",
  ઘઉં: "Wheat",
  आलू: "Potato",
  बटाटा: "Potato",
  બટાકા: "Potato",
  બટાટા: "Potato",
  सोयाबीन: "Soyabean",
  સોયાબીન: "Soyabean",
  धान: "Paddy(Dhan)(Common)",
  भात: "Paddy(Dhan)(Common)",
  ડાંગર: "Paddy(Dhan)(Common)",
  चावल: "Rice",
  तांदूळ: "Rice",
  ચોખા: "Rice",
  मक्का: "Maize",
  मका: "Maize",
  મકાઈ: "Maize",
  सरसों: "Mustard",
  मोहरी: "Mustard",
  રાઈ: "Mustard",
  मूंगफली: "Groundnut",
  मूँगफली: "Groundnut",
  भुईमूग: "Groundnut",
  મગફળી: "Groundnut",
  लहसुन: "Garlic",
  लसूण: "Garlic",
  લસણ: "Garlic",
  जीरा: "Cummin Seed(Jeera)",
  जिरे: "Cummin Seed(Jeera)",
  જીરું: "Cummin Seed(Jeera)",
  अरंडी: "Castor Seed",
  एरंडी: "Castor Seed",
  એરંડા: "Castor Seed",
  केला: "Banana",
  केळी: "Banana",
  કેળા: "Banana",
  सेब: "Apple",
  सफरचंद: "Apple",
  સફરજન: "Apple",
  चना: "Bengal Gram(Gram)(Whole)",
  हरभरा: "Bengal Gram(Gram)(Whole)",
  ચણા: "Bengal Gram(Gram)(Whole)",
};

export const INDIAN_STATE_TRANSLATIONS: Record<string, Record<NonEnglishLanguage, string>> = {
  "andhra pradesh": { hi: "आंध्र प्रदेश", mr: "आंध्र प्रदेश", gu: "આંધ્ર પ્રદેશ" },
  "arunachal pradesh": { hi: "अरुणाचल प्रदेश", mr: "अरुणाचल प्रदेश", gu: "અરુણાચલ પ્રદેશ" },
  assam: { hi: "असम", mr: "आसाम", gu: "આસામ" },
  bihar: { hi: "बिहार", mr: "बिहार", gu: "બિહાર" },
  chandigarh: { hi: "चंडीगढ़", mr: "चंदीगड", gu: "ચંદીગઢ" },
  chhattisgarh: { hi: "छत्तीसगढ़", mr: "छत्तीसगड", gu: "છત્તીસગઢ" },
  delhi: { hi: "दिल्ली", mr: "दिल्ली", gu: "દિલ્હી" },
  goa: { hi: "गोवा", mr: "गोवा", gu: "ગોવા" },
  gujarat: { hi: "गुजरात", mr: "गुजरात", gu: "ગુજરાત" },
  haryana: { hi: "हरियाणा", mr: "हरियाणा", gu: "હરિયાણા" },
  "himachal pradesh": { hi: "हिमाचल प्रदेश", mr: "हिमाचल प्रदेश", gu: "હિમાચલ પ્રદેશ" },
  "jammu and kashmir": { hi: "जम्मू और कश्मीर", mr: "जम्मू आणि काश्मीर", gu: "જમ્મુ અને કાશ્મીર" },
  jharkhand: { hi: "झारखंड", mr: "झारखंड", gu: "ઝારખંડ" },
  karnataka: { hi: "कर्नाटक", mr: "कर्नाटक", gu: "કર્ણાટક" },
  kerala: { hi: "केरल", mr: "केरळ", gu: "કેરળ" },
  ladakh: { hi: "लद्दाख", mr: "लडाख", gu: "લદ્દાખ" },
  "madhya pradesh": { hi: "मध्य प्रदेश", mr: "मध्य प्रदेश", gu: "મધ્ય પ્રદેશ" },
  maharashtra: { hi: "महाराष्ट्र", mr: "महाराष्ट्र", gu: "મહારાષ્ટ્ર" },
  manipur: { hi: "मणिपुर", mr: "मणिपूर", gu: "મણિપુર" },
  meghalaya: { hi: "मेघालय", mr: "मेघालय", gu: "મેઘાલય" },
  mizoram: { hi: "मिज़ोरम", mr: "मिझोरम", gu: "મિઝોરમ" },
  nagaland: { hi: "नागालैंड", mr: "नागालँड", gu: "નાગાલેન્ડ" },
  "nct of delhi": { hi: "दिल्ली", mr: "दिल्ली", gu: "દિલ્હી" },
  odisha: { hi: "ओडिशा", mr: "ओडिशा", gu: "ઓડિશા" },
  orissa: { hi: "ओडिशा", mr: "ओडिशा", gu: "ઓડિશા" },
  pondicherry: { hi: "पुडुचेरी", mr: "पुद्दुचेरी", gu: "પુડુચેરી" },
  puducherry: { hi: "पुडुचेरी", mr: "पुद्दुचेरी", gu: "પુડુચેરી" },
  punjab: { hi: "पंजाब", mr: "पंजाब", gu: "પંજાબ" },
  rajasthan: { hi: "राजस्थान", mr: "राजस्थान", gu: "રાજસ્થાન" },
  sikkim: { hi: "सिक्किम", mr: "सिक्कीम", gu: "સિક્કિમ" },
  "tamil nadu": { hi: "तमिलनाडु", mr: "तामिळनाडू", gu: "તમિલનાડુ" },
  telangana: { hi: "तेलंगाना", mr: "तेलंगणा", gu: "તેલંગાણા" },
  tripura: { hi: "त्रिपुरा", mr: "त्रिपुरा", gu: "ત્રિપુરા" },
  "uttar pradesh": { hi: "उत्तर प्रदेश", mr: "उत्तर प्रदेश", gu: "ઉત્તર પ્રદેશ" },
  uttarakhand: { hi: "उत्तराखंड", mr: "उत्तराखंड", gu: "ઉત્તરાખંડ" },
  uttaranchal: { hi: "उत्तराखंड", mr: "उत्तराखंड", gu: "ઉત્તરાખંડ" },
  "west bengal": { hi: "पश्चिम बंगाल", mr: "पश्चिम बंगाल", gu: "પશ્ચિમ બંગાળ" },
};

export function getLocalizedLabel(labels: Labels | undefined, language: Language): string {
  if (!labels) return "";
  return labels[language] || labels.en;
}

export function resolveCropEnglishName(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  return CROP_TRANSLATION_TO_ENGLISH[trimmed.toLocaleLowerCase()] ?? trimmed;
}

export function localizeCropName(
  cropIdOrName: string,
  language: Language,
  demoCrops?: Crop[],
  apiLabels?: Labels,
): string {
  const trimmed = cropIdOrName.trim();
  const normalized = trimmed.toLowerCase();
  const demoMatch = demoCrops?.find(
    (item) => item.id.toLowerCase() === normalized || item.labels.en.toLowerCase() === normalized,
  );
  if (demoMatch) return getLocalizedLabel(demoMatch.labels, language);
  if (apiLabels) {
    const apiCandidate = apiLabels[language];
    if (apiCandidate && (language === "en" || apiCandidate.toLowerCase() !== apiLabels.en.toLowerCase())) {
      return apiCandidate;
    }
  }
  if (language === "en") return apiLabels?.en || trimmed;

  const translation = COMMON_CROP_TRANSLATIONS[normalized];
  if (translation) return translation[language];
  const baseNormalized = normalized.split("(")[0].trim();
  const baseTranslation = COMMON_CROP_TRANSLATIONS[baseNormalized];
  if (baseTranslation) return baseTranslation[language];
  return apiLabels?.[language] || trimmed;
}

export function localizeStateName(stateName: string, language: Language): string {
  const trimmed = stateName.trim();
  if (language === "en" || !trimmed) return trimmed;
  return INDIAN_STATE_TRANSLATIONS[trimmed.toLowerCase()]?.[language] ?? trimmed;
}

export function localizeMandiDisplay(
  mandiId: string | null | undefined,
  fallbackName: string,
  language: Language,
  demoMandis?: Mandi[],
): string {
  const demoMatch = mandiId ? demoMandis?.find((item) => item.id === mandiId) : undefined;
  if (demoMatch) return getLocalizedLabel(demoMatch.labels, language);
  if (language === "en") return fallbackName;

  const twoPartMatch = /^(.+?)\s*\(([^,]+),\s*([^)]+)\)$/.exec(fallbackName.trim());
  if (twoPartMatch) {
    return `${twoPartMatch[1].trim()} (${twoPartMatch[2].trim()}, ${localizeStateName(twoPartMatch[3], language)})`;
  }
  const singleParenMatch = /^(.+?)\s*\(([^)]+)\)$/.exec(fallbackName.trim());
  if (singleParenMatch) {
    return `${singleParenMatch[1].trim()} (${localizeStateName(singleParenMatch[2], language)})`;
  }
  return fallbackName;
}
