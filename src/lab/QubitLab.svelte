<script lang="ts">
  import { fill } from "../i18n/format";
  import { qubitRu as t } from "../i18n/ru/qubit";
  import {
    applyGlobalPhase, applyHadamard, applyPhase, BIT_VALUES, complexMagnitude,
    measureQubit, outcomeProbabilities, prepareMixedQubit, prepareQubit, purity,
    QUBIT_LAB, QUBIT_NOTATION as notation, QUBIT_PREPARATIONS, samplePreparations,
    type Complex, type MeasurementBasis, type QuantumState, type QubitPreparation,
  } from "../model/qubit";

  let { onDiscover }: { onDiscover?: (id: string) => void } = $props();
  let basePure = $state<QuantumState>(prepareQubit());
  let baseMixed = $state<QuantumState>(prepareMixedQubit());
  let selectedPreparation = $state<QubitPreparation | null>(QUBIT_LAB.initialPreparation);
  let relativePhase = $state<number>(QUBIT_LAB.phase.initial);
  let globalPhase = $state<number>(QUBIT_LAB.phase.initial);
  let basis = $state<MeasurementBasis>(QUBIT_LAB.initialBasis);
  let specimen = $state<{ pure: QuantumState; mixed: QuantumState } | null>(null);
  let countsPure = $state<number[]>(BIT_VALUES.map(() => 0));
  let countsMixed = $state<number[]>(BIT_VALUES.map(() => 0));
  let history = $state<{ pure: number; mixed: number; basis: MeasurementBasis }[]>([]);
  let narration = $state<keyof typeof t.single.narration>("initial");
  let notice = $state("");
  const discoveries = new Set<string>();

  const preparedPure = $derived(applyGlobalPhase(applyPhase(basePure, relativePhase), globalPhase));
  const preparedMixed = $derived(applyGlobalPhase(applyPhase(baseMixed, relativePhase), globalPhase));
  const currentPure = $derived(specimen?.pure ?? preparedPure);
  const currentMixed = $derived(specimen?.mixed ?? preparedMixed);
  const pureProbabilities = $derived(outcomeProbabilities(currentPure, [basis]));
  const mixedProbabilities = $derived(outcomeProbabilities(currentMixed, [basis]));
  const sampleSize = $derived(countsPure.reduce((sum, count) => sum + count, 0));
  const last = $derived(history.at(-1));
  const narrator = $derived(fill(t.single.narration[narration], { pure: String(last?.pure ?? ""), mixed: String(last?.mixed ?? "") }));
  const displayedSources = $derived([
    { key: "pure", title: t.single.pure, state: currentPure, probabilities: pureProbabilities, counts: countsPure },
    { key: "mixed", title: t.single.mixed, state: currentMixed, probabilities: mixedProbabilities, counts: countsMixed },
  ]);
  const numberFormat = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: QUBIT_LAB.displayDecimals });
  const percentFormat = new Intl.NumberFormat("ru-RU", { style: "percent", maximumFractionDigits: QUBIT_LAB.displayDecimals });
  const percent = (probability: number) => percentFormat.format(probability);
  const degrees = (value: number) => fill(t.common.degrees, { value: numberFormat.format(value) });
  const stateLabel = (bit: number) => bit === BIT_VALUES[0] ? notation.zero : notation.one;

  function displayMembers(state: QuantumState) {
    // A post-selected one-qubit ensemble is pure. Show one representative;
    // its unobservable overall phase may depend on the representative chosen.
    return purity(state) > 1 - QUBIT_LAB.numericTolerance
      ? [{ weight: 1, amplitudes: state.ensemble[0].amplitudes }]
      : state.ensemble;
  }

  function amplitudeText(a: Complex) {
    const real = Math.abs(a.re) < QUBIT_LAB.numericTolerance ? 0 : a.re;
    const imaginary = Math.abs(a.im) < QUBIT_LAB.numericTolerance ? 0 : a.im;
    if (imaginary === 0) return numberFormat.format(real);
    if (real === 0) return `${numberFormat.format(imaginary)}i`;
    return `${numberFormat.format(real)} ${imaginary < 0 ? "−" : "+"} ${numberFormat.format(Math.abs(imaginary))}i`;
  }

  function discover(id: string) {
    if (discoveries.has(id)) return;
    discoveries.add(id);
    onDiscover?.(id);
  }

  function clearCounts() {
    countsPure = BIT_VALUES.map(() => 0);
    countsMixed = BIT_VALUES.map(() => 0);
  }

  function changedPreparation() {
    specimen = null;
    history = [];
    clearCounts();
    notice = t.common.seriesCleared;
  }

  function prepare(kind: QubitPreparation) {
    basePure = prepareQubit(kind);
    baseMixed = prepareMixedQubit();
    selectedPreparation = kind;
    relativePhase = QUBIT_LAB.phase.initial;
    globalPhase = QUBIT_LAB.phase.initial;
    changedPreparation();
    narration = "preparation";
  }

  function phaseChanged(value: number, global: boolean) {
    if (global) globalPhase = value;
    else relativePhase = value;
    changedPreparation();
    narration = global ? "global" : "phase";
    if (global && value !== QUBIT_LAB.phase.initial) discover("qubit-global-phase");
    if (!global && basis === "X" && complexMagnitude(basePure.ensemble[0].amplitudes[BIT_VALUES[0]]) > QUBIT_LAB.numericTolerance
      && complexMagnitude(basePure.ensemble[0].amplitudes[BIT_VALUES[1]]) > QUBIT_LAB.numericTolerance) discover("qubit-relative-phase");
  }

  function hadamard() {
    basePure = applyHadamard(preparedPure);
    baseMixed = applyHadamard(preparedMixed);
    selectedPreparation = null;
    relativePhase = QUBIT_LAB.phase.initial;
    globalPhase = QUBIT_LAB.phase.initial;
    changedPreparation();
    narration = "hadamard";
  }

  function zGate() {
    relativePhase = (relativePhase + QUBIT_LAB.halfTurn) % QUBIT_LAB.phase.max;
    changedPreparation();
    narration = "z";
  }

  function selectBasis(next: MeasurementBasis) {
    if (basis === next) return;
    basis = next;
    clearCounts();
    notice = t.common.seriesCleared;
    narration = "analyzer";
    const pure = outcomeProbabilities(currentPure, [next]);
    const mixed = outcomeProbabilities(currentMixed, [next]);
    if (!specimen && next === "X" && Math.abs(pure[BIT_VALUES[0]] - mixed[BIT_VALUES[0]]) > QUBIT_LAB.numericTolerance) discover("qubit-interference");
  }

  function measureSame() {
    const previous = history.at(-1);
    const pure = measureQubit(currentPure, BIT_VALUES[0], basis);
    const mixed = measureQubit(currentMixed, BIT_VALUES[0], basis);
    specimen = { pure: pure.state, mixed: mixed.state };
    history = [...history, { pure: pure.outcome, mixed: mixed.outcome, basis }].slice(-QUBIT_LAB.historyLimit);
    clearCounts();
    notice = "";
    narration = previous?.basis === basis ? "repeated" : "measured";
    if (previous?.basis === basis) discover("qubit-collapse");
  }

  function newSpecimens() {
    specimen = null;
    history = [];
    clearCounts();
    notice = "";
    narration = "fresh";
  }

  function sample() {
    specimen = null;
    history = [];
    const pure = samplePreparations(preparedPure, [basis]);
    const mixed = samplePreparations(preparedMixed, [basis]);
    countsPure = countsPure.map((value, i) => value + pure[i]);
    countsMixed = countsMixed.map((value, i) => value + mixed[i]);
    notice = "";
    narration = "sampled";
    const p = outcomeProbabilities(preparedPure, [basis]);
    if (basis === "X" && Math.abs(p[BIT_VALUES[0]] - BIT_VALUES.length ** -1) > QUBIT_LAB.numericTolerance) discover("qubit-interference");
    discover("qubit-new-preparations");
  }

  function reset() {
    prepare(QUBIT_LAB.initialPreparation);
    basis = QUBIT_LAB.initialBasis;
    narration = "initial";
    notice = "";
  }
</script>

{#snippet amplitude(a: Complex, bit: number, id: string)}
  <div class="amplitude-cell">
    <span class="state-name" aria-hidden="true">{stateLabel(bit)}</span>
    <div class="amplitude-plot">
      <svg class="amplitude" class:second={bit === BIT_VALUES[1]} viewBox="12 12 100 100" role="img"
        aria-label={fill(t.common.amplitudeLabel, { state: stateLabel(bit), real: numberFormat.format(a.re), imaginary: numberFormat.format(a.im) })}>
        <defs><marker {id} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" /></marker></defs>
        <circle class="unit-circle" cx="62" cy="62" r="37" />
        <path class="axis" d="M 19 62 H 105 M 62 19 V 105" />
        <line class="vector" x1="62" y1="62" x2={62 + a.re * 37} y2={62 - a.im * 37} marker-end={`url(#${id})`} />
        <circle class="tip" cx={62 + a.re * 37} cy={62 - a.im * 37} r="2.5" />
      </svg>
      <span class="axis-label axis-real" aria-hidden="true">{t.common.realAxis}</span>
      <span class="axis-label axis-imaginary" aria-hidden="true">{t.common.imaginaryAxis}</span>
    </div>
    <span class="coefficient" aria-hidden="true">{amplitudeText(a)}</span>
  </div>
{/snippet}

<div class="lab-grid qubit-lab">
  <div class="bench">
    <div class="bench-heading">
      <p class="eyebrow">{specimen ? t.common.collapsed : t.common.current}</p>
      <h2>{t.single.title}</h2>
    </div>

    <div class="sources">
      {#each displayedSources as source (source.key)}
        <section class="source" aria-label={source.title}>
          <h3>{source.title}</h3>
          <div class="source-results" aria-label={t.common.chartLabel}>
            <p class="eyebrow">{t.common.theory}</p>
            {#each BIT_VALUES as bit}
              <div class="outcome-line">
                <div class="outcome-label"><span class="detector-bit">{bit}</span><strong>{percent(source.probabilities[bit])}</strong></div>
                <div class="probability-track" role="meter" aria-label={fill(t.common.probability, { outcome: String(bit), value: percent(source.probabilities[bit]) })} aria-valuenow={source.probabilities[bit]} aria-valuemin={BIT_VALUES[0]} aria-valuemax={BIT_VALUES[1]}>
                  <span class:one={bit === BIT_VALUES[1]} style:width={`${source.probabilities[bit] * 100}%`}></span>
                </div>
                <span class="observed">{fill(t.common.observed, { count: numberFormat.format(source.counts[bit]) })}</span>
              </div>
            {/each}
          </div>
          <div class="amplitude-ensemble">
            {#each displayMembers(source.state) as member, memberIndex}
              <div class="ensemble-member">
                {#if displayMembers(source.state).length > BIT_VALUES[1]}
                  <p class="member-weight">{fill(t.common.weight, { weight: percent(member.weight) })}</p>
                {/if}
                <div class="amplitude-pair">
                  {#each BIT_VALUES as bit}
                    {@render amplitude(member.amplitudes[bit], bit, `qubit-${source.key}-${memberIndex}-${bit}`)}
                  {/each}
                </div>
              </div>
            {/each}
          </div>
        </section>
      {/each}
    </div>

    <div class="readout live-readout" aria-live="polite" aria-atomic="true">
      {sampleSize ? fill(t.common.sampleSize, { count: numberFormat.format(sampleSize) }) : t.common.emptySample}
      {#if notice}<span>{notice}</span>{/if}
    </div>
  </div>

  <aside class="lab-side">
    <section class="controls" aria-label={t.single.analyzer}>
      <p class="control-label">{t.single.analyzer}</p>
      <label class="phase-control" for="qubit-relative-phase"><span>{t.common.phase}<output>{degrees(relativePhase)}</output></span>
        <input id="qubit-relative-phase" type="range" min={QUBIT_LAB.phase.min} max={QUBIT_LAB.phase.max} step={QUBIT_LAB.phase.step} value={relativePhase} aria-valuetext={degrees(relativePhase)} oninput={(event) => phaseChanged(event.currentTarget.valueAsNumber, false)} />
      </label>
      <div class="analyzer-options">
        <button type="button" class="button secondary" aria-pressed={basis === "Z"} onclick={() => selectBasis("Z")}>{t.single.direct}</button>
        <button type="button" class="button secondary" aria-pressed={basis === "X"} onclick={() => selectBasis("X")}>{t.single.withH}</button>
      </div>
      {#if basis === "X"}<p class="control-note">{fill(t.common.xReadout, { zero: String(BIT_VALUES[0]), one: String(BIT_VALUES[1]) })}</p>{/if}
      <button type="button" class="button primary" onclick={sample}>{fill(t.common.sampleButton, { count: String(QUBIT_LAB.batchSize) })}</button>
      <div class="control-row">
        <button type="button" class="button secondary" onclick={measureSame}>{t.common.sameSpecimen}</button>
        <button type="button" class="button secondary" onclick={newSpecimens}>{t.common.fresh}</button>
      </div>
      <div class="control-row quiet-actions">
        <button type="button" class="button secondary" onclick={() => { clearCounts(); notice = ""; narration = "cleared"; }}>{t.common.clear}</button>
        <button type="button" class="button secondary" onclick={reset}>{t.common.reset}</button>
      </div>
    </section>

    <section class="controls" aria-label={t.single.preparation}>
      <p class="control-label">{t.single.preparation}</p>
      <div class="control-row prepare-buttons">
        {#each QUBIT_PREPARATIONS as kind}
          <button type="button" class="button secondary" aria-pressed={selectedPreparation === kind} onclick={() => prepare(kind)}>{fill(t.single.prepare, { state: notation.preparation[kind] })}</button>
        {/each}
      </div>
      <div class="control-row gate-buttons">
        <button type="button" class="button secondary gate-button" onclick={hadamard}>{t.single.hGate}</button>
        <button type="button" class="button secondary gate-button" onclick={zGate}>{t.single.zGate}</button>
      </div>
      <label class="phase-control" for="qubit-global-phase"><span>{t.common.globalPhase}<output>{degrees(globalPhase)}</output></span>
        <input id="qubit-global-phase" type="range" min={QUBIT_LAB.phase.min} max={QUBIT_LAB.phase.max} step={QUBIT_LAB.phase.step} value={globalPhase} aria-valuetext={degrees(globalPhase)} oninput={(event) => phaseChanged(event.currentTarget.valueAsNumber, true)} />
      </label>
    </section>

    <div class="insight" aria-live="polite"><p class="eyebrow">{t.common.narrator}</p><p>{narrator}</p></div>
    <div class="optional-experiment"><p class="eyebrow">{t.common.try}</p><p>{t.single.experiment}</p><button class="button secondary" type="button" onclick={reset}>{t.single.experimentAction}</button></div>
    <details class="science">
      <summary>{t.common.mathematics}</summary>
      <p><strong>{t.single.pure}:</strong> {t.single.pureCaption}. <strong>{t.single.mixed}:</strong> {t.single.mixedCaption}.</p>
      <p>{t.single.arrows}</p><p>{t.single.repeatedPreparation}</p>
      <p>{t.single.scienceBorn}</p><code>{notation.born}</code>
      <p>{t.single.scienceH}</p><code>{notation.hadamard}</code>
      <p>{t.single.scienceGlobal}</p><code>{notation.phase}</code>
      <p>{t.single.scienceMixed}</p><code>{notation.mixture}</code>
      <p>{t.single.mixtureArrows}</p><p>{t.single.scienceCollapse}</p>
    </details>
  </aside>
</div>
{#if history.length}
  <div class="history" aria-label={t.common.lastReadings}>
    <span>{t.common.lastReadings}</span>
    <div class="history-strip">
      {#each history as result, index}
        <span class="history-result" class:latest={index === history.length - BIT_VALUES[1]}>
          <small>{result.basis}</small><b>{result.pure} · {result.mixed}</b>
        </span>
      {/each}
    </div>
  </div>
{/if}

<style>
  .bench { container-type: inline-size; }
  .bench-heading { margin-bottom: 1.5rem; }
  h2 { max-width: 24ch; margin: .35rem 0 0; }
  h3 { margin: 0; font-size: 1.1rem; }
  .sources { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1.5rem; align-items: start; }
  .source { min-width: 0; }
  .member-weight, .observed, .control-note { color: var(--muted); font-size: .83rem; }
  .amplitude-ensemble { display: grid; gap: .75rem; }
  .ensemble-member { min-width: 0; }
  .member-weight { margin: 0 0 .15rem; }
  .amplitude-pair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .25rem; }
  .amplitude-cell { display: grid; justify-items: center; align-content: start; gap: .15rem; min-width: 0; }
  .amplitude-plot { position: relative; width: 100%; max-width: 140px; }
  .amplitude { --vector: var(--blue); display: block; width: 100%; height: auto; overflow: visible; }
  .amplitude.second { --vector: var(--purple); }
  .unit-circle { fill: none; stroke: var(--line); stroke-width: 1.25; }
  .axis { fill: none; stroke: var(--line); stroke-width: 1; }
  .vector { stroke: var(--vector); stroke-width: 3; stroke-linecap: round; }
  .tip, marker path { fill: var(--vector); }
  .state-name { font-size: 1rem; font-weight: 600; }
  .axis-label { position: absolute; color: var(--muted); font-size: .875rem; line-height: 1.1; pointer-events: none; }
  .axis-real { top: calc(50% + 5px); right: 0; }
  .axis-imaginary { top: 0; left: calc(50% + 5px); }
  .coefficient { max-width: 100%; min-height: 1.45em; font-size: .875rem; line-height: 1.45; text-align: center; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
  .source-results { margin: .8rem 0 1rem; }
  .outcome-line { display: grid; grid-template-columns: 1fr; gap: .25rem; margin-top: .65rem; }
  .outcome-label { display: flex; justify-content: space-between; align-items: center; gap: .5rem; font-variant-numeric: tabular-nums; }
  .detector-bit { font-size: 1.15rem; font-weight: 600; }
  .probability-track { height: .4rem; overflow: hidden; background: var(--line); border-radius: .2rem; }
  .probability-track span { display: block; height: 100%; background: var(--blue); transition: width 180ms ease-out; }
  .probability-track span.one { background: var(--purple); }
  .observed { font-variant-numeric: tabular-nums; }
  .live-readout { display: grid; gap: .35rem; min-height: 2.5rem; margin-top: 1rem; }
  .live-readout span { color: var(--muted); font-size: .8rem; }
  .history { margin-top: 1rem; display: grid; gap: .5rem; font-size: .85rem; }
  .history-strip { display: flex; flex-wrap: wrap; gap: .4rem; }
  .history-result { display: grid; justify-items: center; gap: .15rem; padding: .35rem .6rem; border: 1px solid var(--line); border-radius: .35rem; font-variant-numeric: tabular-nums; }
  .history-result small { color: var(--muted); }
  .history-result.latest { border-color: var(--teal); }
  .phase-control { display: grid; gap: .3rem; margin-top: .8rem; }
  .phase-control > span { display: flex; justify-content: space-between; gap: .5rem; }
  .phase-control output { color: var(--muted); font-variant-numeric: tabular-nums; }
  input[type="range"] { width: 100%; min-width: 0; min-height: 44px; accent-color: var(--accent); }
  .analyzer-options { display: grid; gap: .4rem; }
  .control-note { margin: .6rem 0 0; }
  .prepare-buttons .button { flex: 1 1 auto; }
  .gate-button { flex: 1; }
  .quiet-actions { margin-top: .6rem; }
  .optional-experiment { display: grid; gap: .5rem; }
  .optional-experiment p { margin: 0; }
  .science code { display: block; overflow-wrap: anywhere; font-size: .85rem; padding: .4rem 0; }
  @media (max-width: 560px) {
    .sources { grid-template-columns: minmax(0, 1fr); gap: 2rem; }
    .amplitude-pair { max-width: 360px; margin-inline: auto; }
    .source-results { margin-top: .7rem; }
    .member-weight, .observed, .control-note { font-size: .9375rem; }
    .live-readout span, .history, .history-result small { font-size: .875rem; }
    .qubit-lab .button { width: 100%; min-height: 48px; padding: .7rem .75rem; font-size: 1rem; white-space: normal; }
    .control-row { display: grid; grid-template-columns: minmax(0, 1fr); align-items: stretch; }
    .gate-buttons { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .control-label, .phase-control { font-size: 1rem; }
    .phase-control > span { flex-wrap: wrap; }
    .phase-control output { margin-inline-start: auto; white-space: nowrap; }
    input[type="range"] { min-height: 48px; margin: 0; }
    .science summary { min-height: 48px; padding-block: .65rem; font-size: .9375rem; }
  }
  @container (max-width: 520px) {
    .sources { grid-template-columns: minmax(0, 1fr); gap: 2rem; }
    .amplitude-pair { max-width: 360px; margin-inline: auto; }
    .source-results { margin-top: .7rem; }
  }
  @media (min-width: 740px) and (max-width: 1180px) {
    .bench-heading { margin-bottom: .75rem; }
    .bench-heading h2 { max-width: none; font-size: 1rem; }
    .sources { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .75rem; }
    .source h3 { font-size: 1rem; }
    .source-results { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .5rem; margin: .75rem 0; }
    .source-results > .eyebrow { grid-column: 1 / -1; }
    .outcome-line { margin: 0; }
    .outcome-label { gap: .2rem; font-size: .875rem; }
    .observed { font-size: .875rem; line-height: 1.3; overflow-wrap: anywhere; }
    .amplitude-ensemble { gap: .5rem; }
    .amplitude-plot { max-width: 88px; }
    .amplitude-cell { gap: .1rem; }
    .state-name { line-height: 1.25; }
    .coefficient { min-height: 1.3em; line-height: 1.3; }
    .member-weight { font-size: .875rem; line-height: 1.25; }
    .live-readout { margin-top: .75rem; min-height: 2rem; font-size: .875rem; }
    .controls { gap: .65rem; }
    .phase-control { margin-top: 0; }
    .qubit-lab .button { min-height: 44px; padding: .6rem .65rem; font-size: .9375rem; }
    .quiet-actions { margin-top: 0; }
  }
  @media (prefers-reduced-motion: reduce) { .probability-track span { transition: none; } }
</style>
