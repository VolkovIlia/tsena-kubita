export const INTRO_PHASE_STEP = 45;
/** P(0) after H for (|0> + exp(i phi)|1>)/sqrt(2). Degrees are an interface unit. */
export function phaseOutputProbability(degrees: number): number {
  return (1 + Math.cos(degrees * Math.PI / 180)) / 2;
}
