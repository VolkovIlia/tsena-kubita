/**
 * Exact small teaching models, not estimates of a real machine.
 *
 * Routing: move the control along a shortest path until it is next to the target,
 * apply one CNOT, then undo every routing SWAP. A SWAP is three CNOTs in the
 * chosen gate set. All program gates are scheduled sequentially. In particular,
 * a remote primitive is charged its remote cost ONCE, not its local cost plus
 * that cost a second time. No claim of optimal compilation is made.
 *
 * Correction: the three-data-qubit repetition code with ideal Z₁Z₂/Z₂Z₃
 * syndrome extraction. It corrects a single X error, not general quantum noise.
 * Pauli masks are enough for the supported experiments; the displayed state
 * is calculated from the encoded amplitudes, never from three cloned qubits.
 */

import { basis, cnot, hadamard, measure, uniform } from "./statevector";

export const ARCHITECTURE_SOURCES = {
  register: "https://quantum.cloud.ibm.com/learning/en/courses/basics-of-quantum-information/multiple-systems/quantum-information",
  routing: "https://quantum.cloud.ibm.com/docs/en/qiskit/represent-quantum-computers",
  distributed: "https://arxiv.org/abs/2407.00835",
  cutting: "https://qiskit.github.io/qiskit-cutting/explanation/index.html",
  repetitions: "https://quantum.cloud.ibm.com/docs/en/ibm-quantum-compute/estimate-job-run-time",
  correction: "https://quantum.cloud.ibm.com/docs/en/tutorials/repetition-codes",
} as const;

export type QpuCount = 1 | 2 | 4;
export type Topology = "chain" | "ring" | "full";
export type LinkKind = "classical" | "quantum";
export type ArchitectureMode = "register" | "shots" | "circuit";
export type Edge = readonly [number, number];

export type RegisterPreparation = "uniform" | "ghz";

export const REGISTER_DEMO = {
  minQubits: 1,
  maxQubits: 8,
  initialQubits: 3,
  initialPreparation: "uniform" as RegisterPreparation,
  preparations: ["uniform", "ghz"] as const,
  historyLimit: 6,
  probabilityDecimals: 3,
} as const;

export interface RegisterComponent {
  index: number;
  word: string;
  amplitude: number;
  probability: number;
}

export interface PreparedRegister {
  qubits: number;
  preparation: RegisterPreparation;
  dimension: number;
  components: RegisterComponent[];
  nonzeroComponents: number;
  entangled: boolean;
}

function registerSize(qubits: number): number {
  if (!Number.isInteger(qubits) || qubits < REGISTER_DEMO.minQubits || qubits > REGISTER_DEMO.maxQubits)
    throw new RangeError("Register width outside the teaching model");
  return 2 ** qubits;
}

/** q₁ is the leftmost (most significant) bit in the displayed word. */
export function registerWord(index: number, qubits: number): string {
  const dimension = registerSize(qubits);
  if (!Number.isInteger(index) || index < 0 || index >= dimension) throw new RangeError("Basis index outside register");
  return index.toString(2).padStart(qubits, "0");
}

/**
 * These preparations need only the real-amplitude subset of the existing
 * statevector engine. General pure states have complex amplitudes. Both of
 * these special states have compact descriptions, even though their full
 * basis expansion has 2^n entries. Neither preparation models an algorithmic
 * speedup. At n=1 both choices are |+>; there is no entanglement.
 */
export function prepareRegister(qubits: number, preparation: RegisterPreparation): PreparedRegister {
  const dimension = registerSize(qubits);
  if (!(REGISTER_DEMO.preparations as readonly string[]).includes(preparation))
    throw new RangeError("Unknown register preparation");
  let amplitudes = preparation === "uniform" ? uniform(qubits) : hadamard(basis(qubits), qubits - 1);
  if (preparation === "ghz") {
    for (let target = qubits - 2; target >= 0; target--) amplitudes = cnot(amplitudes, qubits - 1, target);
  }
  const components = amplitudes.map((amplitude, index) => ({
    index, word: registerWord(index, qubits), amplitude, probability: amplitude * amplitude,
  }));
  return {
    qubits, preparation, dimension, components,
    nonzeroComponents: components.filter((component) => component.amplitude !== 0).length,
    entangled: preparation === "ghz" && qubits > 1,
  };
}

/** One independent preparation followed by one joint computational-basis measurement. */
export function samplePreparedRegister(qubits: number, preparation: RegisterPreparation, rng: () => number): RegisterComponent {
  const state = prepareRegister(qubits, preparation);
  const draw = rng();
  if (!Number.isFinite(draw) || draw < 0 || draw >= 1) throw new RangeError("Random draw must lie in [0, 1)");
  const index = measure(state.components.map((component) => component.amplitude), () => draw);
  return state.components[index];
}

/** All rates are intentionally illustrative; time is in abstract gate units. */
export const ARCHITECTURE_DEMO = {
  slots: 4,
  qubitsPerQpu: 4,
  qpuCounts: [1, 2, 4] as const,
  initialQpus: 2 as QpuCount,
  topologies: ["chain", "ring", "full"] as const,
  shots: 48,
  minShots: 12,
  maxShots: 96,
  shotStep: 12,
  oneShotUnits: 12,
  localGateUnits: 1,
  swapCnotCount: 3,
  remoteGateUnits: 4,
  minRemoteUnits: 1,
  maxRemoteUnits: 12,
  localFaultProbability: 0.005,
  remoteFaultProbability: 0.02,
  maxRemoteFaultProbability: 0.15,
  remoteFaultStep: 0.005,
  placement: [0, 1, 2, 3] as readonly number[],
  // Logical wire identifiers; a placement assigns them to physical positions.
  program: [[0, 3], [0, 2], [1, 3], [0, 1]] as readonly Edge[],
} as const;

function integer(value: number, min: number, label: string): void {
  if (!Number.isInteger(value) || value < min) throw new RangeError(`${label}: invalid integer`);
}

function validateCount(count: QpuCount): void {
  if (!(ARCHITECTURE_DEMO.qpuCounts as readonly number[]).includes(count)) throw new RangeError("Unsupported QPU count");
}

export function topologyEdges(nodes: number, topology: Topology): Edge[] {
  integer(nodes, 1, "nodes");
  const edges: Edge[] = [];
  if (topology === "full") {
    for (let a = 0; a < nodes; a++) for (let b = a + 1; b < nodes; b++) edges.push([a, b]);
    return edges;
  }
  for (let a = 0; a + 1 < nodes; a++) edges.push([a, a + 1]);
  if (topology === "ring" && nodes > 2) edges.push([0, nodes - 1]);
  return edges;
}

/** Breadth-first search, deterministic amongst paths of the same length. */
export function shortestPath(nodes: number, edges: readonly Edge[], from: number, to: number): number[] | null {
  integer(nodes, 1, "nodes");
  for (const v of [from, to]) {
    integer(v, 0, "vertex");
    if (v >= nodes) throw new RangeError("Vertex outside graph");
  }
  const neighbours: number[][] = Array.from({ length: nodes }, () => []);
  for (const [a, b] of edges) {
    if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0 || a >= nodes || b >= nodes)
      throw new RangeError("Edge outside graph");
    neighbours[a].push(b);
    neighbours[b].push(a);
  }
  const previous = new Array<number>(nodes).fill(-1);
  previous[from] = from;
  const queue = [from];
  for (let head = 0; head < queue.length; head++) {
    const here = queue[head];
    if (here === to) break;
    for (const next of neighbours[here].sort((a, b) => a - b)) {
      if (previous[next] !== -1) continue;
      previous[next] = here;
      queue.push(next);
    }
  }
  if (previous[to] === -1) return null;
  const path = [to];
  while (path[path.length - 1] !== from) path.push(previous[path[path.length - 1]]);
  return path.reverse();
}

export function moduleForSlot(slot: number, qpus: QpuCount): number {
  validateCount(qpus);
  integer(slot, 0, "slot");
  if (slot >= ARCHITECTURE_DEMO.slots) throw new RangeError("Slot outside demo register");
  return Math.floor((slot * qpus) / ARCHITECTURE_DEMO.slots);
}

export function swapPlacement(placement: readonly number[], a: number, b: number): number[] {
  validatePlacement(placement);
  for (const i of [a, b]) {
    integer(i, 0, "slot");
    if (i >= placement.length) throw new RangeError("Slot outside placement");
  }
  const next = [...placement];
  [next[a], next[b]] = [next[b], next[a]];
  return next;
}

function validatePlacement(placement: readonly number[]): void {
  if (
    placement.length !== ARCHITECTURE_DEMO.slots ||
    new Set(placement).size !== placement.length ||
    placement.some((v) => !Number.isInteger(v) || v < 0 || v >= placement.length)
  ) throw new RangeError("Placement must be a permutation of the demo wires");
}

export interface RoutedOperation {
  kind: "swap" | "gate";
  edge: Edge;
  remote: boolean;
  primitives: number;
}

export interface GateRoute {
  gate: Edge;
  path: number[];
  operations: RoutedOperation[];
  swaps: number;
  localGates: number;
  remoteGates: number;
  executable: boolean;
}

export function routeGate(
  gate: Edge,
  placement: readonly number[],
  qpus: QpuCount,
  topology: Topology,
  link: LinkKind,
): GateRoute {
  validatePlacement(placement);
  validateCount(qpus);
  if (gate[0] === gate[1] || !gate.every((q) => placement.includes(q))) throw new RangeError("Invalid CNOT wires");
  const from = placement.indexOf(gate[0]);
  const to = placement.indexOf(gate[1]);
  const edges = topologyEdges(placement.length, topology);
  const availableEdges = link === "quantum" ? edges : edges.filter(([a, b]) => moduleForSlot(a, qpus) === moduleForSlot(b, qpus));
  const availablePath = shortestPath(placement.length, availableEdges, from, to);
  // Retain the required route when the classical-only connection cannot execute it.
  const path = availablePath ?? shortestPath(placement.length, edges, from, to)!;
  const operations: RoutedOperation[] = [];
  const push = (kind: RoutedOperation["kind"], a: number, b: number) => operations.push({
    kind,
    edge: [a, b],
    remote: moduleForSlot(a, qpus) !== moduleForSlot(b, qpus),
    primitives: kind === "swap" ? ARCHITECTURE_DEMO.swapCnotCount : 1,
  });
  for (let i = 0; i + 2 < path.length; i++) push("swap", path[i], path[i + 1]);
  push("gate", path[path.length - 2], path[path.length - 1]);
  for (let i = path.length - 3; i >= 0; i--) push("swap", path[i], path[i + 1]);
  return {
    gate,
    path,
    operations,
    swaps: operations.filter((op) => op.kind === "swap").length,
    localGates: operations.filter((op) => !op.remote).reduce((n, op) => n + op.primitives, 0),
    remoteGates: operations.filter((op) => op.remote).reduce((n, op) => n + op.primitives, 0),
    executable: availablePath !== null,
  };
}

export interface CircuitConfiguration {
  placement: readonly number[];
  qpus: QpuCount;
  topology: Topology;
  link: LinkKind;
  remoteGateUnits?: number;
  remoteFaultProbability?: number;
  program?: readonly Edge[];
}

export function analyzeCircuit(config: CircuitConfiguration) {
  const remoteUnits = config.remoteGateUnits ?? ARCHITECTURE_DEMO.remoteGateUnits;
  const remoteFault = config.remoteFaultProbability ?? ARCHITECTURE_DEMO.remoteFaultProbability;
  if (!Number.isFinite(remoteUnits) || remoteUnits <= 0) throw new RangeError("Invalid remote gate duration");
  if (!Number.isFinite(remoteFault) || remoteFault < 0 || remoteFault > 1) throw new RangeError("Invalid fault probability");
  const routes = (config.program ?? ARCHITECTURE_DEMO.program).map((gate) => routeGate(gate, config.placement, config.qpus, config.topology, config.link));
  const localGates = routes.reduce((n, route) => n + route.localGates, 0);
  const remoteGates = routes.reduce((n, route) => n + route.remoteGates, 0);
  const executable = routes.every((route) => route.executable);
  const localUnits = localGates * ARCHITECTURE_DEMO.localGateUnits;
  const linkUnits = remoteGates * remoteUnits;
  return {
    routes,
    localGates,
    remoteGates,
    totalGates: localGates + remoteGates,
    swaps: routes.reduce((n, route) => n + route.swaps, 0),
    executable,
    localUnits,
    linkUnits,
    duration: executable ? localUnits + linkUnits : null,
    // Probability of no independently sampled fault, NOT algorithmic success/fidelity.
    noFaultProbability: executable
      ? (1 - ARCHITECTURE_DEMO.localFaultProbability) ** localGates * (1 - remoteFault) ** remoteGates
      : null,
    registerWidth: ARCHITECTURE_DEMO.slots,
    availableWidth: ARCHITECTURE_DEMO.qubitsPerQpu * (config.link === "quantum" ? config.qpus : 1),
  };
}

/** Balanced independent repeats; an extra QPU changes throughput, not circuit width. */
export function distributeShots(shots: number, qpus: QpuCount): number[] {
  integer(shots, 0, "shots");
  validateCount(qpus);
  return Array.from({ length: qpus }, (_, i) => Math.floor(shots / qpus) + (i < shots % qpus ? 1 : 0));
}

export function analyzeShots(shots: number, qpus: QpuCount) {
  const loads = distributeShots(shots, qpus);
  const duration = Math.max(...loads) * ARCHITECTURE_DEMO.oneShotUnits;
  return {
    loads,
    duration,
    speedup: duration === 0 ? 1 : (shots * ARCHITECTURE_DEMO.oneShotUnits) / duration,
    circuitWidth: ARCHITECTURE_DEMO.qubitsPerQpu,
    totalShots: shots,
  };
}

export type LogicalInput = "zero" | "one" | "plus";
export type FaultKind = "x" | "z";
export type Syndrome = readonly [0 | 1, 0 | 1];
export interface PauliErrors { x: number; z: number }

export const CORRECTION_DEMO = {
  dataQubits: 3,
  ancillaQubits: 2,
  physicalQubits: 5,
  logicalQubits: 1,
  states: ["zero", "one", "plus"] as const,
  data: [0, 1, 2] as const,
  checks: [[0, 1], [1, 2]] as readonly Edge[],
  dimension: 8,
  allDataMask: 7,
} as const;

function validateMask(mask: number): void {
  integer(mask, 0, "Pauli mask");
  if (mask > CORRECTION_DEMO.allDataMask) throw new RangeError("Pauli mask outside data register");
}

export function parity(mask: number): 0 | 1 {
  validateMask(mask);
  return (((mask & 1) + ((mask >> 1) & 1) + ((mask >> 2) & 1)) % 2) as 0 | 1;
}

export function toggleFault(errors: PauliErrors, kind: FaultKind, qubit: number): PauliErrors {
  validateMask(errors.x);
  validateMask(errors.z);
  integer(qubit, 0, "data qubit");
  if (qubit >= CORRECTION_DEMO.dataQubits) throw new RangeError("Data qubit outside repetition code");
  return { ...errors, [kind]: errors[kind] ^ (1 << qubit) };
}

export function syndromeOf(xMask: number): Syndrome {
  validateMask(xMask);
  return [((xMask ^ (xMask >> 1)) & 1) as 0 | 1, (((xMask >> 1) ^ (xMask >> 2)) & 1) as 0 | 1];
}

/** Decoder hypothesis: no error or exactly one data-qubit X error. */
export function correctionTarget(syndrome: Syndrome): number | null {
  if (syndrome[0] && syndrome[1]) return 1;
  if (syndrome[0]) return 0;
  if (syndrome[1]) return 2;
  return null;
}

export function correctBitFlip(errors: PauliErrors) {
  validateMask(errors.z);
  const syndrome = syndromeOf(errors.x);
  const target = correctionTarget(syndrome);
  return { syndrome, target, errors: { x: target === null ? errors.x : errors.x ^ (1 << target), z: errors.z } };
}

/** Data wire D₁ is on the left in the UI and is the low bit of the internal mask. */
export function dataWord(index: number): string {
  validateMask(index);
  return CORRECTION_DEMO.data.map((q) => String((index >> q) & 1)).join("");
}

/** Encode α|0〉+β|1〉as α|000〉+β|111〉, then apply X and Z masks. */
export function encodedState(input: LogicalInput, errors: PauliErrors = { x: 0, z: 0 }): number[] {
  validateMask(errors.x);
  validateMask(errors.z);
  const [alpha, beta] = input === "zero" ? [1, 0] : input === "one" ? [0, 1] : [1 / Math.SQRT2, 1 / Math.SQRT2];
  const state = new Array<number>(CORRECTION_DEMO.dimension).fill(0);
  for (const [word, amplitude] of [[0, alpha], [CORRECTION_DEMO.allDataMask, beta]]) {
    const index = word ^ errors.x;
    state[index] = amplitude * (parity(index & errors.z) ? -1 : 1);
  }
  return state;
}

export function encodedFidelity(input: LogicalInput, errors: PauliErrors): number {
  const expected = encodedState(input);
  const actual = encodedState(input, errors);
  const overlap = expected.reduce((sum, a, i) => sum + a * actual[i], 0);
  return Math.min(1, Math.max(0, overlap * overlap));
}
