import type { Language, SpeechLanguage } from "./types";

export interface SpeechLanguageOption {
  code: SpeechLanguage;
  name: string;
  nativeName: string;
}

// India's 22 scheduled languages, plus Indian English. Recognition support
// still depends on the browser/OS speech service in use.
export const indianSpeechLanguages: SpeechLanguageOption[] = [
  { code: "as-IN", name: "Assamese", nativeName: "অসমীয়া" },
  { code: "bn-IN", name: "Bengali", nativeName: "বাংলা" },
  { code: "brx-IN", name: "Bodo", nativeName: "बड़ो" },
  { code: "doi-IN", name: "Dogri", nativeName: "डोगरी" },
  { code: "en-IN", name: "Indian English", nativeName: "English" },
  { code: "gu-IN", name: "Gujarati", nativeName: "ગુજરાતી" },
  { code: "hi-IN", name: "Hindi", nativeName: "हिंदी" },
  { code: "kn-IN", name: "Kannada", nativeName: "ಕನ್ನಡ" },
  { code: "ks-IN", name: "Kashmiri", nativeName: "کٲشُر" },
  { code: "kok-IN", name: "Konkani", nativeName: "कोंकणी" },
  { code: "mai-IN", name: "Maithili", nativeName: "मैथिली" },
  { code: "ml-IN", name: "Malayalam", nativeName: "മലയാളം" },
  { code: "mni-IN", name: "Manipuri", nativeName: "ꯃꯤꯇꯩ ꯂꯣꯟ" },
  { code: "mr-IN", name: "Marathi", nativeName: "मराठी" },
  { code: "ne-IN", name: "Nepali", nativeName: "नेपाली" },
  { code: "or-IN", name: "Odia", nativeName: "ଓଡ଼ିଆ" },
  { code: "pa-IN", name: "Punjabi", nativeName: "ਪੰਜਾਬੀ" },
  { code: "sa-IN", name: "Sanskrit", nativeName: "संस्कृतम्" },
  { code: "sat-IN", name: "Santali", nativeName: "ᱥᱟᱱᱛᱟᱲᱤ" },
  { code: "sd-IN", name: "Sindhi", nativeName: "سنڌي" },
  { code: "ta-IN", name: "Tamil", nativeName: "தமிழ்" },
  { code: "te-IN", name: "Telugu", nativeName: "తెలుగు" },
  { code: "ur-IN", name: "Urdu", nativeName: "اردو" },
];

export const uiLanguageForSpeech: Partial<Record<SpeechLanguage, Language>> = {
  "en-IN": "en",
  "hi-IN": "hi",
  "mr-IN": "mr",
  "gu-IN": "gu",
};

export function initialSpeechLanguage(): SpeechLanguage {
  const browserLocale = navigator.language;
  const exact = indianSpeechLanguages.find((item) => item.code.toLowerCase() === browserLocale.toLowerCase());
  if (exact) return exact.code;
  const base = browserLocale.split("-")[0].toLowerCase();
  return indianSpeechLanguages.find((item) => item.code.startsWith(`${base}-`))?.code ?? "hi-IN";
}

export function detectSpeechLanguage(text: string): SpeechLanguage | null {
  if (/[ꯀ-꯿]/u.test(text)) return "mni-IN";
  if (/[᱐-᱿]/u.test(text)) return "sat-IN";
  if (/[ഀ-ൿ]/u.test(text)) return "ml-IN";
  if (/[ಀ-೿]/u.test(text)) return "kn-IN";
  if (/[ఀ-౿]/u.test(text)) return "te-IN";
  if (/[஀-௿]/u.test(text)) return "ta-IN";
  if (/[଀-୿]/u.test(text)) return "or-IN";
  if (/[઀-૿]/u.test(text)) return "gu-IN";
  if (/[਀-੿]/u.test(text)) return "pa-IN";
  if (/[ঀ-৿]/u.test(text)) return /[ৰৱ]/u.test(text) ? "as-IN" : "bn-IN";
  if (/[؀-ۿ]/u.test(text)) {
    if (/[ٹڈڑںھ]/u.test(text)) return "ur-IN";
    if (/[ڄڳڻ]/u.test(text)) return "sd-IN";
    return "ks-IN";
  }
  if (/[ऀ-ॿ]/u.test(text)) {
    if (/[ळऴ]/u.test(text) || /(आहे|आणि|साठी|करा|कांदा|कांद्या|कापूस|टोमॅटो|दहा|दोन|पाच|बारा|वीस|तुलना)/u.test(text)) return "mr-IN";
    if (/(अछि|छैक|लेल)/u.test(text)) return "mai-IN";
    if (/(अस्ति|भवति|कृपया)/u.test(text)) return "sa-IN";
    if (/(छन्|लागि|गर्नुहोस्)/u.test(text)) return "ne-IN";
    return "hi-IN";
  }
  if (/[A-Za-z]/u.test(text)) return "en-IN";
  return null;
}
