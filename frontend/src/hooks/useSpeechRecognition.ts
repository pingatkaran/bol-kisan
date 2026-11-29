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
  const sessionRef = useRef(0);
  const callbackRef = useRef(onFinal);
  const [isListening, setIsListening] = useState(false);
  const [error, setError] = useState<"permission" | "unclear" | null>(null);
  const supported = Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);

  useEffect(() => {
    callbackRef.current = onFinal;
  }, [onFinal]);

  const stop = useCallback(() => {
    sessionRef.current += 1;
    const recognition = recognitionRef.current;
    recognitionRef.current = null;
    if (recognition) {
      recognition.onresult = null;
      recognition.onerror = null;
      recognition.onend = null;
      recognition.stop();
    }
    setIsListening(false);
  }, []);

  const start = useCallback(() => {
    const Constructor = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Constructor) return;
    const previous = recognitionRef.current;
    sessionRef.current += 1;
    if (previous) {
      previous.onresult = null;
      previous.onerror = null;
      previous.onend = null;
      previous.abort();
    }
    const session = sessionRef.current;
    setError(null);
    const recognition = new Constructor();
    recognition.lang = language;
    recognition.interimResults = false;
    recognition.continuous = false;
    recognition.onresult = (event) => {
      if (session !== sessionRef.current) return;
      const finalResult = Array.from(event.results).find((result) => result.isFinal);
      const transcript = finalResult?.[0]?.transcript.trim();
      if (transcript) callbackRef.current(transcript);
      else setError("unclear");
    };
    recognition.onerror = (event) => {
      if (session !== sessionRef.current) return;
      setError(event.error === "not-allowed" || event.error === "service-not-allowed" ? "permission" : "unclear");
      setIsListening(false);
    };
    recognition.onend = () => {
      if (session !== sessionRef.current) return;
      recognitionRef.current = null;
      setIsListening(false);
    };
    recognitionRef.current = recognition;
    recognition.start();
    setIsListening(true);
  }, [language]);

  useEffect(() => () => {
    sessionRef.current += 1;
    recognitionRef.current?.abort();
  }, []);

  return { supported, isListening, error, start, stop };
}
