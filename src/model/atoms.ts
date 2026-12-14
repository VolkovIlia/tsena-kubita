import data from "../../data/atoms.json";

export type SpeciesId = "na23" | "rb87" | "cs133" | "yb171";
export interface PhysicalParameter {
  value: number;
  unit: string;
  source: string;
  verified: boolean;
}
export interface AtomicSpecies {
  id: SpeciesId;
  symbol: string;
  isotope: number;
  massU: PhysicalParameter;
  nuclearSpin: PhysicalParameter;
  d2WavelengthNm: PhysicalParameter | null;
  recoilReferenceMmPerS: PhysicalParameter | null;
  memory: { kind: "quadratic" | "linear"; coefficient: PhysicalParameter };
  sourceIds: string[];
}

export const ATOMS = data.species as AtomicSpecies[];
export const ATOM_SOURCES = data.sources;
export const ATOM_SETTINGS = data.teaching;
export const RB_APPARATUS = data.rb87Apparatus;
export const PHYSICAL_CONSTANTS = {
  h: data.constants.planckJs.value,
  u: data.constants.atomicMassKg.value,
  kB: data.constants.boltzmannJPerK.value,
} as const;

export function atomById(id: SpeciesId): AtomicSpecies {
  return ATOMS.find((atom) => atom.id === id)!;
}

const finite = (value: number, label: string) => {
  if (!Number.isFinite(value)) throw new RangeError(`${label} must be finite`);
  return value;
};
const nonnegative = (value: number, label: string) => {
  finite(value, label);
  if (value < 0) throw new RangeError(`${label} must be nonnegative`);
  return value;
};
const probability = (value: number, label: string) => {
  nonnegative(value, label);
  if (value > 1) throw new RangeError(`${label} must not exceed one`);
  return value;
};
const clampProbability = (value: number) => Math.max(0, Math.min(1, value));

export function atomicMassKg(atom: AtomicSpecies): number {
  return atom.massU.value * PHYSICAL_CONSTANTS.u;
}

/** Momentum transfer from one absorption. SI output, m/s. Null is unsupported, not zero. */
export function recoilVelocity(atom: AtomicSpecies): number | null {
  if (!atom.d2WavelengthNm) return null;
  return PHYSICAL_CONSTANTS.h / (atomicMassKg(atom) * atom.d2WavelengthNm.value * 1e-9);
}

/** One Cartesian component of a classical Maxwell distribution; temperature is in kelvin. */
export function thermalVelocitySigma(atom: AtomicSpecies, temperatureK: number): number {
  return Math.sqrt(PHYSICAL_CONSTANTS.kB * nonnegative(temperatureK, "temperature") / atomicMassKg(atom));
}

export interface RamseyOptions {
  biasGauss: number;
  sigmaGauss: number;
  seconds: number;
  analyzerPhaseRad?: number;
}
export interface RamseyResult {
  re: number;
  im: number;
  contrast: number;
  phase: number;
  probabilityZero: number;
  /** Local derivative at the bias field, not the full quadratic-noise model. */
  sensitivityHzPerGauss: number;
}

export function ramseyProbability(coherence: Pick<RamseyResult, "re" | "im">, phaseRad: number): number {
  finite(phaseRad, "analysis phase");
  return clampProbability((1 + coherence.re * Math.cos(phaseRad) - coherence.im * Math.sin(phaseRad)) / 2);
}

/**
 * Exact Gaussian integral for a scalar field that is static within each Ramsey shot.
 * For the alkali clock pair: delta nu = kappa[(B0 + dB)^2 - B0^2].
 * For ground-state Yb nuclear spin: delta nu = s dB.
 * This is ONLY magnetic dephasing, with ideal preparation, pulses and readout.
 */
export function magneticRamsey(atom: AtomicSpecies, options: RamseyOptions): RamseyResult {
  const B0 = finite(options.biasGauss, "bias field");
  const sigma = nonnegative(options.sigmaGauss, "field noise");
  const t = nonnegative(options.seconds, "storage time");
  const coefficient = atom.memory.coefficient.value;
  let contrast: number;
  let phase: number;
  let sensitivity: number;

  if (atom.memory.kind === "linear") {
    sensitivity = coefficient;
    const phaseSigma = 2 * Math.PI * t * sensitivity * sigma;
    contrast = Math.exp(-0.5 * phaseSigma * phaseSigma);
    phase = 0;
  } else {
    sensitivity = 2 * coefficient * B0;
    const a = 4 * Math.PI * coefficient * t * B0;
    const b = 2 * Math.PI * coefficient * t;
    const x = 2 * b * sigma * sigma;
    const denominator = 1 + x * x;
    const exponent = -(a * a * sigma * sigma) / (2 * denominator);
    contrast = Math.pow(denominator, -0.25) * Math.exp(exponent);
    phase = Math.atan(x) / 2 + exponent * x;
  }

  const re = contrast * Math.cos(phase);
  const im = contrast * Math.sin(phase);
  return {
    re,
    im,
    contrast,
    phase,
    probabilityZero: ramseyProbability({ re, im }, options.analyzerPhaseRad ?? 0),
    sensitivityHzPerGauss: sensitivity,
  };
}

/** A common curvature, defined by the chosen teaching frequency of Rb-87. N/m. */
export const REFERENCE_TRAP_CURVATURE =
  atomicMassKg(atomById("rb87")) * Math.pow(2 * Math.PI * ATOM_SETTINGS.trap.referenceFrequencyHz, 2);

export function trapAngularFrequency(atom: AtomicSpecies, curvatureNPerM: number): number {
  return Math.sqrt(nonnegative(curvatureNPerM, "trap curvature") / atomicMassKg(atom));
}

/** Undamped harmonic centre-of-mass motion. Same initial displacement and zero initial velocity. */
export function harmonicMotion(atom: AtomicSpecies, curvatureNPerM: number, seconds: number, amplitudeM: number) {
  const omega = trapAngularFrequency(atom, curvatureNPerM);
  finite(amplitudeM, "initial displacement");
  nonnegative(seconds, "time");
  return {
    xM: amplitudeM * Math.cos(omega * seconds),
    vMPerS: -amplitudeM * omega * Math.sin(omega * seconds),
    frequencyHz: omega / (2 * Math.PI),
    energyJ: 0.5 * curvatureNPerM * amplitudeM * amplitudeM,
  };
}

export interface BlochState { x: number; y: number; z: number }
export type MeasurementAxis = "z" | "x";
export interface AtomPulse {
  rabiHz: number;
  detuningHz: number;
  phaseRad: number;
  seconds: number;
}
export const ZERO_ATOM: Readonly<BlochState> = { x: 0, y: 0, z: 1 };

/** Exact isolated two-level unitary for a constant drive, in the rotating frame. */
export function driveAtom(state: BlochState, pulse: AtomPulse): BlochState {
  const drive = nonnegative(pulse.rabiHz, "Rabi frequency");
  const detuning = finite(pulse.detuningHz, "detuning");
  const seconds = nonnegative(pulse.seconds, "pulse duration");
  const phase = finite(pulse.phaseRad, "pulse phase");
  const scale = Math.hypot(drive, detuning);
  if (scale === 0 || seconds === 0) return { ...state };
  const nx = drive * Math.cos(phase) / scale;
  const ny = drive * Math.sin(phase) / scale;
  const nz = detuning / scale;
  const angle = 2 * Math.PI * scale * seconds;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const dot = nx * state.x + ny * state.y + nz * state.z;
  return {
    x: c * state.x + s * (ny * state.z - nz * state.y) + (1 - c) * dot * nx,
    y: c * state.y + s * (nz * state.x - nx * state.z) + (1 - c) * dot * ny,
    z: c * state.z + s * (nx * state.y - ny * state.x) + (1 - c) * dot * nz,
  };
}

export function atomProbabilityZero(state: BlochState, axis: MeasurementAxis = "z"): number {
  return clampProbability((1 + state[axis]) / 2);
}

export function atomReadoutDistribution(state: BlochState, axis: MeasurementAxis, loss: number, flip: number) {
  probability(loss, "loss probability");
  probability(flip, "readout error probability");
  const p0 = atomProbabilityZero(state, axis);
  const registeredZero = (1 - flip) * p0 + flip * (1 - p0);
  return {
    zero: (1 - loss) * registeredZero,
    one: (1 - loss) * (1 - registeredZero),
    lost: loss,
  };
}

export interface AtomShot {
  recorded: 0 | 1 | "lost";
  physical: 0 | 1 | null;
  state: BlochState | null;
}

/** Loss, projective outcome, and a classical record flip are independent teaching channels. */
export function measureAtom(
  state: BlochState,
  axis: MeasurementAxis,
  loss: number,
  flip: number,
  random: () => number,
): AtomShot {
  probability(loss, "loss probability");
  probability(flip, "readout error probability");
  const lossDraw = random();
  const stateDraw = random();
  const recordDraw = random();
  if (lossDraw < loss) return { recorded: "lost", physical: null, state: null };
  const physical = stateDraw < atomProbabilityZero(state, axis) ? 0 : 1;
  const recorded = (recordDraw < flip ? 1 - physical : physical) as 0 | 1;
  const collapsed = { x: 0, y: 0, z: 0 };
  collapsed[axis] = physical === 0 ? 1 : -1;
  return { recorded, physical, state: collapsed };
}

/** Reproducible teaching samples; not a cryptographic or physical random source. */
export function atomRandom(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value += 0x6d2b79f5;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function countRamseyShots(p0: number, shots: number, random: () => number): { zero: number; one: number } {
  probability(p0, "outcome probability");
  if (!Number.isSafeInteger(shots) || shots < 0) throw new RangeError("shots must be a nonnegative integer");
  let zero = 0;
  for (let i = 0; i < shots; i++) if (random() < p0) zero++;
  return { zero, one: shots - zero };
}
