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
  onerror: ((event: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  onnomatch: (() => void) | null = null;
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

  it("uses a non-final transcript when the browser ends without a final flag", () => {
    FakeRecognition.instances = [];
    Object.defineProperty(window, "SpeechRecognition", { configurable: true, value: FakeRecognition });
    const onFinal = vi.fn();
    const { result } = renderHook(() => useSpeechRecognition("mr-IN", onFinal));
    act(() => result.current.start());
    const instance = FakeRecognition.instances[0];
    act(() => instance.onresult?.({ results: [{ 0: { transcript: "दहा क्विंटल कांदा" }, isFinal: false }] }));
    act(() => instance.onend?.());
    expect(onFinal).toHaveBeenCalledWith("दहा क्विंटल कांदा");
    expect(result.current.error).toBeNull();
  });

  it("preserves the browser error category", () => {
    FakeRecognition.instances = [];
    Object.defineProperty(window, "SpeechRecognition", { configurable: true, value: FakeRecognition });
    const { result } = renderHook(() => useSpeechRecognition("en-IN", vi.fn()));
    act(() => result.current.start());
    const instance = FakeRecognition.instances[0];
    act(() => instance.onerror?.({ error: "network" }));
    expect(result.current.error).toBe("network");
  });

  it("joins continuous segments and stops listening once all results are final", () => {
    FakeRecognition.instances = [];
    Object.defineProperty(window, "SpeechRecognition", { configurable: true, value: FakeRecognition });
    const onFinal = vi.fn();
    const { result } = renderHook(() => useSpeechRecognition("en-IN", onFinal));
    act(() => result.current.start());
    const instance = FakeRecognition.instances[0];

    act(() => {
      instance.onresult?.({
        results: [
          { 0: { transcript: "Compare onion" }, isFinal: true },
          { 0: { transcript: "ten quintals" }, isFinal: false },
        ],
      });
    });
    expect(onFinal).not.toHaveBeenCalled();
    expect(result.current.isListening).toBe(true);

    act(() => {
      instance.onresult?.({
        results: [
          { 0: { transcript: "Compare onion" }, isFinal: true },
          { 0: { transcript: "ten quintals Akola and Washim" }, isFinal: true },
        ],
      });
    });
    expect(onFinal).toHaveBeenCalledWith("Compare onion ten quintals Akola and Washim");
    expect(instance.stop).toHaveBeenCalledTimes(1);
    expect(result.current.isListening).toBe(false);
  });

  it("maps synchronous start failures, nomatch, and empty end to clear error categories", () => {
    FakeRecognition.instances = [];
    class ThrowingRecognition extends FakeRecognition {
      override start = vi.fn(() => {
        throw new Error("busy");
      });
    }
    Object.defineProperty(window, "SpeechRecognition", { configurable: true, value: ThrowingRecognition });
    const { result } = renderHook(() => useSpeechRecognition("en-IN", vi.fn()));
    act(() => result.current.start());
    expect(result.current.error).toBe("audio-capture");
    expect(result.current.isListening).toBe(false);

    FakeRecognition.instances = [];
    Object.defineProperty(window, "SpeechRecognition", { configurable: true, value: FakeRecognition });
    const { result: second } = renderHook(() => useSpeechRecognition("en-IN", vi.fn()));
    act(() => second.current.start());
    act(() => FakeRecognition.instances[0].onend?.());
    expect(second.current.error).toBe("no-speech");

    act(() => second.current.start());
    act(() => FakeRecognition.instances[1].onnomatch?.());
    expect(second.current.error).toBe("unclear");

    act(() => second.current.start());
    act(() => FakeRecognition.instances[2].onerror?.({ error: "language-not-supported" }));
    expect(second.current.error).toBe("language");
  });
});
