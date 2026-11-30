import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { t } from "./i18n";
import { useSpeechRecognition } from "./hooks/useSpeechRecognition";
import type { SpeechRecognitionError } from "./hooks/useSpeechRecognition";
import { useSpeechSynthesis } from "./hooks/useSpeechSynthesis";
import { ApiError, compareMandis, getDemoData, getHealth, getIndianVoices, getLiveCatalog } from "./services/api";
import type { IndianVoice } from "./services/api";
import { parseTranscript } from "./services/parser";
import { detectSpeechLanguage, indianSpeechLanguages, initialSpeechLanguage, uiLanguageForSpeech } from "./speechLanguages";
import {
  getLocalizedLabel,
  localizeCropName,
  localizeMandiDisplay,
  localizeStateName,
  resolveCropEnglishName,
} from "./localization";
import type {
  CompareResponse,
  ConversationStep,
  DataMode,
  DemoData,
  DraftRequest,
  Language,
  LiveCatalogResponse,
  LiveMarketSummary,
  SpeechLanguage,
} from "./types";

const emptyDraft: DraftRequest = {
  crop_id: "",
  quantity: "",
  quantity_unit: "quintal",
  quantity_unit_confirmed: false,
  mandi_a_id: "",
  mandi_b_id: "",
  transcript: "",
};

const samples: Record<Language, string> = {
  en: "Compare onion, ten quintals, Akola and Washim",
  hi: "दस क्विंटल प्याज़ के लिए अकोला और वाशिम की तुलना करें",
  mr: "दहा क्विंटल कांद्यासाठी अकोला आणि वाशिमची तुलना करा",
  gu: "દસ ક્વિન્ટલ ડુંગળી માટે અકોલા અને વાશિમની સરખામણી કરો",
};

const liveSamples: Record<Language, string> = {
  en: "Compare onion, ten quintals, Akola and Amravati",
  hi: "दस क्विंटल प्याज़ के लिए अकोला और अमरावती की तुलना करें",
  mr: "दहा क्विंटल कांद्यासाठी अकोला आणि अमरावतीची तुलना करा",
  gu: "દસ ક્વિન્ટલ ડુંગળી માટે અકોલા અને અમરાવતીની સરખામણી કરો",
};

const locales: Record<Language, SpeechLanguage> = { en: "en-IN", hi: "hi-IN", mr: "mr-IN", gu: "gu-IN" };
const MAX_QUINTALS = 1000;
type ClarificationFieldName = "crop_id" | "quantity" | "quantity_unit" | "mandi_a_id" | "mandi_b_id";

function exceedsMaxQuantity(draft: DraftRequest): boolean {
  const numeric = Number(draft.quantity);
  if (!Number.isFinite(numeric) || numeric <= 0) return false;
  const quintals = draft.quantity_unit === "kg" ? numeric / 100 : numeric;
  return quintals > MAX_QUINTALS;
}

function formatNumber(amount: number, language: Language): string {
  return new Intl.NumberFormat(locales[language]).format(amount);
}

function formatMoney(amount: number, language: Language): string {
  return new Intl.NumberFormat(locales[language], {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);
}

const MARKET_ALIASES: Record<string, string> = {
  amarawati: "amravati",
  amrawati: "amravati",
  "amrawati frui & veg": "amravati",
  "amrawati fruit & veg": "amravati",
  "amravati frui & veg": "amravati",
  "amravati fruit & veg": "amravati",
};

function canonicalMarketKey(value: string): string {
  const cleaned = value
    .toLowerCase()
    .replace(/[-.,/()]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  let normalized = cleaned;
  for (const prefix of ["agricultural produce market committee ", "apmc ", "market committee "]) {
    if (normalized.startsWith(prefix)) {
      normalized = normalized.slice(prefix.length);
      break;
    }
  }
  const stripped = normalized.replace(/\s+(?:market|apmc)$/, "").trim();
  return MARKET_ALIASES[stripped] ?? stripped;
}

function formatLiveMandiLabel(item: LiveMarketSummary): string {
  return `${item.market} (${item.district}, ${item.state})`;
}

function resolveLiveMandi(value: string, liveCatalog: LiveCatalogResponse | null): { market: string; state?: string } {
  const trimmed = value.trim();
  if (!trimmed) return { market: "" };
  const parenMatch = /^(.+?)\s*\([^,]+,\s*([^)]+)\)$/.exec(trimmed);
  const rawMarket = parenMatch ? parenMatch[1].trim() : trimmed;
  const rawState = parenMatch?.[2].trim();
  if (liveCatalog) {
    const exactFormatted = liveCatalog.markets.find((m) => formatLiveMandiLabel(m) === trimmed);
    if (exactFormatted) return { market: exactFormatted.market, state: exactFormatted.state };
    const exactMarket = liveCatalog.markets.find((m) => m.market.toLowerCase() === rawMarket.toLowerCase());
    if (exactMarket) return { market: exactMarket.market, state: rawState ?? exactMarket.state };
    const targetKey = canonicalMarketKey(rawMarket);
    const keyMatches = liveCatalog.markets.filter(
      (m) => canonicalMarketKey(m.market) === targetKey && (!rawState || m.state.toLowerCase() === rawState.toLowerCase()),
    );
    if (keyMatches.length === 1) return { market: keyMatches[0].market, state: keyMatches[0].state };
  }
  return { market: rawMarket, state: rawState };
}

function resolveLiveCrop(value: string, data: DemoData | null, liveCatalog: LiveCatalogResponse | null): string {
  const trimmed = resolveCropEnglishName(value);
  if (!trimmed) return "";
  const demoMatch = data?.crops.find(
    (c) => c.id.toLowerCase() === trimmed.toLowerCase() || c.labels.en.toLowerCase() === trimmed.toLowerCase(),
  );
  if (liveCatalog) {
    const targetName = demoMatch ? demoMatch.labels.en : trimmed;
    const liveExact = liveCatalog.crops.find((c) => c.toLowerCase() === targetName.toLowerCase());
    if (liveExact) return liveExact;
  }
  return demoMatch ? demoMatch.labels.en : trimmed;
}

function buildLiveSubmitDraft(draft: DraftRequest, data: DemoData | null, liveCatalog: LiveCatalogResponse | null): DraftRequest {
  const first = resolveLiveMandi(draft.mandi_a_id, liveCatalog);
  const second = resolveLiveMandi(draft.mandi_b_id, liveCatalog);
  return {
    ...draft,
    crop_id: resolveLiveCrop(draft.crop_id, data, liveCatalog),
    mandi_a_id: first.market,
    state_a: first.state ?? draft.state_a,
    mandi_b_id: second.market,
    state_b: second.state ?? draft.state_b,
  };
}

function App() {
  const [language, setLanguage] = useState<Language>(() => uiLanguageForSpeech[initialSpeechLanguage()] ?? "en");
  const [dataMode, setDataMode] = useState<DataMode>("demo");
  const [speechSelection, setSpeechSelection] = useState<"auto" | SpeechLanguage>("auto");
  const [detectedSpeechLanguage, setDetectedSpeechLanguage] = useState<SpeechLanguage>(initialSpeechLanguage);
  const [step, setStep] = useState<ConversationStep>("welcome");
  const [data, setData] = useState<DemoData | null>(null);
  const [draft, setDraft] = useState<DraftRequest>(emptyDraft);
  const [result, setResult] = useState<CompareResponse | null>(null);
  const [message, setMessage] = useState("");
  const [dataError, setDataError] = useState(false);
  const [enhancedTtsConfigured, setEnhancedTtsConfigured] = useState(false);
  const [officialMandiConfigured, setOfficialMandiConfigured] = useState(false);
  const [liveCatalog, setLiveCatalog] = useState<LiveCatalogResponse | null>(null);
  const [liveStateFilter, setLiveStateFilter] = useState("");
  const [voices, setVoices] = useState<IndianVoice[]>([]);
  const [selectedVoiceId, setSelectedVoiceId] = useState("");
  const [clarifyField, setClarifyField] = useState<ClarificationFieldName>("crop_id");
  const requestController = useRef<AbortController | null>(null);
  const startupController = useRef<AbortController | null>(null);
  const requestSession = useRef(0);
  const mainRef = useRef<HTMLElement | null>(null);
  const languageSelectRef = useRef<HTMLSelectElement | null>(null);
  const [validationAttempted, setValidationAttempted] = useState(false);
  const copy = t(language);
  const activeSpeechLanguage = speechSelection === "auto" ? detectedSpeechLanguage : speechSelection;
  const ttsSpeechLanguage = (uiLanguageForSpeech[activeSpeechLanguage] ? activeSpeechLanguage : locales[language]) as SpeechLanguage;

  useEffect(() => {
    document.documentElement.lang = locales[language];
  }, [language]);

  useEffect(() => {
    const titleMap: Record<ConversationStep, string> = {
      welcome: "Bol Kisan",
      clarify: `${clarificationPrompt(clarifyField, copy)} | Bol Kisan`,
      review: `${copy.reviewTitle} | Bol Kisan`,
      confirm: `${copy.confirmTitle} | Bol Kisan`,
      loading: `${dataMode === "live" ? copy.comparingLive : copy.comparing} | Bol Kisan`,
      result: `${copy.resultTitle} | Bol Kisan`,
      error: `${copy.errorTitle} | Bol Kisan`,
    };
    document.title = titleMap[step];
  }, [clarifyField, copy, dataMode, step]);

  useEffect(() => {
    if (step === "welcome") return;
    window.requestAnimationFrame(() => {
      mainRef.current?.querySelector<HTMLElement>("[data-step-heading]")?.focus();
    });
  }, [step]);

  const startStartupFetch = useCallback((signal: AbortSignal) => {
    const demoPromise = getDemoData(signal).then((nextData) => {
      setData(nextData);
      setDataError(false);
    });

    const healthPromise = getHealth(signal).then((health) => {
      const ttsReady = Boolean(health.optional_tts_configured);
      const mandiReady = Boolean(health.official_mandi_data_configured);
      setEnhancedTtsConfigured(ttsReady);
      setOfficialMandiConfigured(mandiReady);
      if (ttsReady) {
        void getIndianVoices(signal)
          .then((catalog) => setVoices(catalog.voices))
          .catch(() => setVoices([]));
      }
      if (mandiReady) {
        void getLiveCatalog(signal)
          .then((catalog) => setLiveCatalog(catalog))
          .catch(() => setLiveCatalog(null));
      }
    });

    Promise.all([demoPromise, healthPromise]).catch((error: unknown) => {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        setDataError(true);
      }
    });
  }, []);

  const retryStartupData = useCallback(() => {
    startupController.current?.abort();
    const controller = new AbortController();
    startupController.current = controller;
    setDataError(false);
    startStartupFetch(controller.signal);
  }, [startStartupFetch]);

  useEffect(() => {
    const controller = new AbortController();
    startupController.current = controller;
    startStartupFetch(controller.signal);
    return () => {
      controller.abort();
      requestController.current?.abort();
    };
  }, [startStartupFetch]);

  const handleTranscript = useCallback(
    (transcript: string) => {
      if (!data) return;
      if (speechSelection === "auto") {
        const detected = detectSpeechLanguage(transcript);
        if (detected) {
          setDetectedSpeechLanguage(detected);
          const nextUiLanguage = uiLanguageForSpeech[detected];
          if (nextUiLanguage) setLanguage(nextUiLanguage);
        }
      }
      const parsed = parseTranscript(transcript, data, dataMode === "live" ? liveCatalog : null);
      setDraft(parsed);
      setClarifyField(nextClarificationField(parsed) ?? "crop_id");
      setMessage("");
      setValidationAttempted(false);
      setStep(draftNeedsClarification(parsed) ? "clarify" : "review");
    },
    [data, dataMode, liveCatalog, speechSelection],
  );

  const recognition = useSpeechRecognition(activeSpeechLanguage, handleTranscript);
  const synthesis = useSpeechSynthesis(enhancedTtsConfigured, selectedVoiceId);

  useEffect(() => {
    if (recognition.error && speechSelection === "auto") languageSelectRef.current?.focus();
  }, [recognition.error, speechSelection]);

  const voiceGroups = useMemo(() => {
    const preferredBase = ttsSpeechLanguage.split("-")[0].toLowerCase();
    const groups = new Map<string, IndianVoice[]>();
    for (const voice of voices) {
      const current = groups.get(voice.language_name) ?? [];
      current.push(voice);
      groups.set(voice.language_name, current);
    }
    return Array.from(groups.entries()).sort(([, aVoices], [, bVoices]) => {
      const aPreferred = aVoices.some((voice) => voice.language.toLowerCase() === preferredBase) ? 0 : 1;
      const bPreferred = bVoices.some((voice) => voice.language.toLowerCase() === preferredBase) ? 0 : 1;
      return aPreferred - bPreferred;
    });
  }, [ttsSpeechLanguage, voices]);

  const hasLiveCatalog = Boolean(
    liveCatalog &&
      Array.isArray(liveCatalog.markets) &&
      Array.isArray(liveCatalog.crops) &&
      Array.isArray(liveCatalog.states) &&
      liveCatalog.markets.length > 0,
  );
  const isLiveAllIndia = dataMode === "live" && hasLiveCatalog;

  const liveCropOptions = useMemo(() => {
    if (!hasLiveCatalog || !liveCatalog) return [];
    if (!liveStateFilter) return liveCatalog.crops;
    const indices = new Set<number>();
    for (const market of liveCatalog.markets) {
      if (market.state === liveStateFilter) {
        for (const idx of market.crop_indices) indices.add(idx);
      }
    }
    return liveCatalog.crops.filter((_, idx) => indices.has(idx));
  }, [hasLiveCatalog, liveCatalog, liveStateFilter]);

  const liveMandiOptions = useMemo(() => {
    if (!hasLiveCatalog || !liveCatalog) return [];
    const resolvedCrop = resolveLiveCrop(draft.crop_id, data, liveCatalog);
    const cropIdx = resolvedCrop
      ? liveCatalog.crops.findIndex((item) => item.toLowerCase() === resolvedCrop.toLowerCase())
      : -1;
    return liveCatalog.markets.filter((market) => {
      if (liveStateFilter && market.state !== liveStateFilter) return false;
      if (cropIdx !== -1 && !market.crop_indices.includes(cropIdx)) return false;
      return true;
    });
  }, [data, draft.crop_id, hasLiveCatalog, liveCatalog, liveStateFilter]);

  const liveResolvedA = isLiveAllIndia ? resolveLiveMandi(draft.mandi_a_id, liveCatalog) : null;
  const liveResolvedB = isLiveAllIndia ? resolveLiveMandi(draft.mandi_b_id, liveCatalog) : null;
  const mandisEqual = isLiveAllIndia
    ? Boolean(
        liveResolvedA?.market &&
          liveResolvedB?.market &&
          canonicalMarketKey(liveResolvedA.market) === canonicalMarketKey(liveResolvedB.market) &&
          (!liveResolvedA.state ||
            !liveResolvedB.state ||
            liveResolvedA.state.toLowerCase() === liveResolvedB.state.toLowerCase()),
      )
    : Boolean(draft.mandi_a_id && draft.mandi_b_id && canonicalMarketKey(draft.mandi_a_id) === canonicalMarketKey(draft.mandi_b_id));

  const isDraftValid = Boolean(
    draft.crop_id.trim() &&
      Number(draft.quantity) > 0 &&
      !exceedsMaxQuantity(draft) &&
      draft.quantity_unit_confirmed &&
      draft.mandi_a_id.trim() &&
      draft.mandi_b_id.trim() &&
      !mandisEqual,
  );

  const confirmationText = useMemo(
    () => buildConfirmationText(draft, data, language, copy),
    [copy, data, draft, language],
  );

  const spokenResult = useMemo(
    () => (result ? buildSpokenResult(result, data, language, copy) : ""),
    [copy, data, language, result],
  );

  function updateDraft(field: keyof DraftRequest, value: string) {
    setDraft((current) => ({
      ...current,
      [field]: value,
      ...(field === "quantity_unit" ? { quantity_unit_confirmed: true } : {}),
    }));
    setMessage("");
    setValidationAttempted(false);
  }

  function changeSpeechLanguage(value: "auto" | SpeechLanguage) {
    recognition.stop();
    synthesis.stop();
    setSpeechSelection(value);
    const nextDetected = value === "auto" ? initialSpeechLanguage() : value;
    setDetectedSpeechLanguage(nextDetected);

    const mappedUi = uiLanguageForSpeech[nextDetected];
    const nextUiLanguage: Language = value === "auto" ? (mappedUi ?? "en") : (mappedUi ?? language);
    setLanguage(nextUiLanguage);

    const nextTtsLanguage = (uiLanguageForSpeech[nextDetected] ? nextDetected : locales[nextUiLanguage]) as SpeechLanguage;
    const nextBase = nextTtsLanguage.split("-")[0].toLowerCase();
    const chosenVoice = voices.find((item) => item.id === selectedVoiceId);
    const nextVoiceId = chosenVoice && chosenVoice.language.toLowerCase() !== nextBase ? "" : selectedVoiceId;
    if (nextVoiceId !== selectedVoiceId) setSelectedVoiceId(nextVoiceId);

    const nextCopy = t(nextUiLanguage);
    if (step === "confirm") {
      const nextConfirmation = buildConfirmationText(draft, data, nextUiLanguage, nextCopy);
      if (nextConfirmation) synthesis.speak(nextConfirmation, nextTtsLanguage, nextVoiceId);
    } else if (step === "result" && result) {
      const nextSpoken = buildSpokenResult(result, data, nextUiLanguage, nextCopy);
      if (nextSpoken) synthesis.speak(nextSpoken, nextTtsLanguage, nextVoiceId);
    }
  }

  function changeDataMode(nextMode: DataMode) {
    setDataMode(nextMode);
    setLiveStateFilter("");
    setMessage("");
    setValidationAttempted(false);
    if (nextMode === "demo" && data) {
      const validDemoCrop = data.crops.some((c) => c.id === draft.crop_id);
      const validDemoA = data.mandis.some((m) => m.id === draft.mandi_a_id);
      const validDemoB = data.mandis.some((m) => m.id === draft.mandi_b_id);
      if (!validDemoCrop || !validDemoA || !validDemoB) {
        setDraft(emptyDraft);
        if (step === "confirm" || step === "error" || step === "result") setStep("review");
      }
    }
  }

  function useSample() {
    if (!data) return;
    recognition.stop();
    if (isLiveAllIndia && liveCatalog) {
      setLiveStateFilter("");
      const preferredCrop = liveCatalog.crops.find((c) => c.toLowerCase() === "onion") ?? liveCatalog.crops[0] ?? "Onion";
      const cropIdx = liveCatalog.crops.indexOf(preferredCrop);
      const pool = cropIdx !== -1
        ? liveCatalog.markets.filter((m) => m.crop_indices.includes(cropIdx))
        : liveCatalog.markets;
      const akola = pool.find((m) => m.state === "Maharashtra" && m.market.toLowerCase().includes("akola"));
      const amravati = pool.find(
        (m) => m.state === "Maharashtra" && (m.market.toLowerCase().includes("amravati") || m.market.toLowerCase().includes("amrawati") || m.market.toLowerCase().includes("amarawati")),
      );
      const firstMarket = akola ?? pool[0];
      const secondMarket = amravati ?? pool.find((m) => m !== firstMarket) ?? pool[1];
      if (firstMarket && secondMarket) {
        setDraft({
          crop_id: preferredCrop,
          quantity: "10",
          quantity_unit: "quintal",
          quantity_unit_confirmed: true,
          mandi_a_id: formatLiveMandiLabel(firstMarket),
          mandi_b_id: formatLiveMandiLabel(secondMarket),
          state_a: firstMarket.state,
          state_b: secondMarket.state,
          transcript: "",
        });
        setMessage("");
        setValidationAttempted(false);
        setStep("review");
        return;
      }
    }
    const hasAmravati = data.mandis.some((item) => item.id === "amravati");
    handleTranscript(dataMode === "live" && hasAmravati ? liveSamples[language] : samples[language]);
  }

  function openManualEntry() {
    recognition.stop();
    setDraft((current) => ({ ...current, quantity_unit_confirmed: true }));
    setMessage("");
    setValidationAttempted(false);
    setStep("review");
  }

  function continueClarification(event: FormEvent) {
    event.preventDefault();
    if (!isClarificationComplete(clarifyField, draft, mandisEqual)) {
      if (clarifyField === "quantity" && exceedsMaxQuantity(draft)) {
        setMessage(copy.maxQuantityError);
      } else if ((clarifyField === "mandi_a_id" || clarifyField === "mandi_b_id") && mandisEqual) {
        setMessage(copy.sameMandiError);
      } else {
        setMessage(copy.required);
      }
      return;
    }
    setMessage("");
    const nextField = nextClarificationField(draft, mandisEqual);
    if (nextField) setClarifyField(nextField);
    else setStep("review");
  }

  function reviewDraft(event: FormEvent) {
    event.preventDefault();
    if (!isDraftValid) {
      if (exceedsMaxQuantity(draft)) {
        setMessage(copy.maxQuantityError);
      } else if (
        draft.crop_id.trim() &&
        Number(draft.quantity) > 0 &&
        draft.quantity_unit_confirmed &&
        draft.mandi_a_id.trim() &&
        draft.mandi_b_id.trim() &&
        mandisEqual
      ) {
        setMessage(copy.sameMandiError);
      } else {
        setMessage(copy.required);
      }
      setValidationAttempted(true);
      window.requestAnimationFrame(() => document.getElementById(firstInvalidFieldId(draft, mandisEqual))?.focus());
      return;
    }
    setMessage("");
    setStep("confirm");
    synthesis.speak(confirmationText, ttsSpeechLanguage);
  }

  async function submitComparison(overrideMode?: DataMode) {
    const modeToUse = overrideMode ?? dataMode;
    synthesis.stop();
    requestController.current?.abort();
    requestSession.current += 1;
    const session = requestSession.current;
    const controller = new AbortController();
    requestController.current = controller;
    setStep("loading");
    setMessage("");
    try {
      const payloadDraft = modeToUse === "live" ? buildLiveSubmitDraft(draft, data, liveCatalog) : draft;
      const response = await compareMandis(payloadDraft, modeToUse, controller.signal);
      if (session !== requestSession.current) return;
      setResult(response);
      setStep("result");
      const nextSpokenResult = buildSpokenResult(response, data, language, copy);
      if (nextSpokenResult) synthesis.speak(nextSpokenResult, ttsSpeechLanguage);
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      if (session !== requestSession.current) return;
      if (error instanceof ApiError) {
        if (error.status >= 400 && error.status < 500 && error.message) {
          setMessage(error.message);
        } else if (modeToUse === "live") {
          setMessage(error.message ? `${copy.liveApiError} (${error.message})` : copy.liveApiError);
        } else {
          setMessage(copy.apiError);
        }
      } else {
        setMessage(copy.apiError);
      }
      setStep("error");
    }
  }

  function restart() {
    requestSession.current += 1;
    requestController.current?.abort();
    recognition.stop();
    synthesis.stop();
    setDraft(emptyDraft);
    setResult(null);
    setMessage("");
    setValidationAttempted(false);
    setStep("welcome");
  }

  if (dataError) {
    return (
      <main className="centered-shell">
        <section className="status-card" role="alert">
          <LeafMark />
          <h1>Bol Kisan</h1>
          <h2>{copy.errorTitle}</h2>
          <p>{copy.apiError}</p>
          <button type="button" className="button primary" onClick={retryStartupData}>{copy.retry}</button>
        </section>
      </main>
    );
  }

  const quantityInvalid = validationAttempted && (Number(draft.quantity) <= 0 || exceedsMaxQuantity(draft));
  const mandiBInvalid = mandisEqual || (validationAttempted && !draft.mandi_b_id.trim());
  const reviewMessage = message || (mandisEqual ? copy.sameMandiError : "");

  return (
    <div className="app-shell" lang={locales[language]}>
      <header className="topbar">
        <a
          className="brand"
          href="#main"
          aria-label="Bol Kisan home"
          onClick={(event) => {
            event.preventDefault();
            restart();
          }}
        >
          <LeafMark />
          <span>Bol Kisan</span>
        </a>
        <div className="header-controls">
          <label className="mode-control">
            <span>{copy.dataMode}</span>
            <select value={dataMode} onChange={(event) => changeDataMode(event.target.value as DataMode)}>
              <option value="demo">{copy.demoMode}</option>
              <option value="live" disabled={!officialMandiConfigured}>
                {officialMandiConfigured ? copy.liveMode : copy.liveModeUnavailable}
              </option>
            </select>
          </label>
          {enhancedTtsConfigured && voices.length > 0 && (
            <label className="voice-control">
              <span>{copy.voice}</span>
              <select value={selectedVoiceId} onChange={(event) => setSelectedVoiceId(event.target.value)}>
                <option value="">{copy.automaticVoice}</option>
                {voiceGroups.map(([languageName, languageVoices]) => (
                  <optgroup key={languageName} label={languageName}>
                    {languageVoices.map((voice) => (
                      <option key={voice.id} value={voice.id}>
                        {voice.name}{voice.tagline ? ` — ${voice.tagline}` : ""}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
          )}
          <label className="language-control">
            <span>{copy.language}</span>
            <select
              ref={languageSelectRef}
              value={speechSelection}
              onChange={(event) => changeSpeechLanguage(event.target.value as "auto" | SpeechLanguage)}
            >
              <option value="auto">{copy.autoDetectLanguage} · {activeSpeechLanguage}</option>
              {indianSpeechLanguages.map((item) => (
                <option key={item.code} value={item.code}>{item.nativeName} · {item.name}</option>
              ))}
            </select>
          </label>
        </div>
      </header>

      <div className={`demo-ribbon ${dataMode === "live" ? "live-ribbon" : ""}`} role="status">
        {dataMode === "live" ? copy.liveBadge : copy.demoBadge}
      </div>
      {synthesis.playbackError && <p className="audio-warning" role="alert">{copy.playbackError}</p>}

      <main id="main" className="main-content" ref={mainRef}>
        {step === "welcome" && (
          <section className="welcome-panel">
            <div className="hero-copy">
              <p className="eyebrow">BOL KISAN</p>
              <h1>{copy.tagline}</h1>
              <p className="intro">{copy.intro}</p>
            </div>

            <div className="voice-zone">
              <button
                type="button"
                className={`mic-button ${recognition.isListening ? "listening" : ""}`}
                onClick={recognition.isListening ? recognition.stop : recognition.start}
                disabled={!data || !recognition.supported}
                aria-label={recognition.isListening ? copy.stop : copy.speak}
              >
                <MicIcon />
              </button>
              <strong>{recognition.isListening ? copy.listening : copy.speak}</strong>
              <p>{copy.browserNote}</p>
              {!recognition.supported && <p className="inline-message" role="status">{copy.unavailable}</p>}
              {recognition.error && (
                <div className="speech-recovery" role="alert">
                  <p className="inline-message">
                    {speechErrorMessage(recognition.error, copy)}
                    {speechSelection === "auto" ? ` ${copy.chooseSpokenLanguage} (${activeSpeechLanguage}).` : ""}
                  </p>
                  {recognition.error !== "permission" && recognition.error !== "audio-capture" && (
                    <button type="button" className="button secondary" onClick={recognition.start}>{copy.retryMicrophone}</button>
                  )}
                </div>
              )}
            </div>

            <div className="welcome-actions">
              <button type="button" className="button primary" onClick={useSample} disabled={!data}>{copy.sample}</button>
              <button type="button" className="button secondary" onClick={openManualEntry} disabled={!data}>{copy.manual}</button>
            </div>
          </section>
        )}

        {step === "review" && data && (
          <section className="flow-panel">
            <div className="section-heading">
              <span className="step-number">1</span>
              <div>
                <h1 id="review-heading" data-step-heading tabIndex={-1}>{copy.reviewTitle}</h1>
                <p>
                  {isLiveAllIndia && liveCatalog
                    ? `${copy.liveHelp} (${liveCatalog.states.length} · ${liveCatalog.crops.length} · ${liveCatalog.markets.length})`
                    : copy.reviewHelp}
                </p>
              </div>
            </div>

            {draft.transcript && (
              <div className="transcript-card">
                <span>{copy.transcript}</span>
                <p>“{draft.transcript}”</p>
              </div>
            )}

            <form noValidate aria-labelledby="review-heading" onSubmit={reviewDraft}>
              {isLiveAllIndia && liveCatalog ? (
                <div className="form-grid live-grid">
                  <label htmlFor="live_state" className="span-3">
                    <span>{copy.stateFilter}</span>
                    <select
                      id="live_state"
                      name="live_state"
                      value={liveStateFilter}
                      onChange={(event) => setLiveStateFilter(event.target.value)}
                    >
                      <option value="">{copy.allIndia} ({liveCatalog.states.length})</option>
                      {liveCatalog.states.map((stateName) => (
                        <option key={stateName} value={stateName}>{localizeStateName(stateName, language)}</option>
                      ))}
                    </select>
                  </label>
                  <label htmlFor="crop_id" className="span-4">
                    <span>{copy.crop}</span>
                    <input
                      id="crop_id"
                      name="crop_id"
                      list="live-crops-list"
                      required
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      aria-invalid={validationAttempted && !draft.crop_id.trim() ? "true" : "false"}
                      aria-describedby={validationAttempted && !draft.crop_id.trim() ? "review-error" : undefined}
                      value={draft.crop_id}
                      onChange={(event) => updateDraft("crop_id", event.target.value)}
                    />
                  </label>
                  <label htmlFor="quantity" className="span-3">
                    <span>{copy.quantity}</span>
                    <input
                      id="quantity"
                      name="quantity"
                      required
                      aria-invalid={quantityInvalid ? "true" : "false"}
                      aria-describedby={quantityInvalid ? "review-error" : undefined}
                      type="number"
                      inputMode="decimal"
                      min="0.01"
                      max={draft.quantity_unit === "kg" ? "100000" : "1000"}
                      step="0.01"
                      value={draft.quantity}
                      onChange={(event) => updateDraft("quantity", event.target.value)}
                    />
                  </label>
                  <label htmlFor="quantity_unit" className="span-2">
                    <span>{copy.unit}</span>
                    <select
                      id="quantity_unit"
                      name="quantity_unit"
                      required
                      aria-invalid={validationAttempted && !draft.quantity_unit_confirmed ? "true" : "false"}
                      aria-describedby={validationAttempted && !draft.quantity_unit_confirmed ? "review-error" : undefined}
                      value={draft.quantity_unit}
                      onChange={(event) => updateDraft("quantity_unit", event.target.value)}
                    >
                      <option value="quintal">{copy.quintal}</option>
                      <option value="kg">{copy.kg}</option>
                    </select>
                  </label>
                  <label htmlFor="mandi_a_id" className="span-6">
                    <span>{copy.firstMandi}</span>
                    <input
                      id="mandi_a_id"
                      name="mandi_a_id"
                      list="live-mandis-a-list"
                      required
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      aria-invalid={validationAttempted && !draft.mandi_a_id.trim() ? "true" : "false"}
                      aria-describedby={validationAttempted && !draft.mandi_a_id.trim() ? "review-error" : undefined}
                      value={draft.mandi_a_id}
                      onChange={(event) => updateDraft("mandi_a_id", event.target.value)}
                    />
                  </label>
                  <label htmlFor="mandi_b_id" className="span-6">
                    <span>{copy.secondMandi}</span>
                    <input
                      id="mandi_b_id"
                      name="mandi_b_id"
                      list="live-mandis-b-list"
                      required
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      aria-invalid={mandiBInvalid ? "true" : "false"}
                      aria-describedby={mandiBInvalid ? "review-error" : undefined}
                      value={draft.mandi_b_id}
                      onChange={(event) => updateDraft("mandi_b_id", event.target.value)}
                    />
                  </label>
                  <datalist id="live-crops-list">
                    {liveCropOptions.map((cropName) => <option key={cropName} value={cropName} />)}
                  </datalist>
                  <datalist id="live-mandis-a-list">
                    {liveMandiOptions
                      .filter((m) => formatLiveMandiLabel(m) !== draft.mandi_b_id.trim())
                      .map((m) => <option key={`${m.state}::${m.market}`} value={formatLiveMandiLabel(m)} />)}
                  </datalist>
                  <datalist id="live-mandis-b-list">
                    {liveMandiOptions
                      .filter((m) => formatLiveMandiLabel(m) !== draft.mandi_a_id.trim())
                      .map((m) => <option key={`${m.state}::${m.market}`} value={formatLiveMandiLabel(m)} />)}
                  </datalist>
                </div>
              ) : (
                <div className="form-grid">
                  <label htmlFor="crop_id">
                    <span>{copy.crop}</span>
                    <select
                      id="crop_id"
                      name="crop_id"
                      required
                      aria-invalid={validationAttempted && !draft.crop_id ? "true" : "false"}
                      aria-describedby={validationAttempted && !draft.crop_id ? "review-error" : undefined}
                      value={draft.crop_id}
                      onChange={(event) => updateDraft("crop_id", event.target.value)}
                    >
                      <option value="">—</option>
                      {data.crops.map((item) => <option key={item.id} value={item.id}>{getLocalizedLabel(item.labels, language)}</option>)}
                    </select>
                  </label>
                  <label htmlFor="quantity">
                    <span>{copy.quantity}</span>
                    <input
                      id="quantity"
                      name="quantity"
                      required
                      aria-invalid={quantityInvalid ? "true" : "false"}
                      aria-describedby={quantityInvalid ? "review-error" : undefined}
                      type="number"
                      inputMode="decimal"
                      min="0.01"
                      max={draft.quantity_unit === "kg" ? "100000" : "1000"}
                      step="0.01"
                      value={draft.quantity}
                      onChange={(event) => updateDraft("quantity", event.target.value)}
                    />
                  </label>
                  <label htmlFor="quantity_unit">
                    <span>{copy.unit}</span>
                    <select
                      id="quantity_unit"
                      name="quantity_unit"
                      required
                      aria-invalid={validationAttempted && !draft.quantity_unit_confirmed ? "true" : "false"}
                      aria-describedby={validationAttempted && !draft.quantity_unit_confirmed ? "review-error" : undefined}
                      value={draft.quantity_unit}
                      onChange={(event) => updateDraft("quantity_unit", event.target.value)}
                    >
                      <option value="quintal">{copy.quintal}</option>
                      <option value="kg">{copy.kg}</option>
                    </select>
                  </label>
                  <label htmlFor="mandi_a_id">
                    <span>{copy.firstMandi}</span>
                    <select
                      id="mandi_a_id"
                      name="mandi_a_id"
                      required
                      aria-invalid={validationAttempted && !draft.mandi_a_id ? "true" : "false"}
                      aria-describedby={validationAttempted && !draft.mandi_a_id ? "review-error" : undefined}
                      value={draft.mandi_a_id}
                      onChange={(event) => updateDraft("mandi_a_id", event.target.value)}
                    >
                      <option value="">—</option>
                      {data.mandis.map((item) => <option key={item.id} value={item.id}>{getLocalizedLabel(item.labels, language)}</option>)}
                    </select>
                  </label>
                  <label htmlFor="mandi_b_id">
                    <span>{copy.secondMandi}</span>
                    <select
                      id="mandi_b_id"
                      name="mandi_b_id"
                      required
                      aria-invalid={mandiBInvalid ? "true" : "false"}
                      aria-describedby={mandiBInvalid ? "review-error" : undefined}
                      value={draft.mandi_b_id}
                      onChange={(event) => updateDraft("mandi_b_id", event.target.value)}
                    >
                      <option value="">—</option>
                      {data.mandis.map((item) => <option key={item.id} value={item.id}>{getLocalizedLabel(item.labels, language)}</option>)}
                    </select>
                  </label>
                </div>
              )}

              {reviewMessage && <p id="review-error" className="inline-message" role="alert">{reviewMessage}</p>}
              <div className="flow-actions">
                <button type="button" className="button ghost" onClick={restart}>{copy.restart}</button>
                <button type="submit" className="button primary">{copy.continue}</button>
              </div>
            </form>
          </section>
        )}

        {step === "clarify" && data && (
          <section className="flow-panel clarify-panel">
            <div className="section-heading">
              <span className="step-number">1</span>
              <div>
                <h1 id="clarify-heading" data-step-heading tabIndex={-1}>{clarificationPrompt(clarifyField, copy)}</h1>
                <p>{copy.reviewHelp}</p>
              </div>
            </div>
            {draft.transcript && (
              <div className="transcript-card">
                <span>{copy.transcript}</span>
                <p>“{draft.transcript}”</p>
              </div>
            )}
            <form noValidate aria-labelledby="clarify-heading" onSubmit={continueClarification}>
              <ClarificationField
                field={clarifyField}
                draft={draft}
                data={data}
                language={language}
                copy={copy}
                liveCatalog={isLiveAllIndia ? liveCatalog : null}
                liveCropOptions={liveCropOptions}
                liveMandiOptions={liveMandiOptions}
                onChange={updateDraft}
              />
              {message && <p className="inline-message" role="alert">{message}</p>}
              <div className="flow-actions">
                <button type="button" className="button ghost" onClick={restart}>{copy.restart}</button>
                <button type="submit" className="button primary">{copy.continue}</button>
              </div>
            </form>
          </section>
        )}

        {step === "confirm" && (
          <section className="flow-panel confirm-panel">
            <div className="section-heading">
              <span className="step-number">2</span>
              <div><h1 data-step-heading tabIndex={-1}>{copy.confirmTitle}</h1></div>
            </div>
            <p className="confirmation-sentence">{confirmationText}</p>
            <div className="confirmation-actions">
              <button type="button" className="button primary large" onClick={() => void submitComparison()}>{copy.confirm}</button>
              <button type="button" className="button secondary" onClick={() => { synthesis.stop(); setStep("review"); }}>{copy.correct}</button>
              <button type="button" className="button ghost" onClick={restart}>{copy.restart}</button>
            </div>
          </section>
        )}

        {step === "loading" && (
          <section className="status-card">
            <div
              className="loader"
              role="progressbar"
              aria-label={dataMode === "live" ? copy.comparingLive : copy.comparing}
            />
            <h1 data-step-heading tabIndex={-1}>{dataMode === "live" ? copy.comparingLive : copy.comparing}</h1>
          </section>
        )}

        {step === "error" && (
          <section className="status-card" role="alert">
            <h1 data-step-heading tabIndex={-1}>{copy.errorTitle}</h1>
            <p>{message}</p>
            <div className="flow-actions">
              <button type="button" className="button secondary" onClick={() => setStep("review")}>{copy.correct}</button>
              {dataMode === "live" && (
                <button
                  type="button"
                  className="button ghost"
                  onClick={() => {
                    const validDemo =
                      Boolean(data?.crops.some((c) => c.id === draft.crop_id)) &&
                      Boolean(data?.mandis.some((m) => m.id === draft.mandi_a_id)) &&
                      Boolean(data?.mandis.some((m) => m.id === draft.mandi_b_id));
                    changeDataMode("demo");
                    if (validDemo) {
                      void submitComparison("demo");
                    } else {
                      setStep("review");
                    }
                  }}
                >
                  {copy.useDemoMode}
                </button>
              )}
              <button type="button" className="button primary" onClick={() => void submitComparison()}>{copy.retry}</button>
            </div>
          </section>
        )}

        {step === "result" && result && data && (
          <ResultView
            result={result}
            data={data}
            language={language}
            spokenResult={spokenResult}
            onSpeak={() => synthesis.speak(spokenResult, ttsSpeechLanguage)}
            onStop={synthesis.stop}
            isSpeaking={synthesis.isSpeaking}
            onRestart={restart}
          />
        )}
      </main>

      <footer>
        <p>{copy.privacy}</p>
        <p>
          {copy.datasetLabel} {result?.dataset_version ?? data?.dataset_version ?? "—"} · {result?.prepared_at ?? data?.prepared_at ?? "—"}
        </p>
      </footer>
    </div>
  );
}

function buildConfirmationText(
  draft: DraftRequest,
  data: DemoData | null,
  language: Language,
  copy: ReturnType<typeof t>,
): string {
  const cropText = localizeCropName(draft.crop_id, language, data?.crops);
  const mandiAText = localizeMandiDisplay(draft.mandi_a_id, draft.mandi_a_id.trim(), language, data?.mandis);
  const mandiBText = localizeMandiDisplay(draft.mandi_b_id, draft.mandi_b_id.trim(), language, data?.mandis);
  if (!cropText || !mandiAText || !mandiBText) return "";
  return `${copy.confirmPrefix} ${cropText}, ${draft.quantity} ${draft.quantity_unit === "quintal" ? copy.quintal : copy.kg}, ${mandiAText} — ${mandiBText}.`;
}

function ResultView({
  result,
  data,
  language,
  spokenResult,
  onSpeak,
  onStop,
  isSpeaking,
  onRestart,
}: {
  result: CompareResponse;
  data: DemoData;
  language: Language;
  spokenResult: string;
  onSpeak: () => void;
  onStop: () => void;
  isSpeaking: boolean;
  onRestart: () => void;
}) {
  const copy = t(language);
  const isOfficial = result.data_status === "official_daily";
  const rawWinnerName = result.results.find((item) => item.mandi_id === result.recommended_mandi_id)?.mandi_name ?? "";
  const winnerName = localizeMandiDisplay(result.recommended_mandi_id, rawWinnerName, language, data.mandis);

  return (
    <section className="result-panel" aria-live="polite">
      <div className="result-header">
        <div>
          <p className="eyebrow">{copy.resultTitle}</p>
          <h1 data-step-heading tabIndex={-1}>{result.outcome === "tie" ? copy.tie : `${copy.higherAt} ${winnerName}`}</h1>
          {result.outcome !== "tie" && (
            <p className="difference-line">{copy.difference} <strong>{formatMoney(result.net_difference_inr, language)}</strong></p>
          )}
        </div>
        <span className="demo-stamp">{isOfficial ? copy.liveStamp : copy.disclaimerLabel}</span>
      </div>

      <div className="result-context">
        <strong>{localizeCropName(result.crop.id, language, data.crops, result.crop.labels)}</strong>
        <span>{result.quantity.entered_value} {result.quantity.entered_unit === "quintal" ? copy.quintal : copy.kg}</span>
      </div>

      <div className="market-grid">
        {result.results.map((market) => {
          const localizedMandi = localizeMandiDisplay(market.mandi_id, market.mandi_name, language, data.mandis);
          const recommended = market.mandi_id === result.recommended_mandi_id;
          return (
            <article className={`market-card ${recommended ? "recommended" : ""}`} key={market.mandi_id}>
              <div className="market-title">
                <h2>{localizedMandi}</h2>
                {recommended && (
                  <span className="recommended-mark">
                    <span aria-hidden="true">✓</span>
                    <span className="visually-hidden">{copy.higherAt}</span>
                  </span>
                )}
              </div>
              <dl>
                <div><dt>{isOfficial ? copy.livePrice : copy.price}</dt><dd>{formatMoney(market.price_per_quintal_inr, language)}</dd></div>
                {market.variety && <div><dt>{copy.variety}</dt><dd>{market.variety}</dd></div>}
                <div><dt>{copy.gross}</dt><dd>{formatMoney(market.gross_proceeds_inr, language)}</dd></div>
                <div>
                  <dt>{copy.transport}</dt>
                  <dd>
                    {market.transport_cost_per_lot_inr > 0
                      ? `− ${formatMoney(market.transport_cost_per_lot_inr, language)}`
                      : copy.transportNotIncluded}
                  </dd>
                </div>
                <div className="net-row"><dt>{copy.net}</dt><dd>{formatMoney(market.estimated_net_proceeds_inr, language)}</dd></div>
              </dl>
            </article>
          );
        })}
      </div>

      <div className="trust-note">
        <strong>{isOfficial ? copy.liveBadge : copy.demoBadge}</strong>
        <p>{isOfficial ? `${copy.liveSource} ${result.latest_arrival_date ?? ""}.` : copy.reminder}</p>
        {isOfficial && result.stale && <p>{copy.staleWarning}</p>}
        {isOfficial && <p>{copy.reminder}</p>}
        <p>{copy.limits}</p>
      </div>

      <div className="result-actions">
        <button type="button" className="button secondary" onClick={isSpeaking ? onStop : onSpeak} disabled={!spokenResult}>
          {isSpeaking ? copy.stopAudio : copy.repeat}
        </button>
        <button type="button" className="button primary" onClick={onRestart}>{copy.compareAnother}</button>
      </div>
    </section>
  );
}

function formatMandiForSpeech(mandiId: string | null | undefined, fallbackName: string, language: Language, data: DemoData): string {
  return localizeMandiDisplay(mandiId, fallbackName, language, data.mandis).replace(/\s*\(([^)]+)\)/g, ", $1");
}

function buildSpokenResult(result: CompareResponse, data: DemoData | null, language: Language, copy: ReturnType<typeof t>) {
  if (!data) return "";
  const first = result.results[0];
  const second = result.results[1];
  const firstName = formatMandiForSpeech(first.mandi_id, first.mandi_name, language, data);
  const secondName = formatMandiForSpeech(second.mandi_id, second.mandi_name, language, data);
  const selectedCrop = localizeCropName(result.crop.id, language, data.crops, result.crop.labels);
  const rawWinner = result.results.find((item) => item.mandi_id === result.recommended_mandi_id)?.mandi_name ?? "";
  const winner = formatMandiForSpeech(result.recommended_mandi_id, rawWinner, language, data);
  const statusNotice = result.data_status === "official_daily" ? copy.liveBadge : copy.demoBadge;

  if (result.outcome === "tie") return `${selectedCrop}. ${copy.tie}. ${copy.reminder} ${statusNotice}.`;
  return `${selectedCrop}, ${result.quantity.entered_value} ${result.quantity.entered_unit === "quintal" ? copy.quintal : copy.kg}. ${copy.higherAt} ${winner}. ${copy.difference} ₹${formatNumber(result.net_difference_inr, language)}. ${firstName} ₹${formatNumber(first.estimated_net_proceeds_inr, language)}. ${secondName} ₹${formatNumber(second.estimated_net_proceeds_inr, language)}. ${copy.reminder} ${statusNotice}.`;
}

function draftNeedsClarification(draft: DraftRequest, mandisEqual = false) {
  return (
    !draft.crop_id ||
    !draft.quantity ||
    Number(draft.quantity) <= 0 ||
    exceedsMaxQuantity(draft) ||
    !draft.quantity_unit_confirmed ||
    !draft.mandi_a_id ||
    !draft.mandi_b_id ||
    mandisEqual
  );
}

function speechErrorMessage(error: SpeechRecognitionError, copy: ReturnType<typeof t>) {
  if (error === "permission") return copy.permission;
  if (error === "no-speech") return copy.noSpeech;
  if (error === "audio-capture") return copy.audioCapture;
  if (error === "network") return copy.speechNetwork;
  if (error === "language") return copy.speechLanguage;
  return copy.unclear;
}

function firstInvalidFieldId(draft: DraftRequest, mandisEqual = false) {
  if (!draft.crop_id) return "crop_id";
  if (!draft.quantity || Number(draft.quantity) <= 0 || exceedsMaxQuantity(draft)) return "quantity";
  if (!draft.quantity_unit_confirmed) return "quantity_unit";
  if (!draft.mandi_a_id) return "mandi_a_id";
  if (!draft.mandi_b_id || mandisEqual) return "mandi_b_id";
  return "mandi_b_id";
}

function nextClarificationField(draft: DraftRequest, mandisEqual = false): ClarificationFieldName | null {
  if (!draft.crop_id) return "crop_id";
  if (!draft.quantity || Number(draft.quantity) <= 0 || exceedsMaxQuantity(draft)) return "quantity";
  if (!draft.quantity_unit_confirmed) return "quantity_unit";
  if (!draft.mandi_a_id) return "mandi_a_id";
  if (!draft.mandi_b_id || mandisEqual) return "mandi_b_id";
  return null;
}

function isClarificationComplete(field: ClarificationFieldName, draft: DraftRequest, mandisEqual = false) {
  if (field === "quantity") return Boolean(draft.quantity && Number(draft.quantity) > 0 && !exceedsMaxQuantity(draft));
  if (field === "quantity_unit") return draft.quantity_unit_confirmed;
  if (field === "mandi_a_id" || field === "mandi_b_id") return Boolean(draft[field].trim()) && !mandisEqual;
  return Boolean(draft[field]);
}

function clarificationPrompt(field: ClarificationFieldName, copy: ReturnType<typeof t>) {
  if (field === "crop_id") return copy.clarifyCrop;
  if (field === "quantity") return copy.clarifyQuantity;
  if (field === "quantity_unit") return copy.clarifyUnit;
  if (field === "mandi_a_id") return copy.clarifyFirstMandi;
  return copy.clarifySecondMandi;
}

function ClarificationField({
  field,
  draft,
  data,
  language,
  copy,
  liveCatalog,
  liveCropOptions,
  liveMandiOptions,
  onChange,
}: {
  field: ClarificationFieldName;
  draft: DraftRequest;
  data: DemoData;
  language: Language;
  copy: ReturnType<typeof t>;
  liveCatalog: LiveCatalogResponse | null;
  liveCropOptions: string[];
  liveMandiOptions: LiveMarketSummary[];
  onChange: (field: keyof DraftRequest, value: string) => void;
}) {
  if (field === "crop_id") {
    if (liveCatalog) {
      return (
        <label className="single-field" htmlFor="clarify_crop_id">
          <span>{copy.crop}</span>
          <input
            id="clarify_crop_id"
            list="clarify-live-crops"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            value={draft.crop_id}
            onChange={(event) => onChange("crop_id", event.target.value)}
          />
          <datalist id="clarify-live-crops">
            {liveCropOptions.map((c) => <option key={c} value={c} />)}
          </datalist>
        </label>
      );
    }
    return (
      <label className="single-field" htmlFor="clarify_crop_id">
        <span>{copy.crop}</span>
        <select id="clarify_crop_id" value={draft.crop_id} onChange={(event) => onChange("crop_id", event.target.value)}>
          <option value="">—</option>
          {data.crops.map((item) => <option key={item.id} value={item.id}>{getLocalizedLabel(item.labels, language)}</option>)}
        </select>
      </label>
    );
  }
  if (field === "quantity") {
    return (
      <label className="single-field" htmlFor="clarify_quantity">
        <span>{copy.quantity}</span>
        <input
          id="clarify_quantity"
          type="number"
          inputMode="decimal"
          min="0.01"
          max={draft.quantity_unit === "kg" ? "100000" : "1000"}
          step="0.01"
          value={draft.quantity}
          onChange={(event) => onChange("quantity", event.target.value)}
        />
      </label>
    );
  }
  if (field === "quantity_unit") {
    return (
      <label className="single-field" htmlFor="clarify_quantity_unit">
        <span>{copy.unit}</span>
        <select
          id="clarify_quantity_unit"
          value={draft.quantity_unit_confirmed ? draft.quantity_unit : ""}
          onChange={(event) => onChange("quantity_unit", event.target.value)}
        >
          <option value="">—</option>
          <option value="quintal">{copy.quintal}</option>
          <option value="kg">{copy.kg}</option>
        </select>
      </label>
    );
  }
  const mandiField = field as "mandi_a_id" | "mandi_b_id";
  const excluded = mandiField === "mandi_b_id" ? draft.mandi_a_id : draft.mandi_b_id;
  if (liveCatalog) {
    return (
      <label className="single-field" htmlFor={`clarify_${mandiField}`}>
        <span>{mandiField === "mandi_a_id" ? copy.firstMandi : copy.secondMandi}</span>
        <input
          id={`clarify_${mandiField}`}
          list="clarify-live-mandis"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          value={draft[mandiField]}
          onChange={(event) => onChange(mandiField, event.target.value)}
        />
        <datalist id="clarify-live-mandis">
          {liveMandiOptions
            .filter((item) => formatLiveMandiLabel(item) !== excluded)
            .map((item) => <option key={`${item.state}::${item.market}`} value={formatLiveMandiLabel(item)} />)}
        </datalist>
      </label>
    );
  }
  return (
    <label className="single-field" htmlFor={`clarify_${mandiField}`}>
      <span>{mandiField === "mandi_a_id" ? copy.firstMandi : copy.secondMandi}</span>
      <select id={`clarify_${mandiField}`} value={draft[mandiField]} onChange={(event) => onChange(mandiField, event.target.value)}>
        <option value="">—</option>
        {data.mandis.filter((item) => item.id !== excluded).map((item) => <option key={item.id} value={item.id}>{getLocalizedLabel(item.labels, language)}</option>)}
      </select>
    </label>
  );
}

function LeafMark() {
  return (
    <svg className="leaf-mark" viewBox="0 0 48 48" aria-hidden="true">
      <path d="M10 29C23 29 34 21 38 7c2 17-5 30-20 33-7 1-11-4-8-11Z" fill="currentColor" />
      <path d="M14 35c7-10 14-16 24-21" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

function MicIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect x="8" y="2" width="8" height="13" rx="4" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v4M8 22h8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export default App;
