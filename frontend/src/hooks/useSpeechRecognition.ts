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
}

type RecognitionConstructor = new () => Recognition;

declare global {
  interface Window {
    SpeechRecognition?: RecognitionConstructor;
    webkitSpeechRecognition?: RecognitionConstructor;
  }
}

export function useSpeechRecognition(language: SpeechLanguage, onFinal: (transcript: string) => void) {
  const recognitionRef = useRef<Recognition | null>(null);
  const callbackRef = useRef(onFinal);
  const [isListening, setIsListening] = useState(false);
  const [error, setError] = useState<"permission" | "unclear" | null>(null);
  const supported = Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);

  useEffect(() => {
    callbackRef.current = onFinal;
  }, [onFinal]);

  const stop = useCallback(() => {
    recognitionRef.current?.stop();
    setIsListening(false);
  }, []);

  const start = useCallback(() => {
    const Constructor = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Constructor) return;
    recognitionRef.current?.abort();
    setError(null);
    const recognition = new Constructor();
    recognition.lang = language;
    recognition.interimResults = false;
    recognition.continuous = false;
    recognition.onresult = (event) => {
      const finalResult = Array.from(event.results).find((result) => result.isFinal);
      const transcript = finalResult?.[0]?.transcript.trim();
      if (transcript) callbackRef.current(transcript);
      else setError("unclear");
    };
    recognition.onerror = (event) => {
      setError(event.error === "not-allowed" || event.error === "service-not-allowed" ? "permission" : "unclear");
      setIsListening(false);
    };
    recognition.onend = () => setIsListening(false);
    recognitionRef.current = recognition;
    recognition.start();
    setIsListening(true);
  }, [language]);

  useEffect(() => () => recognitionRef.current?.abort(), []);

  return { supported, isListening, error, start, stop };
}
