import { useCallback, useEffect, useRef, useState } from "react";
import type { SpeechLanguage } from "../types";

export function useSpeechSynthesis(enhancedConfigured = false, selectedVoiceId = "") {
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [playbackError, setPlaybackError] = useState(false);
  const supported = "speechSynthesis" in window;
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const requestRef = useRef<AbortController | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const playbackSessionRef = useRef(0);

  const cleanEnhancedAudio = useCallback(() => {
    requestRef.current?.abort();
    requestRef.current = null;
    audioRef.current?.pause();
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

  const speakInBrowser = useCallback((text: string, language: SpeechLanguage, session: number) => {
    if (!supported || session !== playbackSessionRef.current) {
      setIsSpeaking(false);
      return;
    }
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = language;
    utterance.rate = 0.92;
    const matchingVoice = window.speechSynthesis
      .getVoices()
      .find((voice) => voice.lang.toLowerCase().startsWith(language.slice(0, 2)));
    if (matchingVoice) utterance.voice = matchingVoice;
    utterance.onend = () => {
      if (session === playbackSessionRef.current) setIsSpeaking(false);
    };
    utterance.onerror = () => {
      if (session === playbackSessionRef.current) setIsSpeaking(false);
    };
    window.speechSynthesis.speak(utterance);
    setIsSpeaking(true);
  }, [supported]);

  const speak = useCallback(
    (text: string, language: SpeechLanguage) => {
      stop();
      const session = playbackSessionRef.current;
      setPlaybackError(false);
      if (!enhancedConfigured) {
        speakInBrowser(text, language, session);
        return;
      }

      const controller = new AbortController();
      requestRef.current = controller;
      setIsSpeaking(true);
      // Prime playback in the same user gesture. A later play() after the
      // provider response can be rejected by browser autoplay policy.
      const audio = new Audio();
      audioRef.current = audio;
      const primed = audio.play().catch(() => undefined);
      void fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, language, voice_id: selectedVoiceId || null }),
        signal: controller.signal,
      })
        .then((response) => {
          if (!response.ok) throw new Error("Enhanced speech failed");
          return response.blob();
        })
        .then((audioBlob) => {
          const objectUrl = URL.createObjectURL(audioBlob);
          objectUrlRef.current = objectUrl;
          if (controller.signal.aborted || audioRef.current !== audio) return;
          audio.src = objectUrl;
          audio.onended = () => {
            if (session !== playbackSessionRef.current) return;
            cleanEnhancedAudio();
            setIsSpeaking(false);
          };
          audio.onerror = () => {
            if (session !== playbackSessionRef.current) return;
            cleanEnhancedAudio();
            setPlaybackError(true);
            setIsSpeaking(false);
            speakInBrowser(text, language, session);
          };
          return primed.then(() => audio.play());
        })
        .catch((error: unknown) => {
          if (error instanceof DOMException && error.name === "AbortError") return;
          if (session !== playbackSessionRef.current) return;
          cleanEnhancedAudio();
          setPlaybackError(true);
          setIsSpeaking(false);
          speakInBrowser(text, language, session);
        });
    },
    [cleanEnhancedAudio, enhancedConfigured, selectedVoiceId, speakInBrowser, stop],
  );

  useEffect(() => () => {
    cleanEnhancedAudio();
    window.speechSynthesis?.cancel();
  }, [cleanEnhancedAudio]);

  return { supported, isSpeaking, playbackError, speak, stop };
}
