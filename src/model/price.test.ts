import { describe, expect, it } from "vitest";
import { priceSearch, repetitionsForSuccess, PRICE_DEMO, inputBytes } from "./price";
const base = { n: 8, checkTicks: 100, bytes: 0, confidence: .99, errorPerIteration: 0 };
describe("end-to-end unique search budget", () => {
  it("meets the same success target for classical and quantum strategies", () => {
    for (const n of [4, 8, 16, 256, 2 ** 40]) for (const errorPerIteration of [0, .000001, .0001]) {
      for (const result of priceSearch({ ...base, n, errorPerIteration })) expect(result.success).toBeGreaterThanOrEqual(base.confidence - 1e-12);
    }
    expect(repetitionsForSuccess(.5, .99)).toBe(7);
    expect(repetitionsForSuccess(1, .99)).toBe(1);
  });
  it("uses fresh quantum preparation and readout per attempt; classical data can remain loaded", () => {
    const result = priceSearch({ ...base, bytes: 125e6 });
    const qc = result.find((r) => r.id === "qc")!;
    expect(qc.attempts).toBe(2);
    expect(qc.io).toBe(2);
    expect(qc.setup).toBe(PRICE_DEMO.setupSeconds.qc * qc.attempts);
    expect(qc.readout).toBe(PRICE_DEMO.readoutSeconds * qc.attempts);
    for (const r of result) expect(r.total).toBe(r.setup + r.io + r.compute + r.readout + r.verify);
  });
  it("does not grant quantum speedup for fully depolarized outcomes", () => {
    const qc = priceSearch({ ...base, errorPerIteration: 1 }).find((r) => r.id === "qc")!;
    expect(qc.attempts).toBe(repetitionsForSuccess(1 / base.n, base.confidence));
  });
  it("keeps all ranges finite and makes the chosen comparison conditions consequential", () => {
    for (const n of [2 ** 8, 2 ** 100]) for (const bytes of [0, 1e12]) for (const e of [0, .0001]) for (const result of priceSearch({ ...base, n, bytes, errorPerIteration: e })) expect(Number.isFinite(result.total)).toBe(true);
    const win = (logSize: number) => priceSearch({ ...base, n: 2 ** logSize }).reduce((a, b) => a.total < b.total ? a : b).id;
    expect(win(20)).not.toBe("qc"); expect(win(84)).toBe("qc");
    expect(inputBytes(PRICE_DEMO.logInputMB.min)).toBe(0);
    expect(inputBytes(6)).toBe(1e12);
  });
});
