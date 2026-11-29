import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useSpeechRecognition } from "./useSpeechRecognition";

type ResultHandler = ((event: { results: Array<{ 0: { transcript: string }; isFinal: boolean }> }) => void) | null;

class FakeRecognition {
  static instances: FakeRecognition[] = [];
  lang = "";
  interimResults = false;
  continuous = false;
  onresult: ResultHandler = null;
  onerror = null;
  onend: (() => void) | null = null;
  start = vi.fn();
  stop = vi.fn();
  abort = vi.fn();

  constructor() { FakeRecognition.instances.push(this); }
}

describe("useSpeechRecognition", () => {
  it("ignores a final result delivered after stop", () => {
    FakeRecognition.instances = [];
    Object.defineProperty(window, "SpeechRecognition", { configurable: true, value: FakeRecognition });
    const onFinal = vi.fn();
    const { result } = renderHook(() => useSpeechRecognition("en-IN", onFinal));
    act(() => result.current.start());
    const staleResult = FakeRecognition.instances[0].onresult;
    act(() => result.current.stop());
    staleResult?.({ results: [{ 0: { transcript: "late transcript" }, isFinal: true }] });
    expect(onFinal).not.toHaveBeenCalled();
    expect(result.current.isListening).toBe(false);
  });

  it("does not let an old session end a newer session", () => {
    FakeRecognition.instances = [];
    Object.defineProperty(window, "SpeechRecognition", { configurable: true, value: FakeRecognition });
    const { result } = renderHook(() => useSpeechRecognition("en-IN", vi.fn()));
    act(() => result.current.start());
    const staleEnd = FakeRecognition.instances[0].onend;
    act(() => result.current.start());
    act(() => staleEnd?.());
    expect(result.current.isListening).toBe(true);
  });
});
