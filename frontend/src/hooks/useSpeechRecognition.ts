import { useCallback, useEffect, useRef, useState } from "react";
import type { SpeechLanguage } from "../types";

interface SpeechRecognitionEventLike extends Event {
  results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }>;
}

interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
}

interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  onnomatch: (() => void) | null;
}

type RecognitionConstructor = new () => Recognition;

declare global {
  interface Window {
    SpeechRecognition?: RecognitionConstructor;
    webkitSpeechRecognition?: RecognitionConstructor;
  }
}

export type SpeechRecognitionError = "permission" | "no-speech" | "audio-capture" | "network" | "language" | "unclear";

function detachHandlers(recognition: Recognition) {
  recognition.onresult = null;
  recognition.onerror = null;
  recognition.onend = null;
  recognition.onnomatch = null;
}

export function useSpeechRecognition(language: SpeechLanguage, onFinal: (transcript: string) => void) {
  const recognitionRef = useRef<Recognition | null>(null);
  const sessionRef = useRef(0);
  const callbackRef = useRef(onFinal);
  const [isListening, setIsListening] = useState(false);
  const [error, setError] = useState<SpeechRecognitionError | null>(null);
  const supported = Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);

  useEffect(() => {
    callbackRef.current = onFinal;
  }, [onFinal]);

  const stop = useCallback(() => {
    sessionRef.current += 1;
    const recognition = recognitionRef.current;
    recognitionRef.current = null;
    if (recognition) {
      detachHandlers(recognition);
      try {
        recognition.stop();
      } catch {
        // Ignore browser stop errors if recognition already halted.
      }
    }
    setIsListening(false);
  }, []);

  const start = useCallback(() => {
    const Constructor = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Constructor) return;
    const previous = recognitionRef.current;
    sessionRef.current += 1;
    if (previous) {
      detachHandlers(previous);
      try {
        previous.abort();
      } catch {
        // Ignore stale abort errors.
      }
    }
    const session = sessionRef.current;
    setError(null);
    const recognition = new Constructor();
    recognition.lang = language;
    // Keep the session alive through short pauses. Chrome otherwise ends a
    // one-shot recognition session quickly in noisy/mobile environments.
    recognition.interimResults = true;
    recognition.continuous = true;
    let bestTranscript = "";
    let delivered = false;
    let failed = false;

    const finalizeDelivery = (transcript: string) => {
      if (delivered || session !== sessionRef.current) return;
      delivered = true;
      sessionRef.current += 1;
      recognitionRef.current = null;
      detachHandlers(recognition);
      try {
        recognition.stop();
      } catch {
        // Ignore if already ended.
      }
      setIsListening(false);
      callbackRef.current(transcript);
    };

    recognition.onresult = (event) => {
      if (session !== sessionRef.current || delivered) return;
      const results = Array.from(event.results);
      bestTranscript = results
        .map((item) => item[0]?.transcript ?? "")
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
      const allSettledFinal = results.length > 0 && results.every((item) => item.isFinal);
      if (allSettledFinal && bestTranscript) {
        finalizeDelivery(bestTranscript);
      }
    };
    recognition.onerror = (event) => {
      if (session !== sessionRef.current) return;
      failed = true;
      recognitionRef.current = null;
      setError(mapRecognitionError(event.error));
      setIsListening(false);
    };
    recognition.onnomatch = () => {
      if (session !== sessionRef.current) return;
      failed = true;
      recognitionRef.current = null;
      setError("unclear");
      setIsListening(false);
    };
    recognition.onend = () => {
      if (session !== sessionRef.current) return;
      recognitionRef.current = null;
      setIsListening(false);
      if (!failed && !delivered) {
        if (bestTranscript) finalizeDelivery(bestTranscript);
        else setError("no-speech");
      }
    };
    recognitionRef.current = recognition;
    try {
      recognition.start();
      setIsListening(true);
    } catch {
      recognitionRef.current = null;
      setError("audio-capture");
      setIsListening(false);
    }
  }, [language]);

  useEffect(() => () => {
    sessionRef.current += 1;
    try {
      recognitionRef.current?.abort();
    } catch {
      // Ignore unmount abort errors.
    }
  }, []);

  return { supported, isListening, error, start, stop };
}

function mapRecognitionError(error: string): SpeechRecognitionError {
  if (error === "not-allowed" || error === "service-not-allowed") return "permission";
  if (error === "no-speech") return "no-speech";
  if (error === "audio-capture") return "audio-capture";
  if (error === "network") return "network";
  if (error === "language-not-supported") return "language";
  return "unclear";
}
