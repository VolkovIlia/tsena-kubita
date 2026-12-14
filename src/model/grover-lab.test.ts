import { describe, expect, it } from "vitest";
import { groverAmplitudes, sampleAmplitudes } from "./grover-lab";
import { mark, reflect, uniform } from "./statevector";
describe("open Grover laboratory", () => {
  it("closed form agrees with actual oracle and diffusion, including overshoot and signs", () => {
    let state = uniform(3);
    for (let k = 0; k < 15; k++) {
      groverAmplitudes(8, k, 3).forEach((a, i) => expect(a).toBeCloseTo(state[i], 11));
      state = reflect(mark(state, 3));
    }
    expect(groverAmplitudes(8, 2, 3)[3] ** 2).toBeCloseTo(0.9453125, 12);
    expect(groverAmplitudes(8, 3, 3)[3] ** 2).toBeCloseTo(0.330078125, 12);
  });
  it("preserves norm and counts all independent preparations", () => {
    for (const n of [4, 8, 16]) for (let k = 0; k < 20; k++) expect(groverAmplitudes(n, k, 0).reduce((s, a) => s + a * a, 0)).toBeCloseTo(1, 12);
    expect(sampleAmplitudes([0, 1, 0, 0], 100, () => .77)).toEqual([0, 100, 0, 0]);
    expect(sampleAmplitudes([Math.SQRT1_2, Math.SQRT1_2], 100, () => .75)).toEqual([0, 100]);
  });
});
