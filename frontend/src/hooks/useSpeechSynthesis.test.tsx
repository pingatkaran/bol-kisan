import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useSpeechSynthesis } from "./useSpeechSynthesis";

describe("useSpeechSynthesis", () => {
  it("clears speaking state when enhanced and browser speech both fail", async () => {
    Reflect.deleteProperty(window, "speechSynthesis");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("provider failed")));
    vi.stubGlobal("Audio", class {
      play = vi.fn().mockResolvedValue(undefined);
      pause = vi.fn();
      src = "";
      onended = null;
      onerror = null;
    });
    const { result } = renderHook(() => useSpeechSynthesis(true));
    act(() => result.current.speak("hello", "en-IN"));
    await waitFor(() => expect(result.current.playbackError).toBe(true));
    expect(result.current.isSpeaking).toBe(false);
  });

  it("falls back cleanly to browser speech without raising an error banner when browser TTS works", async () => {
    const speakMock = vi.fn();
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: { cancel: vi.fn(), speak: speakMock, getVoices: vi.fn(() => []) },
    });
    vi.stubGlobal("SpeechSynthesisUtterance", vi.fn(function (this: Record<string, unknown>) { return this; }));
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("provider failed")));

    const { result } = renderHook(() => useSpeechSynthesis(true));
    act(() => result.current.speak("hello", "en-IN"));

    await waitFor(() => expect(speakMock).toHaveBeenCalledTimes(1));
    expect(result.current.playbackError).toBe(false);
    expect(result.current.isSpeaking).toBe(true);
  });

  it("caches enhanced mp3 audio across repeat plays", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(new Blob(["mp3"]), { status: 200, headers: { "Content-Type": "audio/mpeg" } }),
    );
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("URL", {
      ...URL,
      createObjectURL: vi.fn(() => "blob:mock"),
      revokeObjectURL: vi.fn(),
    });
    vi.stubGlobal("Audio", class {
      play = vi.fn().mockResolvedValue(undefined);
      pause = vi.fn();
      src = "";
      onended: (() => void) | null = null;
      onerror: (() => void) | null = null;
    });

    const { result } = renderHook(() => useSpeechSynthesis(true));
    act(() => result.current.speak("Repeat me", "en-IN"));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toMatchObject({ audio_format: "mp3" });

    act(() => result.current.speak("Repeat me", "en-IN"));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does not match 3-letter Indian language codes to unrelated 2-letter voices", () => {
    const utterances: Array<{ voice?: { lang: string } }> = [];
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: {
        cancel: vi.fn(),
        speak: vi.fn((value) => utterances.push(value)),
        getVoices: vi.fn(() => [{ lang: "ko-KR", name: "Korean" }]),
      },
    });
    vi.stubGlobal("SpeechSynthesisUtterance", vi.fn(function (this: Record<string, unknown>) { return this; }));

    const { result } = renderHook(() => useSpeechSynthesis(false));
    act(() => result.current.speak("नमस्कार", "kok-IN"));
    expect(utterances[0].voice).toBeUndefined();
  });

  it("ignores an older utterance ending after a newer utterance starts", () => {
    const utterances: Array<{ onend?: () => void }> = [];
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: { cancel: vi.fn(), speak: vi.fn((value) => utterances.push(value)), getVoices: vi.fn(() => []) },
    });
    vi.stubGlobal("SpeechSynthesisUtterance", vi.fn(function (this: Record<string, unknown>) { return this; }));
    const { result } = renderHook(() => useSpeechSynthesis(false));
    act(() => result.current.speak("first", "en-IN"));
    act(() => result.current.speak("second", "en-IN"));
    act(() => utterances[0].onend?.());
    expect(result.current.isSpeaking).toBe(true);
    act(() => utterances[1].onend?.());
    expect(result.current.isSpeaking).toBe(false);
  });
});
