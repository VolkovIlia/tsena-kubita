import { describe, expect, it } from "vitest";
import {
  ATOMS, ATOM_SOURCES, PHYSICAL_CONSTANTS, REFERENCE_TRAP_CURVATURE, ZERO_ATOM,
  atomById, atomicMassKg, recoilVelocity, thermalVelocitySigma, magneticRamsey,
  ramseyProbability, harmonicMotion, trapAngularFrequency, driveAtom,
  atomProbabilityZero, atomReadoutDistribution, measureAtom, atomRandom, countRamseyShots,
} from "./atoms";

describe("atomic reference data and units", () => {
  it("keeps supported hardware values traceable to verified sources", () => {
    for (const atom of ATOMS) {
      for (const param of [atom.massU, atom.nuclearSpin, atom.d2WavelengthNm, atom.memory.coefficient]) {
        if (!param) continue;
        expect(param.verified).toBe(true);
        const source = ATOM_SOURCES[param.source as keyof typeof ATOM_SOURCES];
        expect(source.verified).toBe(true);
        expect(source.url).toMatch(/^https:\/\//);
      }
    }
  });
  it.each(["na23", "rb87", "cs133"] as const)("reproduces Steck's D2 recoil for %s in mm/s", (id) => {
    const atom = atomById(id);
    expect(recoilVelocity(atom)! * 1000).toBeCloseTo(atom.recoilReferenceMmPerS!.value, 3);
  });
  it("does not turn a missing Yb D2 transition into a zero recoil", () => {
    expect(recoilVelocity(atomById("yb171"))).toBeNull();
  });
  it("uses kelvin and one-dimensional thermal velocity, not total 3D rms speed", () => {
    const atom = atomById("rb87");
    const temperature = 10e-6;
    expect(thermalVelocitySigma(atom, 0)).toBe(0);
    const variance = thermalVelocitySigma(atom, temperature) ** 2;
    expect(atomicMassKg(atom) * variance / (PHYSICAL_CONSTANTS.kB * temperature)).toBeCloseTo(1, 13);
  });
});

describe("magnetic Ramsey, only the stated quasi-static channel", () => {
  it.each(ATOMS)("has no dephasing at zero time or zero noise for $id", (atom) => {
    expect(magneticRamsey(atom, { biasGauss: 0.4, sigmaGauss: 0.02, seconds: 0 }).contrast).toBe(1);
    expect(magneticRamsey(atom, { biasGauss: 0.4, sigmaGauss: 0, seconds: 1 }).contrast).toBe(1);
  });
  it("retains quadratic field noise at zero mean field", () => {
    const result = magneticRamsey(atomById("na23"), { biasGauss: 0, sigmaGauss: 0.02, seconds: 0.3 });
    expect(result.sensitivityHzPerGauss).toBe(0);
    expect(result.contrast).toBeLessThan(0.7);
    expect(result.contrast).toBeGreaterThan(0);
    expect(Math.abs(result.im)).toBeGreaterThan(0);
  });
  it("agrees with an independent numerical Gaussian integral including the quadratic term", () => {
    const atom = atomById("rb87");
    const bias = 0.03;
    const sigma = 0.02;
    const time = 0.8;
    const intervals = 8000;
    const step = 16 / intervals;
    let re = 0;
    let im = 0;
    for (let i = 0; i <= intervals; i++) {
      const z = -8 + i * step;
      const field = bias + sigma * z;
      const phase = 2 * Math.PI * time * atom.memory.coefficient.value * (field * field - bias * bias);
      const weight = (i === 0 || i === intervals ? 1 : i % 2 === 0 ? 2 : 4) * Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI);
      re += weight * Math.cos(phase);
      im += weight * Math.sin(phase);
    }
    const exact = magneticRamsey(atom, { biasGauss: bias, sigmaGauss: sigma, seconds: time });
    expect(exact.re).toBeCloseTo(re * step / 3, 10);
    expect(exact.im).toBeCloseTo(im * step / 3, 10);
  });
  it("changes the leading contrast when only the bias field changes", () => {
    const results = (biasGauss: number) => ATOMS.map((atom) => ({
      id: atom.id,
      result: magneticRamsey(atom, { biasGauss, sigmaGauss: 0.001, seconds: 0.25 }),
    })).sort((a, b) => b.result.contrast - a.result.contrast);
    expect(results(0.1)[0].id).toBe("cs133");
    expect(results(1)[0].id).toBe("yb171");
    expect(results(0.1).find((a) => a.id === "yb171")!.result.contrast)
      .toBe(results(1).find((a) => a.id === "yb171")!.result.contrast);
  });
  it("keeps contrast distinct from a single analyzer probability", () => {
    const result = magneticRamsey(atomById("cs133"), { biasGauss: 0.1, sigmaGauss: 0, seconds: 0.25 });
    expect(result.contrast).toBe(1);
    expect(ramseyProbability(result, Math.PI)).toBe(0);
    expect(ramseyProbability(result, Math.PI / 2)).toBeCloseTo(0.5, 14);
  });
  it("rejects invalid units/inputs rather than manufacturing a physical prediction", () => {
    expect(() => magneticRamsey(atomById("rb87"), { biasGauss: 1, sigmaGauss: -1, seconds: 1 })).toThrow(RangeError);
    expect(() => magneticRamsey(atomById("rb87"), { biasGauss: NaN, sigmaGauss: 1, seconds: 1 })).toThrow(RangeError);
  });
});

describe("motion in a common harmonic curvature", () => {
  it("recovers the chosen Rb reference frequency and the mass scaling", () => {
    const rb = atomById("rb87");
    const na = atomById("na23");
    expect(trapAngularFrequency(rb, REFERENCE_TRAP_CURVATURE) / (2 * Math.PI)).toBeCloseTo(100000, 8);
    expect(trapAngularFrequency(na, REFERENCE_TRAP_CURVATURE) / trapAngularFrequency(rb, REFERENCE_TRAP_CURVATURE))
      .toBeCloseTo(Math.sqrt(rb.massU.value / na.massU.value), 12);
  });
  it.each(ATOMS)("conserves harmonic energy and starts at rest for $id", (atom) => {
    const amplitude = 2e-8;
    expect(harmonicMotion(atom, REFERENCE_TRAP_CURVATURE, 0, amplitude).xM).toBe(amplitude);
    expect(harmonicMotion(atom, REFERENCE_TRAP_CURVATURE, 0, amplitude).vMPerS).toBe(-0);
    for (const time of [1e-6, 2.7e-6, 14e-6]) {
      const sample = harmonicMotion(atom, REFERENCE_TRAP_CURVATURE, time, amplitude);
      const energy = 0.5 * atomicMassKg(atom) * sample.vMPerS ** 2 + 0.5 * REFERENCE_TRAP_CURVATURE * sample.xM ** 2;
      expect(energy / sample.energyJ).toBeCloseTo(1, 13);
    }
  });
});

describe("Rb two-level pulse and distinct readout channels", () => {
  const pulse = { rabiHz: 25000, detuningHz: 0, phaseRad: 0, seconds: 20e-6 };
  it("a resonant pi pulse flips the populations and two pi pulses restore them", () => {
    const one = driveAtom(ZERO_ATOM, pulse);
    expect(atomProbabilityZero(one)).toBeCloseTo(0, 14);
    expect(atomProbabilityZero(driveAtom(one, pulse))).toBeCloseTo(1, 14);
  });
  it("phase steers the rotation axis and is visible in X readout", () => {
    const state = driveAtom(ZERO_ATOM, { ...pulse, seconds: 10e-6, phaseRad: Math.PI / 2 });
    expect(atomProbabilityZero(state)).toBeCloseTo(0.5, 14);
    expect(atomProbabilityZero(state, "x")).toBeCloseTo(1, 14);
    expect(state.x ** 2 + state.y ** 2 + state.z ** 2).toBeCloseTo(1, 14);
  });
  it("a detuned pulse cannot achieve perfect inversion at its first population maximum", () => {
    const state = driveAtom(ZERO_ATOM, { ...pulse, detuningHz: 25000, seconds: 1 / (2 * Math.hypot(25000, 25000)) });
    expect(1 - atomProbabilityZero(state)).toBeCloseTo(0.5, 14);
  });
  it("loss is an independent third outcome, never an unregistered zero", () => {
    const distribution = atomReadoutDistribution(ZERO_ATOM, "z", 0.25, 0.2);
    expect(distribution.zero).toBeCloseTo(0.6, 14);
    expect(distribution.one).toBeCloseTo(0.15, 14);
    expect(distribution.lost).toBe(0.25);
    expect(distribution.zero + distribution.one + distribution.lost).toBeCloseTo(1, 14);
    const shot = measureAtom(ZERO_ATOM, "z", 1, 0, atomRandom(7));
    expect(shot.recorded).toBe("lost");
    expect(shot.state).toBeNull();
    expect(shot.physical).toBeNull();
  });
  it("a classical record flip does not change the actual projected state", () => {
    const shot = measureAtom(ZERO_ATOM, "z", 0, 1, atomRandom(7));
    expect(shot.recorded).toBe(1);
    expect(shot.physical).toBe(0);
    expect(shot.state).toEqual(ZERO_ATOM);
  });
  it("an ideal repeat measurement of the same atom preserves the first outcome", () => {
    const plus = { x: 1, y: 0, z: 0 };
    const random = atomRandom(91);
    const first = measureAtom(plus, "z", 0, 0, random);
    const repeat = measureAtom(first.state!, "z", 0, 0, random);
    expect(repeat.physical).toBe(first.physical);
  });
  it("generates reproducible independent preparations instead of enforcing exact expected counts", () => {
    const a = countRamseyShots(0.37, 1000, atomRandom(123));
    const b = countRamseyShots(0.37, 1000, atomRandom(123));
    expect(a).toEqual(b);
    expect(a.zero + a.one).toBe(1000);
    expect(a.zero).toBeGreaterThan(320);
    expect(a.zero).toBeLessThan(420);
  });
});
