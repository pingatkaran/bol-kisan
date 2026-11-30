import { useCallback, useEffect, useRef, useState } from "react";
import type { SpeechLanguage } from "../types";

const MAX_CLIENT_AUDIO_CACHE = 24;

function findMatchingBrowserVoice(voices: SpeechSynthesisVoice[], language: SpeechLanguage) {
  const exact = language.toLowerCase();
  const base = exact.split("-")[0];
  return (
    voices.find((voice) => voice.lang.toLowerCase() === exact) ??
    voices.find((voice) => {
      const voiceLang = voice.lang.toLowerCase();
      return voiceLang === base || voiceLang.startsWith(`${base}-`);
    })
  );
}

export function useSpeechSynthesis(enhancedConfigured = false, selectedVoiceId = "") {
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [playbackError, setPlaybackError] = useState(false);
  const supported = typeof window !== "undefined" && "speechSynthesis" in window;
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const requestRef = useRef<AbortController | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const playbackSessionRef = useRef(0);
  const audioCacheRef = useRef<Map<string, Blob>>(new Map());

  const cleanEnhancedAudio = useCallback(() => {
    requestRef.current?.abort();
    requestRef.current = null;
    if (audioRef.current) {
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current.pause();
    }
    audioRef.current = null;
    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    objectUrlRef.current = null;
  }, []);

  const stop = useCallback(() => {
    playbackSessionRef.current += 1;
    cleanEnhancedAudio();
    if (supported) window.speechSynthesis.cancel();
    setIsSpeaking(false);
  }, [cleanEnhancedAudio, supported]);

  const speakInBrowser = useCallback((text: string, language: SpeechLanguage, session: number): boolean => {
    if (!supported || session !== playbackSessionRef.current) {
      setIsSpeaking(false);
      return false;
    }
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = language;
    utterance.rate = 0.92;
    const matchingVoice = findMatchingBrowserVoice(window.speechSynthesis.getVoices(), language);
    if (matchingVoice) utterance.voice = matchingVoice;
    utterance.onend = () => {
      if (session === playbackSessionRef.current) setIsSpeaking(false);
    };
    utterance.onerror = () => {
      if (session === playbackSessionRef.current) {
        setPlaybackError(true);
        setIsSpeaking(false);
      }
    };
    try {
      window.speechSynthesis.speak(utterance);
      setIsSpeaking(true);
      return true;
    } catch {
      setIsSpeaking(false);
      return false;
    }
  }, [supported]);

  const playAudioBlob = useCallback(
    (audioBlob: Blob, text: string, language: SpeechLanguage, session: number) => {
      if (session !== playbackSessionRef.current) return;
      const audio = new Audio();
      audioRef.current = audio;
      const objectUrl = URL.createObjectURL(audioBlob);
      objectUrlRef.current = objectUrl;
      audio.src = objectUrl;
      audio.onended = () => {
        if (session !== playbackSessionRef.current) return;
        cleanEnhancedAudio();
        setIsSpeaking(false);
      };
      audio.onerror = () => {
        if (session !== playbackSessionRef.current) return;
        cleanEnhancedAudio();
        const fallbackStarted = speakInBrowser(text, language, session);
        if (!fallbackStarted) setPlaybackError(true);
      };
      void Promise.resolve(audio.play()).catch(() => {
        if (session !== playbackSessionRef.current) return;
        cleanEnhancedAudio();
        const fallbackStarted = speakInBrowser(text, language, session);
        if (!fallbackStarted) setPlaybackError(true);
      });
    },
    [cleanEnhancedAudio, speakInBrowser],
  );

  const speak = useCallback(
    (text: string, language: SpeechLanguage, voiceIdOverride?: string) => {
      stop();
      const session = playbackSessionRef.current;
      const effectiveVoiceId = voiceIdOverride !== undefined ? voiceIdOverride : selectedVoiceId;
      setPlaybackError(false);
      if (!text.trim()) return;
      if (!enhancedConfigured) {
        if (!speakInBrowser(text, language, session)) setPlaybackError(true);
        return;
      }

      const cacheKey = `${language}|${effectiveVoiceId}|${text}`;
      const cachedBlob = audioCacheRef.current.get(cacheKey);
      if (cachedBlob) {
        setIsSpeaking(true);
        playAudioBlob(cachedBlob, text, language, session);
        return;
      }

      const controller = new AbortController();
      requestRef.current = controller;
      setIsSpeaking(true);
      void fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text,
          language,
          voice_id: effectiveVoiceId || null,
          audio_format: "mp3",
        }),
        signal: controller.signal,
      })
        .then((response) => {
          if (!response.ok) throw new Error("Enhanced speech failed");
          return response.blob();
        })
        .then((audioBlob) => {
          if (controller.signal.aborted || session !== playbackSessionRef.current) return;
          const cache = audioCacheRef.current;
          cache.set(cacheKey, audioBlob);
          if (cache.size > MAX_CLIENT_AUDIO_CACHE) {
            const oldestKey = cache.keys().next().value;
            if (oldestKey !== undefined) cache.delete(oldestKey);
          }
          playAudioBlob(audioBlob, text, language, session);
        })
        .catch((error: unknown) => {
          if (error instanceof DOMException && error.name === "AbortError") return;
          if (session !== playbackSessionRef.current) return;
          cleanEnhancedAudio();
          const fallbackStarted = speakInBrowser(text, language, session);
          if (!fallbackStarted) setPlaybackError(true);
        });
    },
    [cleanEnhancedAudio, enhancedConfigured, playAudioBlob, selectedVoiceId, speakInBrowser, stop],
  );

  useEffect(() => () => {
    cleanEnhancedAudio();
    if (supported) window.speechSynthesis.cancel();
  }, [cleanEnhancedAudio, supported]);

  return { supported, isSpeaking, playbackError, speak, stop };
}
