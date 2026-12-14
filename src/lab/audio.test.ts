import { afterEach, describe, expect, it, vi } from "vitest";
import { LabAudio } from "./audio";

class FakeOscillator {
  type = "sine"; frequency = { value: 0 }; onended: (() => void) | null = null;
  start = vi.fn(); stop = vi.fn(); connect = vi.fn(); disconnect = vi.fn();
}
class FakeContext {
  static instances: FakeContext[] = [];
  currentTime = 0; destination = {}; voices: FakeOscillator[] = [];
  constructor() { FakeContext.instances.push(this); }
  createGain() { return { gain: { setTargetAtTime: vi.fn(), setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }, connect: vi.fn(), disconnect: vi.fn() }; }
  createDynamicsCompressor() { return { threshold: { value: 0 }, ratio: { value: 0 }, connect: vi.fn() }; }
  createOscillator() { const voice = new FakeOscillator(); this.voices.push(voice); return voice; }
  resume() { return Promise.resolve(); } close() { return Promise.resolve(); }
}
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); FakeContext.instances = []; });
describe("sound consent and independent channels", () => {
  it("does not construct or schedule audio before an explicit unlock", async () => {
    vi.stubGlobal("AudioContext", FakeContext);
    const audio = new LabAudio();
    audio.setVolumes(.2, .2); audio.discovery();
    expect(FakeContext.instances).toHaveLength(0);
    await audio.unlock(); expect(FakeContext.instances).toHaveLength(1);
    audio.destroy();
  });
  it("music and effects stop independently, while hidden tabs stop both", async () => {
    vi.useFakeTimers(); vi.stubGlobal("AudioContext", FakeContext);
    const audio = new LabAudio(); await audio.unlock();
    audio.setEffects(true); audio.discovery();
    const ctx = FakeContext.instances[0];
    const effects = [...ctx.voices];
    audio.setMusic(true);
    const music = ctx.voices.filter((v) => !effects.includes(v));
    audio.setMusic(false);
    expect(music.every((v) => v.stop.mock.calls.some((args) => args.length === 0))).toBe(true);
    expect(effects.every((v) => v.stop.mock.calls.every((args) => args.length !== 0))).toBe(true);
    audio.setEffects(false);
    expect(effects.every((v) => v.stop.mock.calls.some((args) => args.length === 0))).toBe(true);
    audio.setMusic(true); audio.setEffects(true); audio.discovery(); audio.setVisible(false);
    expect(ctx.voices.every((v) => v.stop.mock.calls.some((args) => args.length === 0))).toBe(true);
    audio.destroy();
  });
});
