import { beforeEach, describe, expect, it, vi } from "vitest";

type Node = { connect: ReturnType<typeof vi.fn> };

function fakeAudioContext(state: "running" | "suspended" = "running") {
  const created: string[] = [];
  const node = (kind: string, extra: object = {}) => {
    created.push(kind);
    const n: Node & Record<string, unknown> = {
      connect: vi.fn(() => n),
      ...extra,
    };
    return n;
  };
  const param = () => ({ value: 0, setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() });

  const instances: FakeCtx[] = [];
  class FakeCtx {
    state = state;
    currentTime = 1;
    sampleRate = 1000;
    destination = {};
    resume = vi.fn(async () => {});
    constructor() {
      instances.push(this);
    }
    createBuffer = (_ch: number, len: number) => {
      const data = new Float32Array(len);
      return { getChannelData: () => data };
    };
    createBufferSource = () => node("noise", { buffer: null, start: vi.fn() });
    createBiquadFilter = () => node("filter", { type: "", frequency: param() });
    createGain = () => node("gain", { gain: param() });
    createOscillator = () => node("osc", { type: "", frequency: param(), start: vi.fn(), stop: vi.fn() });
  }
  return { FakeCtx, instances, created };
}

async function loadSound() {
  vi.resetModules();
  return import("./sound");
}

describe("playStamp", () => {
  beforeEach(() => {
    vi.stubGlobal("window", {});
  });

  it("does nothing when Web Audio is unavailable", async () => {
    const { playStamp } = await loadSound();
    expect(() => playStamp(true)).not.toThrow();
  });

  it("synthesizes a noise burst and a thump", async () => {
    const { FakeCtx, instances, created } = fakeAudioContext();
    vi.stubGlobal("window", { AudioContext: FakeCtx });
    const { playStamp } = await loadSound();
    playStamp(true);
    expect(instances).toHaveLength(1);
    expect(created).toEqual(["noise", "filter", "gain", "osc", "gain"]);
  });

  it("reuses one audio context and resumes it if the browser suspended it", async () => {
    const { FakeCtx, instances } = fakeAudioContext("suspended");
    vi.stubGlobal("window", { webkitAudioContext: FakeCtx });
    const { playStamp } = await loadSound();
    playStamp(false);
    playStamp(true);
    expect(instances).toHaveLength(1);
    expect(instances[0].resume).toHaveBeenCalled();
  });

  it("never throws if audio setup or playback fails", async () => {
    vi.stubGlobal("window", {
      AudioContext: class {
        constructor() {
          throw new Error("NotAllowedError");
        }
      },
    });
    let sound = await loadSound();
    expect(() => sound.playStamp(true)).not.toThrow();

    const { FakeCtx } = fakeAudioContext();
    class Broken extends FakeCtx {
      createBuffer = () => {
        throw new Error("boom");
      };
    }
    vi.stubGlobal("window", { AudioContext: Broken });
    sound = await loadSound();
    expect(() => sound.playStamp(false)).not.toThrow();
  });
});
