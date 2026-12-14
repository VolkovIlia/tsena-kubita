import { describe, expect, it } from "vitest";
import {
  ARCHITECTURE_DEMO, CORRECTION_DEMO, REGISTER_DEMO, analyzeCircuit, analyzeShots, correctBitFlip,
  dataWord, distributeShots, encodedFidelity, encodedState, routeGate, shortestPath,
  swapPlacement, syndromeOf, toggleFault, topologyEdges, prepareRegister, registerWord, samplePreparedRegister,
} from "./architecture";

describe("register width and one measured word", () => {
  it("doubles the full basis with each carrier and keeps both preparations normalized", () => {
    let previousDimension = 1;
    for (let n = REGISTER_DEMO.minQubits; n <= REGISTER_DEMO.maxQubits; n++) {
      for (const preparation of REGISTER_DEMO.preparations) {
        const state = prepareRegister(n, preparation);
        expect(state.dimension).toBe(previousDimension * 2);
        expect(state.components).toHaveLength(2 ** n);
        expect(new Set(state.components.map((component) => component.word)).size).toBe(state.dimension);
        expect(state.components.every((component) => component.word.length === n)).toBe(true);
        expect(state.components.reduce((sum, component) => sum + component.probability, 0)).toBeCloseTo(1, 12);
        expect(state.nonzeroComponents).toBe(preparation === "uniform" ? 2 ** n : 2);
        for (const component of state.components.filter((component) => component.probability > 0)) {
          expect(component.amplitude).toBeCloseTo(preparation === "uniform" ? 1 / Math.sqrt(2 ** n) : Math.SQRT1_2, 12);
        }
      }
      previousDimension *= 2;
    }
  });

  it("distinguishes independent uniform bits from the correlated GHZ preparation", () => {
    const product = prepareRegister(3, "uniform");
    const ghz = prepareRegister(3, "ghz");
    expect(product.entangled).toBe(false);
    expect(ghz.entangled).toBe(true);
    for (const state of [product, ghz]) {
      for (let q = 0; q < state.qubits; q++) {
        expect(state.components.filter((component) => component.word[q] === "1").reduce((sum, component) => sum + component.probability, 0)).toBeCloseTo(0.5, 12);
      }
    }
    expect(product.components[1].probability).toBeCloseTo(1 / 8, 12);
    expect(ghz.components.filter((component) => component.probability > 0).map((component) => component.word)).toEqual(["000", "111"]);
    expect(prepareRegister(1, "ghz").entangled).toBe(false);
    expect(prepareRegister(1, "ghz").components).toEqual(prepareRegister(1, "uniform").components);
  });

  it("one joint measurement yields exactly one fixed-width word, including rare endpoints", () => {
    for (let i = 0; i < 256; i++) {
      const sample = samplePreparedRegister(8, "uniform", () => (i + 0.5) / 256);
      expect(sample.index).toBe(i);
      expect(sample.word).toBe(i.toString(2).padStart(8, "0"));
      expect(sample.probability).toBeCloseTo(1 / 256, 12);
    }
    expect(samplePreparedRegister(8, "uniform", () => 0).word).toBe("00000000");
    expect(samplePreparedRegister(8, "uniform", () => 1 - Number.EPSILON).word).toBe("11111111");
    expect(samplePreparedRegister(4, "ghz", () => 0.25).word).toBe("0000");
    expect(samplePreparedRegister(4, "ghz", () => 0.75).word).toBe("1111");
    expect(registerWord(4, 3)).toBe("100");
    expect(registerWord(1, 3)).toBe("001");
  });

  it("rejects unsupported widths, words and random draws", () => {
    for (const n of [0, 9, 1.5, NaN]) expect(() => prepareRegister(n, "uniform")).toThrow(RangeError);
    for (const i of [-1, 8, 0.5]) expect(() => registerWord(i, 3)).toThrow(RangeError);
    for (const draw of [-1, 1, NaN]) expect(() => samplePreparedRegister(3, "uniform", () => draw)).toThrow(RangeError);
  });
});

describe("architecture: topology and a fully restored routing path", () => {
  it("finds the shortest chain path, while a ring/full graph supplies the missing edge", () => {
    expect(shortestPath(4, topologyEdges(4, "chain"), 0, 3)).toEqual([0, 1, 2, 3]);
    expect(shortestPath(4, topologyEdges(4, "ring"), 0, 3)).toEqual([0, 3]);
    expect(shortestPath(4, topologyEdges(4, "full"), 0, 3)).toEqual([0, 3]);
    expect(shortestPath(4, [[0, 1], [2, 3]], 0, 3)).toBeNull();
    expect(topologyEdges(2, "ring")).toEqual([[0, 1]]);
  });

  it("routes a distant CNOT, then returns every logical wire to its original position", () => {
    const route = routeGate([0, 3], [0, 1, 2, 3], 2, "chain", "quantum");
    let position = [0, 1, 2, 3];
    for (const op of route.operations) {
      if (op.kind === "swap") position = swapPlacement(position, ...op.edge);
      else expect(op.edge.map((slot) => position[slot])).toEqual([0, 3]);
    }
    expect(position).toEqual([0, 1, 2, 3]);
    expect(route.swaps).toBe(4);
    expect(route.localGates).toBe(7);
    expect(route.remoteGates).toBe(6);
  });

  it("charges each remote primitive once, and only remote primitives react to link latency", () => {
    const config = { placement: [0, 1, 2, 3], qpus: 2 as const, topology: "chain" as const, link: "quantum" as const, program: [[0, 3] as const] };
    const first = analyzeCircuit({ ...config, remoteGateUnits: 4, remoteFaultProbability: 0.1 });
    const slower = analyzeCircuit({ ...config, remoteGateUnits: 6, remoteFaultProbability: 0.1 });
    expect(first.duration).toBe(7 + 6 * 4);
    expect(slower.duration! - first.duration!).toBe(6 * 2);
    expect(first.noFaultProbability).toBeCloseTo((1 - ARCHITECTURE_DEMO.localFaultProbability) ** 7 * 0.9 ** 6, 12);
  });

  it("does not execute cross-module gates over a classical wire, but permits local ones", () => {
    const config = { placement: [0, 1, 2, 3], qpus: 2 as const, topology: "chain" as const, link: "classical" as const };
    expect(analyzeCircuit(config).duration).toBeNull();
    expect(analyzeCircuit(config).noFaultProbability).toBeNull();
    expect(routeGate([0, 1], config.placement, 2, "chain", "classical").executable).toBe(true);
    expect(analyzeCircuit({ ...config, link: "quantum" }).availableWidth).toBe(8);
    expect(analyzeCircuit(config).availableWidth).toBe(4);
  });

  it("moving logical wires changes routing overhead without changing the program", () => {
    const adjacent = routeGate([0, 3], [0, 3, 1, 2], 1, "chain", "classical");
    const distant = routeGate([0, 3], [0, 1, 2, 3], 1, "chain", "classical");
    expect(adjacent.swaps).toBe(0);
    expect(distant.swaps).toBe(4);
    expect(adjacent.gate).toEqual(distant.gate);
  });

  it("distributes repeats without losing shots or pretending that circuit width grows", () => {
    expect(distributeShots(11, 4)).toEqual([3, 3, 3, 2]);
    expect(distributeShots(0, 4)).toEqual([0, 0, 0, 0]);
    const one = analyzeShots(11, 1);
    const four = analyzeShots(11, 4);
    expect(four.loads.reduce((a, b) => a + b, 0)).toBe(11);
    expect(four.duration).toBe(3 * ARCHITECTURE_DEMO.oneShotUnits);
    expect(four.circuitWidth).toBe(one.circuitWidth);
    expect(four.speedup).toBeCloseTo(11 / 3);
  });
});

describe("three-data-qubit X-only repetition code", () => {
  it.each([[0, [1, 0]], [1, [1, 1]], [2, [0, 1]]] as const)("identifies and corrects one X on D%i", (q, syndrome) => {
    const errors = toggleFault({ x: 0, z: 0 }, "x", q);
    const result = correctBitFlip(errors);
    expect(syndromeOf(errors.x)).toEqual(syndrome);
    expect(result.target).toBe(q);
    expect(result.errors).toEqual({ x: 0, z: 0 });
    for (const input of CORRECTION_DEMO.states) expect(encodedFidelity(input, result.errors)).toBeCloseTo(1, 12);
  });

  it("a phase flip is invisible to both parity checks and survives X correction", () => {
    const errors = { x: 0, z: 2 };
    expect(syndromeOf(errors.x)).toEqual([0, 0]);
    const result = correctBitFlip(errors);
    expect(result.target).toBeNull();
    expect(result.errors).toEqual(errors);
    expect(encodedFidelity("plus", result.errors)).toBeCloseTo(0, 12);
    // A Z has no observable effect on |0>; the UI must not call every Z a failed outcome.
    expect(encodedFidelity("zero", result.errors)).toBeCloseTo(1, 12);
  });

  it("two X faults mimic the third syndrome and produce a logical X after decoding", () => {
    const two = { x: 3, z: 0 };
    expect(syndromeOf(two.x)).toEqual(syndromeOf(4));
    const result = correctBitFlip(two);
    expect(result.target).toBe(2);
    expect(result.errors.x).toBe(7);
    expect(syndromeOf(result.errors.x)).toEqual([0, 0]);
    expect(encodedFidelity("zero", result.errors)).toBeCloseTo(0, 12);
    expect(encodedFidelity("plus", result.errors)).toBeCloseTo(1, 12);
  });

  it("encodes a shared logical state, not three independent copies of |+>", () => {
    const state = encodedState("plus");
    expect(state.filter((a) => a !== 0)).toHaveLength(2);
    expect(state[0]).toBeCloseTo(1 / Math.SQRT2, 12);
    expect(state[7]).toBeCloseTo(1 / Math.SQRT2, 12);
    expect(state.reduce((sum, a) => sum + a * a, 0)).toBeCloseTo(1, 12);
    expect(dataWord(1)).toBe("100");
    expect(dataWord(4)).toBe("001");
  });

  it("keeps phase faults when repairing a simultaneous X fault", () => {
    const result = correctBitFlip({ x: 1, z: 4 });
    expect(result.errors).toEqual({ x: 0, z: 4 });
    expect(encodedFidelity("plus", result.errors)).toBeCloseTo(0, 12);
  });
});
