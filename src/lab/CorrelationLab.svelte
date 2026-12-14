<script lang="ts">
  import { fill } from "../i18n/format";
  import { qubitRu as t } from "../i18n/ru/qubit";
  import {
    applyCnot, applyHadamard, applyZ, BIT_VALUES, complexMagnitude, densityElement,
    marginalProbabilities, measureQubit, measureRegister, MEASUREMENT_BASES,
    outcomeProbabilities, PAIR_LABELS, PAIR_PREPARATIONS, preparePair, purity,
    QUBIT_LAB, QUBIT_NOTATION as notation, samplePreparations,
    type MeasurementBasis, type PairPreparation, type QuantumState,
  } from "../model/qubit";

  let { onDiscover }: { onDiscover?: (id: string) => void } = $props();
  let preparation = $state<QuantumState>(preparePair(QUBIT_LAB.initialPairPreparation));
  let selectedPreparation = $state<PairPreparation | null>(QUBIT_LAB.initialPairPreparation);
  let specimen = $state<QuantumState | null>(null);
  let basisA = $state<MeasurementBasis>(QUBIT_LAB.initialBasis);
  let basisB = $state<MeasurementBasis>(QUBIT_LAB.initialBasis);
  let counts = $state<number[]>(PAIR_LABELS.map(() => 0));
  let history = $state<{ scope: string; basis: string; outcome: string }[]>([]);
  let trail = $state<string[]>([]);
  let narration = $state<keyof typeof t.pair.narration>("initial");
  let lastDetector = $state("");
  let lastOutcome = $state("");
  let notice = $state("");
  const discoveries = new Set<string>();
  const seenPreparations = new Set<string>();
  const current = $derived(specimen ?? preparation);
  const bases = $derived<readonly MeasurementBasis[]>([basisA, basisB]);
  const probabilities = $derived(outcomeProbabilities(current, bases));
  const populationsZ = $derived(outcomeProbabilities(current));
  const sampleSize = $derived(counts.reduce((sum, value) => sum + value, 0));
  const agreement = $derived(probabilities[0] + probabilities[3]);
  const marginalA = $derived(marginalProbabilities(current, BIT_VALUES[0], basisA));
  const marginalB = $derived(marginalProbabilities(current, BIT_VALUES[1], basisB));
  const narrator = $derived(fill(t.pair.narration[narration], { detector: lastDetector, outcome: lastOutcome }));
  const sourceName = $derived(selectedPreparation ? t.pair.preparations[selectedPreparation] : t.pair.custom);
  const positions = [{ x: 65, y: 58 }, { x: 235, y: 58 }, { x: 65, y: 178 }, { x: 235, y: 178 }];
  const edges = $derived(PAIR_LABELS.flatMap((_, from) => PAIR_LABELS.flatMap((__, to) => {
    if (to <= from) return [];
    const coherence = densityElement(current, from, to);
    const magnitude = complexMagnitude(coherence);
    return magnitude > QUBIT_LAB.numericTolerance ? [{ from, to, magnitude, negative: coherence.re < -QUBIT_LAB.numericTolerance }] : [];
  })));
  const numberFormat = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: QUBIT_LAB.displayDecimals });
  const percentFormat = new Intl.NumberFormat("ru-RU", { style: "percent", maximumFractionDigits: QUBIT_LAB.displayDecimals });
  const percent = (value: number) => percentFormat.format(value);
  const detectorName = (index: number) => index === BIT_VALUES[0] ? "A" : "B";

  function eigenLabels(label: string) {
    return [...label].map((bit, index) => bases[index] === "X" ? notation.xLabels[Number(bit)] : bit).join(" · ");
  }

  function discover(id: string) {
    if (discoveries.has(id)) return;
    discoveries.add(id);
    onDiscover?.(id);
  }

  function noteComparison() {
    if (!selectedPreparation || specimen) return;
    seenPreparations.add(`${selectedPreparation}-${basisA}${basisB}`);
    if (seenPreparations.has("classical-XX") && seenPreparations.has("bell-XX")) discover("correlation-quantum-vs-classical");
  }

  function clearCounts() { counts = PAIR_LABELS.map(() => 0); }

  function preparationChanged() {
    specimen = null;
    history = [];
    clearCounts();
    notice = t.common.seriesCleared;
  }

  function selectPreparation(kind: PairPreparation) {
    preparation = preparePair(kind);
    selectedPreparation = kind;
    trail = [];
    preparationChanged();
    narration = kind;
    noteComparison();
  }

  function applyGate(gate: "ha" | "hb" | "za" | "cnot") {
    const labels = { ha: t.pair.hadamardA, hb: t.pair.hadamardB, za: t.pair.phaseA, cnot: t.pair.cnot };
    if (gate === "ha") preparation = applyHadamard(preparation, BIT_VALUES[0]);
    if (gate === "hb") preparation = applyHadamard(preparation, BIT_VALUES[1]);
    if (gate === "za") preparation = applyZ(preparation, BIT_VALUES[0]);
    if (gate === "cnot") preparation = applyCnot(preparation);
    selectedPreparation = null;
    trail = [...trail, labels[gate]].slice(-QUBIT_LAB.historyLimit);
    preparationChanged();
    narration = "gate";
    if (gate === "cnot") {
      const joint = outcomeProbabilities(preparation);
      const marginal = marginalProbabilities(preparation, BIT_VALUES[0], "Z");
      const same = joint[0] + joint[3];
      if (purity(preparation) > 1 - QUBIT_LAB.numericTolerance
        && Math.abs(marginal[0] - BIT_VALUES.length ** -1) < QUBIT_LAB.numericTolerance
        && (same < QUBIT_LAB.numericTolerance || same > 1 - QUBIT_LAB.numericTolerance)) discover("correlation-built-bell");
    }
  }

  function setBasis(detector: number, basis: MeasurementBasis) {
    if (detector === BIT_VALUES[0]) {
      if (basisA === basis) return;
      basisA = basis;
    } else {
      if (basisB === basis) return;
      basisB = basis;
    }
    clearCounts();
    notice = t.common.seriesCleared;
    narration = "bases";
    noteComparison();
  }

  function measurePair() {
    const result = measureRegister(current, bases);
    specimen = result.state;
    lastOutcome = PAIR_LABELS[result.outcome];
    history = [...history, { scope: "AB", basis: `${basisA}${basisB}`, outcome: lastOutcome }].slice(-QUBIT_LAB.historyLimit);
    clearCounts();
    notice = "";
    narration = "measured";
    discover("correlation-collapse");
  }

  function measureIndividual(detector: number) {
    const basis = detector === BIT_VALUES[0] ? basisA : basisB;
    const result = measureQubit(current, detector, basis);
    specimen = result.state;
    lastDetector = detectorName(detector);
    lastOutcome = String(result.outcome);
    history = [...history, { scope: lastDetector, basis, outcome: lastOutcome }].slice(-QUBIT_LAB.historyLimit);
    clearCounts();
    notice = "";
    narration = "partial";
    discover("correlation-conditional-state");
  }

  function sample() {
    specimen = null;
    history = [];
    const batch = samplePreparations(preparation, bases);
    counts = counts.map((value, i) => value + batch[i]);
    notice = "";
    narration = "sampled";
    noteComparison();
  }

  function fresh() {
    specimen = null;
    history = [];
    clearCounts();
    notice = "";
    narration = "fresh";
  }

  function compareInX() {
    basisA = "X";
    basisB = "X";
    specimen = null;
    history = [];
    clearCounts();
    notice = t.common.seriesCleared;
    narration = "bases";
    noteComparison();
  }

  function reset() {
    basisA = QUBIT_LAB.initialBasis;
    basisB = QUBIT_LAB.initialBasis;
    selectPreparation(QUBIT_LAB.initialPairPreparation);
    narration = "initial";
    notice = "";
  }
</script>

<div class="lab-grid correlation-lab">
  <div class="bench">
    <div class="bench-heading"><p class="eyebrow">{specimen ? t.common.collapsed : t.common.current}</p><h2>{t.pair.title}</h2></div>
    <div class="state-comparison">
      <div class="state-illustration">
        <svg viewBox="0 0 300 236" role="img" aria-label={t.pair.stateGraph}>
          {#each edges as edge (`${edge.from}-${edge.to}`)}
            <line class="coherence" class:negative={edge.negative} x1={positions[edge.from].x} y1={positions[edge.from].y} x2={positions[edge.to].x} y2={positions[edge.to].y}
              stroke-width={2 + edge.magnitude * 6} opacity={Math.min(1, edge.magnitude * BIT_VALUES.length)} />
            {#if edge.negative}
              <text class="phase-sign" x={(positions[edge.from].x + positions[edge.to].x) / BIT_VALUES.length} y={(positions[edge.from].y + positions[edge.to].y) / BIT_VALUES.length - 7} text-anchor="middle">−</text>
            {/if}
          {/each}
          {#each PAIR_LABELS as label, index}
            <circle class="basis-ring" cx={positions[index].x} cy={positions[index].y} r="32" />
            <circle class="population" cx={positions[index].x} cy={positions[index].y} r={Math.sqrt(populationsZ[index]) * 29} />
            <text class="basis-ket" x={positions[index].x} y={positions[index].y + 5} text-anchor="middle">|{label}⟩</text>
            <text class="population-label" x={positions[index].x} y={positions[index].y + 48} text-anchor="middle">{percent(populationsZ[index])}</text>
          {/each}
        </svg>
      </div>
      <div class="joint-results">
        <div class="joint-heading"><h3>{t.pair.joint}</h3><span>{t.common.theory}</span></div>
        <div class="joint-grid" aria-label={t.common.chartLabel}>
          {#each PAIR_LABELS as label, index}
            <div class="joint-outcome">
              <div class="joint-label"><strong>{label}</strong><span>{eigenLabels(label)}</span><b>{percent(probabilities[index])}</b></div>
              <div class="probability-track" role="meter" aria-label={fill(t.common.probability, { outcome: label, value: percent(probabilities[index]) })} aria-valuenow={probabilities[index]} aria-valuemin={BIT_VALUES[0]} aria-valuemax={BIT_VALUES[1]}><span style:width={`${probabilities[index] * 100}%`}></span></div>
              <span class="observed">{fill(t.common.observed, { count: numberFormat.format(counts[index]) })}</span>
            </div>
          {/each}
        </div>
      </div>
    </div>
    <p class="diagram-note">{t.pair.graphLegend}</p>
    <div class="detectors">
      {#each BIT_VALUES as detector}
        <fieldset>
          <legend>{detector === BIT_VALUES[0] ? t.pair.detectorA : t.pair.detectorB}</legend>
          <div class="control-row basis-buttons">
            {#each MEASUREMENT_BASES as basis}
              <button type="button" class="button secondary" aria-pressed={(detector === BIT_VALUES[0] ? basisA : basisB) === basis} onclick={() => setBasis(detector, basis)}>{fill(t.common.basis, { basis })}</button>
            {/each}
          </div>
          <button type="button" class="button secondary detector-button" onclick={() => measureIndividual(detector)}>{fill(t.pair.detectorButton, { detector: detectorName(detector) })}</button>
        </fieldset>
      {/each}
    </div>

    <div class="readout joint-readout">
      <span>{fill(t.pair.agree, { value: percent(agreement) })}</span>
      <span>{fill(t.pair.marginal, { detector: "A", value: percent(marginalA[BIT_VALUES[0]]), zero: String(BIT_VALUES[0]) })}</span>
      <span>{fill(t.pair.marginal, { detector: "B", value: percent(marginalB[BIT_VALUES[0]]), zero: String(BIT_VALUES[0]) })}</span>
    </div>
    {#if basisA === "X" || basisB === "X"}<p class="diagram-note">{fill(t.common.xReadout, { zero: String(BIT_VALUES[0]), one: String(BIT_VALUES[1]) })}</p>{/if}
    <p class="series-status" aria-live="polite" aria-atomic="true">{sampleSize ? fill(t.common.sampleSize, { count: numberFormat.format(sampleSize) }) : t.common.emptySample}{notice ? ` · ${notice}` : ""}</p>
  </div>

  <aside class="lab-side">
    <section class="controls" aria-label={t.pair.source}>
      <p class="control-label">{t.pair.source}</p>
      <div class="preparations">
        {#each PAIR_PREPARATIONS as kind}<button type="button" class="button secondary" aria-pressed={selectedPreparation === kind} onclick={() => selectPreparation(kind)}>{t.pair.preparations[kind]}</button>{/each}
      </div>
      <p class="source-name">{sourceName}</p>
    </section>
    <section class="controls" aria-label={t.pair.both}>
      <button type="button" class="button primary" onclick={sample}>{fill(t.common.sampleButton, { count: String(QUBIT_LAB.batchSize) })}</button>
      <div class="control-row"><button type="button" class="button secondary" onclick={measurePair}>{t.pair.registerButton}</button><button type="button" class="button secondary" onclick={fresh}>{t.common.fresh}</button></div>
      <div class="control-row"><button type="button" class="button secondary" onclick={() => { clearCounts(); notice = ""; narration = "cleared"; }}>{t.common.clear}</button><button type="button" class="button secondary" onclick={reset}>{t.common.reset}</button></div>
    </section>
    <section class="controls" aria-label={t.pair.operation}>
      <p class="control-label">{t.pair.operation}</p>
      <button type="button" class="button secondary" onclick={() => selectPreparation("zero")}>{fill(t.pair.prepareZero, { state: notation.pairZero })}</button>
      <div class="control-row gate-buttons"><button type="button" class="button secondary" onclick={() => applyGate("ha")}>{t.pair.hadamardA}</button><button type="button" class="button secondary" onclick={() => applyGate("hb")}>{t.pair.hadamardB}</button></div>
      <div class="control-row gate-buttons"><button type="button" class="button secondary" onclick={() => applyGate("cnot")}>{t.pair.cnot}</button><button type="button" class="button secondary" onclick={() => applyGate("za")}>{t.pair.phaseA}</button></div>
      {#if trail.length}<p class="operation-trail">{trail.join(" → ")}</p>{/if}
    </section>
    <div class="insight" aria-live="polite"><p class="eyebrow">{t.common.narrator}</p><p>{narrator}</p></div>
    <div class="optional-experiment"><p class="eyebrow">{t.common.try}</p><p>{t.pair.experiment}</p><button class="button secondary" type="button" onclick={compareInX}>{t.pair.experimentAction}</button><p class="control-note">{t.pair.buildExperiment}</p></div>
    <details class="science">
      <summary>{t.common.mathematics}</summary>
      <p>{t.pair.scienceEnsemble}</p><code>{notation.classical}</code><code>{notation.bell}</code>
      <p>{t.pair.scienceBases}</p><p>{t.pair.scienceTest}</p>
      <p>{fill(t.pair.scienceCnot, { one: String(BIT_VALUES[1]) })}</p>
      <p>{t.pair.scienceNoSignal}</p><p>{t.pair.measurementNote}</p>
    </details>
  </aside>
</div>
{#if history.length}
  <div class="history" aria-label={t.common.lastReadings}><span>{t.common.lastReadings}</span><div class="history-strip">
    {#each history as result}<span class="history-result"><small>{result.scope} · {result.basis}</small><strong>{result.outcome}</strong></span>{/each}
  </div></div>
{/if}

<style>
  .bench-heading { margin-bottom: .8rem; }
  h2 { max-width: 24ch; margin: .35rem 0 0; }
  h3 { margin: 0; font-size: 1.1rem; }
  .state-illustration { display: grid; justify-items: center; gap: .6rem; }
  .joint-results { min-width: 0; }
  .state-illustration svg { width: min(100%, 380px); overflow: visible; }
  .basis-ring { fill: var(--paper); stroke: var(--line); stroke-width: 1.5; }
  .population { fill: var(--teal); opacity: .24; }
  .coherence { stroke: var(--blue); stroke-linecap: round; }
  .coherence.negative { stroke: var(--purple); stroke-dasharray: 6 5; }
  svg text { fill: var(--ink); font-family: inherit; }
  .basis-ket { font-size: 17px; font-weight: 600; }
  .population-label { fill: var(--muted); font-size: 14px; font-variant-numeric: tabular-nums; }
  .phase-sign { font-size: 18px; font-weight: 600; }
  .diagram-note, .control-note, .source-name, .operation-trail, .observed, .series-status { color: var(--muted); font-size: .83rem; }
  .diagram-note { margin: .3rem 0 .8rem; max-width: 60ch; }
  .detectors { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem; margin: 1.1rem 0 1.5rem; }
  fieldset { min-width: 0; padding: 0; margin: 0; border: 0; }
  legend { margin-bottom: .55rem; font-weight: 600; }
  .basis-buttons { display: flex; flex-wrap: wrap; gap: .35rem; }
  .basis-buttons .button { flex: 1; }
  .detector-button { margin-top: .5rem; width: 100%; }
  .joint-heading { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: .5rem; }
  .joint-heading > span { color: var(--muted); font-size: .78rem; }
  .joint-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem 1.5rem; margin-top: .9rem; }
  .joint-outcome { display: grid; gap: .45rem; min-width: 0; }
  .joint-label { display: flex; flex-wrap: wrap; align-items: baseline; gap: .4rem; font-variant-numeric: tabular-nums; }
  .joint-label strong { font-size: 1.25rem; letter-spacing: .08em; }
  .joint-label span { color: var(--muted); font-size: .75rem; }
  .joint-label b { margin-inline-start: auto; font-size: .9rem; }
  .probability-track { height: .4rem; background: var(--line); border-radius: .2rem; overflow: hidden; }
  .probability-track > span { display: block; height: 100%; background: var(--teal); transition: width 180ms ease-out; }
  .observed { font-variant-numeric: tabular-nums; }
  .joint-readout { display: grid; gap: .35rem; margin-top: 1.15rem; }
  .joint-readout span + span { font-size: .8rem; color: var(--muted); }
  .series-status { min-height: 1.3em; margin: .8rem 0 0; }
  .history { display: grid; gap: .5rem; font-size: .85rem; margin-top: .8rem; }
  .history-strip { display: flex; flex-wrap: wrap; gap: .4rem; }
  .history-result { display: grid; justify-items: center; gap: .2rem; border: 1px solid var(--line); border-radius: .35rem; padding: .35rem .7rem; font-variant-numeric: tabular-nums; }
  .history-result small { color: var(--muted); }
  .preparations { display: grid; gap: .4rem; }
  .source-name, .operation-trail { margin: .65rem 0 0; overflow-wrap: anywhere; }
  .optional-experiment { display: grid; gap: .5rem; }
  .optional-experiment p { margin: 0; }
  .science code { display: block; overflow-wrap: anywhere; font-size: .85rem; padding: .4rem 0; }
  @media (max-width: 560px) {
    .basis-ket { font-size: 20px; }
    .population-label { font-size: 18px; }
    .phase-sign { font-size: 22px; }
    .diagram-note, .control-note, .source-name, .operation-trail, .observed, .series-status { font-size: .9375rem; }
    .correlation-lab .button { width: 100%; min-height: 48px; padding: .7rem .75rem; font-size: 1rem; white-space: normal; }
    .control-label { font-size: 1rem; }
    .detectors { grid-template-columns: minmax(0, 1fr); gap: 1.25rem; }
    .basis-buttons { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .5rem; }
    .controls .control-row { display: grid; grid-template-columns: minmax(0, 1fr); align-items: stretch; }
    .controls .gate-buttons { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .joint-grid { gap: 1rem; }
    .joint-heading > span { font-size: .875rem; }
    .joint-label { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: .2rem .5rem; }
    .joint-label span { font-size: .875rem; text-align: end; }
    .joint-label b { grid-column: 1 / -1; margin: 0; font-size: 1rem; }
    .joint-readout span + span, .history, .history-result small { font-size: .875rem; }
    .science summary { min-height: 48px; padding-block: .65rem; font-size: .9375rem; }
  }
  @media (min-width: 740px) and (max-width: 1180px) {
    .bench-heading { margin-bottom: .75rem; }
    .bench-heading h2 { max-width: none; font-size: 1rem; }
    .state-comparison { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .75rem; align-items: center; }
    .state-illustration svg { width: min(100%, 220px); }
    .basis-ket { font-size: 26px; }
    .population-label, .phase-sign { font-size: 24px; }
    .joint-heading { gap: .25rem; }
    .joint-heading h3 { font-size: .9375rem; }
    .joint-heading > span { font-size: .875rem; }
    .joint-grid { gap: .75rem .625rem; margin-top: .5rem; }
    .joint-label { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: .1rem .25rem; }
    .joint-label strong { font-size: 1.125rem; }
    .joint-label span { font-size: .875rem; text-align: end; }
    .joint-label b { grid-column: 1 / -1; margin: 0; font-size: .9375rem; }
    .joint-outcome { gap: .3rem; }
    .observed { font-size: .875rem; line-height: 1.25; overflow-wrap: anywhere; }
    .diagram-note { margin: .65rem 0 .75rem; font-size: .875rem; line-height: 1.35; }
    .detectors { margin: .75rem 0; gap: .75rem; }
    legend { margin-bottom: .35rem; }
    .correlation-lab .button { min-height: 44px; padding: .6rem .65rem; font-size: .9375rem; }
    .basis-buttons { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .35rem; }
    .basis-buttons .button { padding-inline: .3rem; font-size: .875rem; }
    .joint-readout { margin-top: .75rem; gap: .15rem; font-size: .875rem; }
    .joint-readout span + span { font-size: .875rem; }
    .series-status { margin-top: .5rem; font-size: .875rem; line-height: 1.35; }
    .controls { gap: .65rem; }
    .source-name, .operation-trail { margin-top: .25rem; }
  }
  @media (prefers-reduced-motion: reduce) { .probability-track > span { transition: none; } }
</style>
