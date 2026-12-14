/**
 * Exact teaching model for one or two qubits. Qubit A is the most significant
 * bit: the two-qubit basis is |00>, |01>, |10>, |11>.
 *
 * A classical mixture is an ensemble, not a sum of amplitudes. We keep at most
 * four short pure vectors for the built-in preparations; no general 4^n density
 * simulator or hardware parameters are needed. All operations are immutable.
 */
export interface Complex { readonly re: number; readonly im: number }
export interface EnsembleMember {
  readonly weight: number;
  readonly amplitudes: readonly Complex[];
}
export interface QuantumState {
  readonly qubits: 1 | 2;
  readonly ensemble: readonly EnsembleMember[];
}
export type MeasurementBasis = "Z" | "X";
export type QubitPreparation = "zero" | "plus" | "one";
export type PairPreparation = "independent" | "classical" | "bell" | "zero";

export const QUBIT_LAB = {
  phase: { min: 0, max: 360, step: 1, initial: 0 },
  halfTurn: 180,
  quarterTurn: 90,
  batchSize: 100,
  historyLimit: 8,
  initialPreparation: "plus" as QubitPreparation,
  initialPairPreparation: "classical" as PairPreparation,
  initialBasis: "Z" as MeasurementBasis,
  numericTolerance: 1e-12,
  displayDecimals: 2,
} as const;

export const MEASUREMENT_BASES: readonly MeasurementBasis[] = ["Z", "X"];
export const QUBIT_PREPARATIONS: readonly QubitPreparation[] = ["zero", "plus", "one"];
export const PAIR_PREPARATIONS: readonly Exclude<PairPreparation, "zero">[] = ["independent", "classical", "bell"];
export const BIT_VALUES = [0, 1] as const;
export const PAIR_LABELS = ["00", "01", "10", "11"] as const;
export const QUBIT_NOTATION = {
  zero: "|0⟩", one: "|1⟩", plus: "|+⟩", minus: "|−⟩",
  pairZero: "|00⟩", pairOne: "|11⟩", half: "½",
  preparation: { zero: "|0⟩", plus: "|+⟩", one: "|1⟩" },
  born: "P(0) = |α|², P(1) = |β|²; |α|² + |β|² = 1",
  phase: "|ψ⟩ = eⁱχ(α|0⟩ + eⁱφβ|1⟩)",
  hadamard: "H(α, β) = ((α + β)/√2, (α − β)/√2)",
  mixture: "ρ = ½|0⟩⟨0| + ½|1⟩⟨1| = I/2",
  bell: "|Φ⁺⟩ = (|00⟩ + |11⟩)/√2",
  classical: "ρ = ½|00⟩⟨00| + ½|11⟩⟨11|",
  xLabels: ["+", "−"],
} as const;

const EPS = QUBIT_LAB.numericTolerance;
export const complex = (re: number, im = 0): Complex => ({ re, im });
export const normSquared = (z: Complex): number => z.re * z.re + z.im * z.im;
export const complexMagnitude = (z: Complex): number => Math.hypot(z.re, z.im);
export const complexPhase = (z: Complex): number => Math.atan2(z.im, z.re);
const scale = (z: Complex, x: number): Complex => complex(z.re * x, z.im * x);
const add = (a: Complex, b: Complex): Complex => complex(a.re + b.re, a.im + b.im);
const multiply = (a: Complex, b: Complex): Complex => complex(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re);
const conjugate = (a: Complex): Complex => complex(a.re, -a.im);

function normalized(amplitudes: readonly Complex[]): Complex[] {
  if (amplitudes.length !== 2 && amplitudes.length !== 4) throw new RangeError("Only one or two qubits are supported");
  if (amplitudes.some((a) => !Number.isFinite(a.re) || !Number.isFinite(a.im))) throw new RangeError("Amplitudes must be finite");
  const norm = amplitudes.reduce((total, a) => total + normSquared(a), 0);
  if (!(norm > 0) || !Number.isFinite(norm)) throw new RangeError("The zero vector is not a quantum state");
  return amplitudes.map((a) => scale(a, 1 / Math.sqrt(norm)));
}

export function pureState(amplitudes: readonly Complex[]): QuantumState {
  const vector = normalized(amplitudes);
  return { qubits: vector.length === 2 ? 1 : 2, ensemble: [{ weight: 1, amplitudes: vector }] };
}

export function mixedState(members: readonly EnsembleMember[]): QuantumState {
  if (!members.length || members.some((m) => !Number.isFinite(m.weight) || m.weight < 0)) throw new RangeError("Mixture weights must be non-negative");
  const total = members.reduce((sum, m) => sum + m.weight, 0);
  if (!(total > 0) || !Number.isFinite(total)) throw new RangeError("Mixture needs positive total weight");
  const dimension = members[0].amplitudes.length;
  if (members.some((m) => m.amplitudes.length !== dimension)) throw new RangeError("Mixture dimensions must match");
  const ensemble = members.filter((m) => m.weight > 0).map((m) => ({ weight: m.weight / total, amplitudes: normalized(m.amplitudes) }));
  return { qubits: dimension === 2 ? 1 : 2, ensemble };
}

export function basisState(qubits: 1 | 2, index = 0): QuantumState {
  const dimension = 2 ** qubits;
  if (!Number.isInteger(index) || index < 0 || index >= dimension) throw new RangeError("Invalid basis index");
  return pureState(Array.from({ length: dimension }, (_, i) => complex(i === index ? 1 : 0)));
}

function bitMask(state: QuantumState, qubit: number): number {
  if (!Number.isInteger(qubit) || qubit < 0 || qubit >= state.qubits) throw new RangeError("Invalid qubit index");
  return 1 << (state.qubits - qubit - 1);
}

function mapVectors(state: QuantumState, operation: (a: readonly Complex[]) => readonly Complex[]): QuantumState {
  return { qubits: state.qubits, ensemble: state.ensemble.map((member) => ({ weight: member.weight, amplitudes: operation(member.amplitudes) })) };
}

export function applyHadamard(state: QuantumState, qubit = 0): QuantumState {
  const mask = bitMask(state, qubit);
  return mapVectors(state, (a) => {
    const output = a.slice();
    for (let i = 0; i < a.length; i++) {
      if (i & mask) continue;
      output[i] = scale(add(a[i], a[i | mask]), Math.SQRT1_2);
      output[i | mask] = scale(add(a[i], scale(a[i | mask], -1)), Math.SQRT1_2);
    }
    return output;
  });
}

export function applyPhase(state: QuantumState, degrees: number, qubit = 0): QuantumState {
  if (!Number.isFinite(degrees)) throw new RangeError("Phase must be finite");
  const mask = bitMask(state, qubit);
  const radians = degrees * Math.PI / QUBIT_LAB.halfTurn;
  const phase = complex(Math.cos(radians), Math.sin(radians));
  return mapVectors(state, (a) => a.map((value, i) => i & mask ? multiply(value, phase) : value));
}

export function applyGlobalPhase(state: QuantumState, degrees: number): QuantumState {
  if (!Number.isFinite(degrees)) throw new RangeError("Phase must be finite");
  const radians = degrees * Math.PI / QUBIT_LAB.halfTurn;
  const phase = complex(Math.cos(radians), Math.sin(radians));
  return mapVectors(state, (a) => a.map((value) => multiply(value, phase)));
}

export const applyZ = (state: QuantumState, qubit = 0): QuantumState => applyPhase(state, QUBIT_LAB.halfTurn, qubit);

export function applyCnot(state: QuantumState, control = 0, target = 1): QuantumState {
  const controlMask = bitMask(state, control);
  const targetMask = bitMask(state, target);
  if (control === target) throw new RangeError("Control and target must differ");
  return mapVectors(state, (a) => a.map((_, i) => a[i & controlMask ? i ^ targetMask : i]));
}

export function prepareQubit(preparation: QubitPreparation = QUBIT_LAB.initialPreparation): QuantumState {
  if (preparation === "zero") return basisState(1);
  if (preparation === "one") return basisState(1, 1);
  return applyHadamard(basisState(1));
}

export function prepareMixedQubit(): QuantumState {
  return mixedState(BIT_VALUES.map((bit) => ({ weight: 1 / BIT_VALUES.length, amplitudes: basisState(1, bit).ensemble[0].amplitudes })));
}

export function preparePair(preparation: PairPreparation): QuantumState {
  if (preparation === "zero") return basisState(2);
  if (preparation === "bell") return applyCnot(applyHadamard(basisState(2)));
  const indices = preparation === "classical" ? [0, 3] : [0, 1, 2, 3];
  return mixedState(indices.map((index) => ({ weight: 1 / indices.length, amplitudes: basisState(2, index).ensemble[0].amplitudes })));
}

/** Density matrix entry, computed only where a display or comparison needs it. */
export function densityElement(state: QuantumState, row: number, column: number): Complex {
  const dimension = 2 ** state.qubits;
  if (![row, column].every((index) => Number.isInteger(index) && index >= 0 && index < dimension)) throw new RangeError("Invalid density index");
  return state.ensemble.reduce((sum, m) => add(sum, scale(multiply(m.amplitudes[row], conjugate(m.amplitudes[column])), m.weight)), complex(0));
}

export function purity(state: QuantumState): number {
  const dimension = 2 ** state.qubits;
  let total = 0;
  for (let row = 0; row < dimension; row++) for (let column = 0; column < dimension; column++) total += normSquared(densityElement(state, row, column));
  return Math.min(1, Math.max(0, total));
}

function inMeasurementBasis(state: QuantumState, bases: readonly MeasurementBasis[]): QuantumState {
  if (bases.length !== state.qubits || bases.some((basis) => basis !== "Z" && basis !== "X")) throw new RangeError("One X/Z basis is required for each qubit");
  return bases.reduce((current, basis, index) => basis === "X" ? applyHadamard(current, index) : current, state);
}

/** Born probabilities. Mixture weights are applied after squaring amplitudes. */
export function outcomeProbabilities(state: QuantumState, bases: readonly MeasurementBasis[] = Array.from({ length: state.qubits }, () => "Z")): number[] {
  const rotated = inMeasurementBasis(state, bases);
  const values = Array.from({ length: 2 ** state.qubits }, (_, i) => rotated.ensemble.reduce((sum, m) => sum + m.weight * normSquared(m.amplitudes[i]), 0));
  const cleaned = values.map((value) => value < EPS ? 0 : value);
  const total = cleaned.reduce((sum, value) => sum + value, 0);
  return cleaned.map((value) => value / total);
}

export function marginalProbabilities(state: QuantumState, qubit: number, basis: MeasurementBasis): readonly [number, number] {
  const mask = bitMask(state, qubit);
  const bases: MeasurementBasis[] = Array.from({ length: state.qubits }, () => "Z");
  bases[qubit] = basis;
  const rawZero = outcomeProbabilities(state, bases).reduce((sum, probability, i) => sum + (i & mask ? 0 : probability), 0);
  const zero = Math.min(1, Math.max(0, rawZero));
  return [zero, 1 - zero];
}

function sampleIndex(probabilities: readonly number[], random: () => number): number {
  const draw = random();
  if (!Number.isFinite(draw) || draw < 0 || draw >= 1) throw new RangeError("Random draw must be in [0, 1)");
  let cumulative = 0;
  let last = 0;
  for (let i = 0; i < probabilities.length; i++) {
    if (probabilities[i] <= 0) continue;
    cumulative += probabilities[i];
    last = i;
    if (draw < cumulative) return i;
  }
  return last;
}

export interface QubitMeasurement { readonly outcome: 0 | 1; readonly probability: number; readonly state: QuantumState }

/** A selective projective measurement. The returned state retains collapse. */
export function measureQubit(state: QuantumState, qubit: number, basis: MeasurementBasis, random: () => number = Math.random): QubitMeasurement {
  const mask = bitMask(state, qubit);
  const probabilities = marginalProbabilities(state, qubit, basis);
  const outcome = sampleIndex(probabilities, random) as 0 | 1;
  const probability = probabilities[outcome];
  const rotated = basis === "X" ? applyHadamard(state, qubit) : state;
  const members: EnsembleMember[] = [];
  for (const member of rotated.ensemble) {
    const projected = member.amplitudes.map((a, i) => Number(Boolean(i & mask)) === outcome ? a : complex(0));
    const norm = projected.reduce((sum, a) => sum + normSquared(a), 0);
    if (norm === 0) continue;
    members.push({ weight: member.weight * norm / probability, amplitudes: normalized(projected) });
  }
  const collapsed = mixedState(members);
  return { outcome, probability, state: basis === "X" ? applyHadamard(collapsed, qubit) : collapsed };
}

export interface RegisterMeasurement { readonly outcome: number; readonly probability: number; readonly state: QuantumState }

export function measureRegister(state: QuantumState, bases: readonly MeasurementBasis[], random: () => number = Math.random): RegisterMeasurement {
  const probabilities = outcomeProbabilities(state, bases);
  const outcome = sampleIndex(probabilities, random);
  const collapsed = inMeasurementBasis(basisState(state.qubits, outcome), bases);
  return { outcome, probability: probabilities[outcome], state: collapsed };
}

/** Independent preparations: this function deliberately never updates state. */
export function samplePreparations(state: QuantumState, bases: readonly MeasurementBasis[], count: number = QUBIT_LAB.batchSize, random: () => number = Math.random): number[] {
  if (!Number.isSafeInteger(count) || count < 0) throw new RangeError("Shot count must be a non-negative integer");
  const probabilities = outcomeProbabilities(state, bases);
  const counts = probabilities.map(() => 0);
  for (let i = 0; i < count; i++) counts[sampleIndex(probabilities, random)]++;
  return counts;
}
