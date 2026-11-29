import { describe, expect, it } from "vitest";
import { detectSpeechLanguage, indianSpeechLanguages } from "./speechLanguages";

describe("Indian speech languages", () => {
  it("offers all scheduled Indian languages plus Indian English", () => {
    expect(indianSpeechLanguages).toHaveLength(23);
  });

  it.each([
    ["दहा क्विंटल कांदा", "mr-IN"],
    ["दस क्विंटल प्याज़", "hi-IN"],
    ["பத்து குவிண்டால் வெங்காயம்", "ta-IN"],
    ["పది క్వింటాళ్ల ఉల్లిపాయ", "te-IN"],
    ["ಹತ್ತು ಕ್ವಿಂಟಲ್ ಈರುಳ್ಳಿ", "kn-IN"],
    ["പത്ത് ക്വിന്റൽ ഉള്ളി", "ml-IN"],
    ["દસ ક્વિન્ટલ ડુંગળી", "gu-IN"],
    ["দশ কুইন্টাল পেঁয়াজ", "bn-IN"],
    ["ਦਸ ਕੁਇੰਟਲ ਪਿਆਜ਼", "pa-IN"],
    ["Compare ten quintals of onion", "en-IN"],
  ])("detects %s", (text, expected) => {
    expect(detectSpeechLanguage(text)).toBe(expected);
  });
});
