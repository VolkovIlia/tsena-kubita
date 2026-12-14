import { describe, expect, it } from "vitest";
import {
  applyCnot, applyGlobalPhase, applyHadamard, applyPhase, applyZ, basisState,
  complex, densityElement, marginalProbabilities, measureQubit, measureRegister,
  mixedState, normSquared, outcomeProbabilities, prepareMixedQubit, preparePair,
  prepareQubit, pureState, purity, samplePreparations, type QuantumState,
} from "./qubit";

const close = (actual: readonly number[], expected: readonly number[]) => {
  expect(actual).toHaveLength(expected.length);
  actual.forEach((value, index) => expect(value).toBeCloseTo(expected[index], 12));
};

function sameDensity(actual: QuantumState, expected: QuantumState) {
  expect(actual.qubits).toBe(expected.qubits);
  for (let row = 0; row < 2 ** actual.qubits; row++) {
    for (let column = 0; column < 2 ** actual.qubits; column++) {
      const a = densityElement(actual, row, column);
      const b = densityElement(expected, row, column);
      close([a.re, a.im], [b.re, b.im]);
    }
  }
}

const complexQubit = () => pureState([complex(1, 2), complex(-3, 4)]);

describe("one-qubit amplitudes and Born probabilities", () => {
  it("normalizes a complex vector and squares the full complex magnitude", () => {
    const state = complexQubit();
    close(outcomeProbabilities(state), [1 / 6, 5 / 6]);
    expect(state.ensemble[0].amplitudes.reduce((sum, a) => sum + normSquared(a), 0)).toBeCloseTo(1, 12);
    expect(purity(state)).toBeCloseTo(1, 12);
  });

  it("H squared preserves both complex amplitudes, not only their probabilities", () => {
    const before = complexQubit();
    const after = applyHadamard(applyHadamard(before));
    after.ensemble[0].amplitudes.forEach((a, index) => {
      const b = before.ensemble[0].amplitudes[index];
      close([a.re, a.im], [b.re, b.im]);
    });
    sameDensity(after, before);
  });

  it.each([0, 45, 90, 180, 270, 360])("relative phase %s degrees changes the H interferometer but not Z populations", (degrees) => {
    const state = applyPhase(prepareQubit("plus"), degrees);
    const p0 = (1 + Math.cos(degrees * Math.PI / 180)) / 2;
    close(outcomeProbabilities(state, ["Z"]), [0.5, 0.5]);
    close(outcomeProbabilities(state, ["X"]), [p0, 1 - p0]);
    sameDensity(applyZ(state), applyPhase(state, 180));
  });

  it("a global phase changes displayed arrows without changing any density entry or measurement", () => {
    const before = complexQubit();
    const after = applyGlobalPhase(before, 63);
    expect(after.ensemble[0].amplitudes[0].re).not.toBeCloseTo(before.ensemble[0].amplitudes[0].re, 6);
    sameDensity(after, before);
    close(outcomeProbabilities(after, ["Z"]), outcomeProbabilities(before, ["Z"]));
    close(outcomeProbabilities(after, ["X"]), outcomeProbabilities(before, ["X"]));
  });

  it("the maximally mixed qubit stays mixed under H and phase operations", () => {
    const state = prepareMixedQubit();
    const transformed = applyGlobalPhase(applyPhase(applyHadamard(state), 73), 81);
    sameDensity(transformed, state);
    close(outcomeProbabilities(transformed, ["X"]), [0.5, 0.5]);
    expect(purity(state)).toBeCloseTo(0.5, 12);
    expect(densityElement(state, 0, 1)).toEqual(complex(0));
  });

  it("does not mutate the preparation while applying gates or sampling", () => {
    const state = complexQubit();
    const snapshot = JSON.stringify(state);
    applyHadamard(state);
    applyGlobalPhase(state, 90);
    applyPhase(state, 45);
    samplePreparations(state, ["X"], 10, () => 0.25);
    expect(JSON.stringify(state)).toBe(snapshot);
  });
});

describe("two-qubit preparations and independently selected measurement bases", () => {
  it.each([[0, 0], [1, 1], [2, 3], [3, 2]])("CNOT maps basis %i to %i with A as the most significant bit", (input, output) => {
    sameDensity(applyCnot(basisState(2, input)), basisState(2, output));
  });

  it("00, then H on A, then CNOT prepares Bell coherences", () => {
    const built = applyCnot(applyHadamard(basisState(2), 0));
    sameDensity(built, preparePair("bell"));
    close([densityElement(built, 0, 3).re, densityElement(built, 0, 3).im], [0.5, 0]);
    expect(purity(built)).toBeCloseTo(1, 12);
  });

  it("Bell and the classical correlated mixture agree in Z and differ in X", () => {
    const bell = preparePair("bell");
    const classical = preparePair("classical");
    close(outcomeProbabilities(bell, ["Z", "Z"]), [0.5, 0, 0, 0.5]);
    close(outcomeProbabilities(classical, ["Z", "Z"]), [0.5, 0, 0, 0.5]);
    close(outcomeProbabilities(bell, ["X", "X"]), [0.5, 0, 0, 0.5]);
    close(outcomeProbabilities(classical, ["X", "X"]), [0.25, 0.25, 0.25, 0.25]);
    close(outcomeProbabilities(bell, ["X", "Z"]), [0.25, 0.25, 0.25, 0.25]);
    close(outcomeProbabilities(bell, ["Z", "X"]), [0.25, 0.25, 0.25, 0.25]);
    expect(purity(classical)).toBeCloseTo(0.5, 12);
  });

  it("a local Z changes Bell X correlations without changing its Z populations", () => {
    const minusBell = applyZ(preparePair("bell"), 0);
    close(outcomeProbabilities(minusBell, ["Z", "Z"]), [0.5, 0, 0, 0.5]);
    close(outcomeProbabilities(minusBell, ["X", "X"]), [0, 0.5, 0.5, 0]);
  });

  it("independent random preparations stay independent in every supported basis", () => {
    const state = preparePair("independent");
    for (const a of ["Z", "X"] as const) for (const b of ["Z", "X"] as const) {
      close(outcomeProbabilities(state, [a, b]), [0.25, 0.25, 0.25, 0.25]);
    }
    sameDensity(applyCnot(applyHadamard(state)), state);
    expect(purity(state)).toBeCloseTo(0.25, 12);
  });
});

describe("conditional state, collapse, and fresh preparations", () => {
  it("measurement of the same qubit retains collapse; fresh preparations remain a distribution", () => {
    const preparation = prepareQubit("plus");
    const first = measureQubit(preparation, 0, "Z", () => 0.1);
    expect(first.outcome).toBe(0);
    expect(first.probability).toBeCloseTo(0.5, 12);
    close(outcomeProbabilities(first.state), [1, 0]);
    const second = measureQubit(first.state, 0, "Z", () => 0.99999);
    expect(second.outcome).toBe(0);
    expect(second.probability).toBeCloseTo(1, 12);
    close(outcomeProbabilities(second.state, ["X"]), [0.5, 0.5]);
    let index = 0;
    close(samplePreparations(preparation, ["Z"], 100, () => index++ % 2 ? 0.75 : 0.25), [50, 50]);
    close(outcomeProbabilities(preparation), [0.5, 0.5]);
  });

  it("post-selection of a mixed qubit is a pure eigenstate of the chosen basis", () => {
    const result = measureQubit(prepareMixedQubit(), 0, "X", () => 0.8);
    expect(result.outcome).toBe(1);
    expect(result.probability).toBeCloseTo(0.5, 12);
    expect(purity(result.state)).toBeCloseTo(1, 12);
    close(outcomeProbabilities(result.state, ["X"]), [0, 1]);
    close(outcomeProbabilities(result.state, ["Z"]), [0.5, 0.5]);
  });

  it("measuring A of Bell in X gives the correct conditional state of B", () => {
    const result = measureQubit(preparePair("bell"), 0, "X", () => 0.8);
    expect(result.outcome).toBe(1);
    close(outcomeProbabilities(result.state, ["X", "X"]), [0, 0, 0, 1]);
    close(marginalProbabilities(result.state, 1, "Z"), [0.5, 0.5]);
  });

  it("ignoring A's outcome leaves the B marginal unchanged", () => {
    const bell = preparePair("bell");
    for (const basis of ["X", "Z"] as const) {
      const outcomes = [measureQubit(bell, 0, basis, () => 0), measureQubit(bell, 0, basis, () => 0.99)];
      for (const otherBasis of ["X", "Z"] as const) {
        const average = [0, 1].map((bit) => outcomes.reduce((sum, result) => sum + result.probability * marginalProbabilities(result.state, 1, otherBasis)[bit], 0));
        close(average, marginalProbabilities(bell, 1, otherBasis));
      }
    }
  });

  it("joint measurement reports its Born probability and returns a repeatable product eigenstate", () => {
    const result = measureRegister(preparePair("bell"), ["X", "X"], () => 0.9);
    expect(result.outcome).toBe(3);
    expect(result.probability).toBeCloseTo(0.5, 12);
    close(outcomeProbabilities(result.state, ["X", "X"]), [0, 0, 0, 1]);
    expect(measureRegister(result.state, ["X", "X"], () => 0).outcome).toBe(3);
    close(outcomeProbabilities(result.state, ["Z", "Z"]), [0.25, 0.25, 0.25, 0.25]);
  });
});

describe("invalid experiments fail explicitly instead of inventing a state", () => {
  it("rejects zero/nonfinite vectors, mismatched ensembles and unsupported dimensions", () => {
    expect(() => pureState([complex(0), complex(0)])).toThrow();
    expect(() => pureState([complex(NaN), complex(1)])).toThrow();
    expect(() => pureState(Array.from({ length: 8 }, () => complex(1)))).toThrow();
    expect(() => mixedState([{ weight: -1, amplitudes: [complex(1), complex(0)] }])).toThrow();
    expect(() => mixedState([{ weight: 1, amplitudes: basisState(1).ensemble[0].amplitudes }, { weight: 1, amplitudes: basisState(2).ensemble[0].amplitudes }])).toThrow();
  });

  it("rejects invalid qubits, bases, random draws and shot counts", () => {
    expect(() => applyCnot(preparePair("zero"), 0, 0)).toThrow();
    expect(() => applyHadamard(prepareQubit(), 1)).toThrow();
    expect(() => outcomeProbabilities(preparePair("bell"), ["Z"])).toThrow();
    expect(() => measureQubit(prepareQubit(), 0, "Z", () => 1)).toThrow();
    expect(() => samplePreparations(prepareQubit(), ["Z"], -1)).toThrow();
    expect(() => samplePreparations(prepareQubit(), ["Z"], 1.5)).toThrow();
  });
});
