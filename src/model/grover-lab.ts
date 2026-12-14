import { groverOptimal, groverSuccess } from "./tick";
export { groverOptimal, groverSuccess };
export const GROVER_LAB = { sizes: [4, 8, 16], initialSize: 8, initialTarget: 3, sampleSize: 100, maxHistory: 64 } as const;
export const GROVER_SOURCE = "https://quantum.cloud.ibm.com/learning/en/courses/fundamentals-of-quantum-algorithms/grover-algorithm/number-of-iterations";
export function groverAmplitudes(n: number, iterations: number, target: number): number[] {
  if (!Number.isInteger(n) || n < 2 || !Number.isInteger(iterations) || iterations < 0 || !Number.isInteger(target) || target < 0 || target >= n) throw new RangeError("Invalid Grover preparation");
  const angle = (2 * iterations + 1) * Math.asin(1 / Math.sqrt(n));
  const miss = Math.cos(angle) / Math.sqrt(n - 1);
  return Array.from({ length: n }, (_, index) => index === target ? Math.sin(angle) : miss);
}
export function sampleAmplitudes(amplitudes: number[], count: number, rng: () => number = Math.random): number[] {
  const counts = amplitudes.map(() => 0);
  for (let shot = 0; shot < count; shot++) {
    let remaining = rng();
    let index = 0;
    for (; index < amplitudes.length - 1; index++) { remaining -= amplitudes[index] ** 2; if (remaining < 0) break; }
    counts[index]++;
  }
  return counts;
}
