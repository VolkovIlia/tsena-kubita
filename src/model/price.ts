import { executors, groverOptimal, groverSuccess, type ExecutorId } from "./tick";
import params from "../../data/params.json";

/** Teaching choices, not measurements of hardware. Rates retain their original dated sources. */
export const PRICE_DEMO = {
  logSize: { min: 8, max: 100, initial: 40 }, logCheck: { min: 0, max: 6, initial: 2 },
  logInputMB: { min: -3, max: 6, initial: -3 }, confidence: { min: .9, max: .999, initial: .99, step: .001 },
  errorPerIteration: { min: 0, max: .0001, initial: 0, step: .000001 },
  setupSeconds: { core: .000001, cores: .00001, gpu: .00005, qc: .001 },
  readoutSeconds: .001, cpuInputBytesPerSecond: 16e9,
  presets: {
    small: { logSize: 20, logCheck: 2, logInputMB: -3 },
    wide: { logSize: 84, logCheck: 2, logInputMB: -3 },
    input: { logSize: 20, logCheck: 2, logInputMB: 6 },
  },
} as const;
export const PRICE_IDS: ExecutorId[] = ["core", "cores", "gpu", "qc"];
export const PRICE_SOURCES = { performance: "https://arxiv.org/abs/2307.00523", iterations: "https://quantum.cloud.ibm.com/learning/en/courses/fundamentals-of-quantum-algorithms/grover-algorithm/number-of-iterations", cpu: params.executors.cores.source_url };
export type PriceInput = { n: number; checkTicks: number; bytes: number; confidence: number; errorPerIteration: number };
export type PriceResult = { id: ExecutorId; checks: number; attempts: number; success: number; setup: number; io: number; compute: number; readout: number; verify: number; total: number };

export function repetitionsForSuccess(probability: number, confidence: number): number {
  if (!(probability > 0) || !(confidence > 0 && confidence < 1)) throw new RangeError("Invalid success probabilities");
  if (probability >= 1) return 1;
  return Math.max(1, Math.ceil(Math.log1p(-confidence) / Math.log1p(-probability)));
}

export function priceSearch(input: PriceInput): PriceResult[] {
  const { n, checkTicks, bytes, confidence, errorPerIteration } = input;
  if (!Number.isFinite(n) || n < 4 || !(checkTicks > 0) || !(bytes >= 0) || !(confidence > 0 && confidence < 1) || !(errorPerIteration >= 0 && errorPerIteration <= 1)) throw new RangeError("Invalid search configuration");
  const k = groverOptimal(n);
  const ideal = Math.min(1, Math.max(0, groverSuccess(n, k)));
  // Explicit whole-register depolarizing channel per iteration; not a hardware gate error.
  const visibility = errorPerIteration === 1 ? 0 : Math.exp(k * Math.log1p(-errorPerIteration));
  const singleSuccess = visibility * ideal + (1 - visibility) / n;
  const repetitions = repetitionsForSuccess(singleSuccess, confidence);
  return PRICE_IDS.map((id) => {
    const quantum = id === "qc";
    const attempts = quantum ? repetitions : 1;
    // Unique target uniformly distributed; inspect distinct candidates without replacement.
    const checks = quantum ? k : Math.ceil(confidence * n);
    const setup = PRICE_DEMO.setupSeconds[id] * attempts;
    const bandwidth = id === "qc" ? params.io_gbit_per_s.qc.value * 1e9 / 8 : id === "gpu" ? params.io_gbit_per_s.gpu.value * 1e9 / 8 : PRICE_DEMO.cpuInputBytesPerSecond;
    // Quantum input is prepared anew for each independent run; classical data is retained.
    const io = bytes / bandwidth * attempts;
    const compute = checks * checkTicks / executors[id].ops_per_s * attempts;
    const readout = quantum ? PRICE_DEMO.readoutSeconds * attempts : 0;
    const verify = quantum ? checkTicks / executors.core.ops_per_s * attempts : 0;
    const success = quantum ? -Math.expm1(attempts * Math.log1p(-singleSuccess)) : Math.min(1, checks / n);
    return { id, checks, attempts, success, setup, io, compute, readout, verify, total: setup + io + compute + readout + verify };
  });
}

export function inputBytes(logMB: number): number { return logMB <= PRICE_DEMO.logInputMB.min ? 0 : 10 ** logMB * 1e6; }
