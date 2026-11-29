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
