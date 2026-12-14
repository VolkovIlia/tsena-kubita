<script lang="ts">
  import { fill, fmtNum, fmtPercent } from "../i18n/format";
  import { correction as t } from "../i18n/ru/architecture";
  import {
    ARCHITECTURE_SOURCES as SOURCES, CORRECTION_DEMO as DEMO,
    correctBitFlip, correctionTarget, dataWord, encodedFidelity, encodedState,
    parity, syndromeOf, toggleFault,
    type FaultKind, type LogicalInput, type PauliErrors, type Syndrome,
  } from "../model/architecture";

  let { onDiscover }: { onDiscover?: (id: string) => void } = $props();
  let input = $state<LogicalInput>("plus");
  let errors = $state<PauliErrors>({ x: 0, z: 0 });
  let measured = $state<Syndrome | null>(null);
  let message = $state("");
  let justRepaired = $state(false);
  const amplitudes = $derived(encodedState(input, errors));
  const components = $derived(amplitudes.flatMap((amplitude, word) => Math.abs(amplitude) > 1e-12 ? [{ amplitude, word, p: amplitude * amplitude }] : []));
  const fidelity = $derived(encodedFidelity(input, errors));
  const xCount = $derived(DEMO.data.filter((q) => errors.x & (1 << q)).length);
  const logicalZ = $derived(parity(errors.z) === 1);
  const target = $derived(measured === null ? null : correctionTarget(measured));
  const points = [100, 320, 540];
  const insight = $derived(
    errors.x === DEMO.allDataMask
      ? (input === "plus" ? t.logicalXHidden : t.logicalX)
      : xCount > 1 ? t.multiple
        : errors.x !== 0 ? t.xInsight
          : logicalZ ? (input === "plus" ? t.phaseInsight : t.phaseHidden)
            : justRepaired ? t.restored : t.initialInsight,
  );

  function prepare(next: LogicalInput = input) {
    input = next;
    errors = { x: 0, z: 0 };
    measured = null;
    justRepaired = false;
    message = t.prepared;
  }

  function chooseInput(next: LogicalInput) {
    input = next;
    measured = null;
    justRepaired = false;
    message = t.inputChanged;
  }

  function fault(kind: FaultKind, qubit: number) {
    errors = toggleFault(errors, kind, qubit);
    measured = null;
    justRepaired = false;
    message = t.errorAdded;
  }

  function inspect() {
    measured = syndromeOf(errors.x);
    message = t.measured;
    onDiscover?.("correction-syndrome");
    if (logicalZ && input === "plus") onDiscover?.("correction-phase");
  }

  function repair() {
    const before = errors;
    const result = correctBitFlip(before);
    measured = result.syndrome;
    errors = result.errors;
    justRepaired = xCount === 0 && before.x !== 0 && !logicalZ;
    message = result.target === null ? t.noRepair : fill(t.repaired, { qubit: t.data[result.target] });
    onDiscover?.("correction-syndrome");
    if (before.x !== 0 && result.errors.x === 0) onDiscover?.("correction-single-x");
    if (logicalZ && input === "plus") onDiscover?.("correction-phase");
  }

  const amplitudeText = (a: number) => `${a < 0 ? "−" : "+"}${fmtNum(Math.abs(a))}`;
</script>

<div class="lab-grid correction-lab">
  <div class="bench">
    <div class="control-row input-controls" data-parameters role="group" aria-label={t.inputLabel}>
      <span class="control-label">{t.inputLabel}</span>
      {#each DEMO.states as state}
        <button class="button secondary ket-button" aria-pressed={input === state} onclick={() => chooseInput(state)}>{t.inputs[state]}</button>
      {/each}
    </div>
    <div class="bench-heading">
      <h3>{t.heading}</h3>
      <p>{t.lead}</p>
    </div>
    <div class="repetition-code">
      <svg viewBox="0 0 640 290" role="img" aria-label={t.schematicLabel}>
        <text class="section-label" x="320" y="24" text-anchor="middle">{t.dataLabel}</text>
        <path class="data-backbone" d="M 100 90 L 540 90" />
        {#each DEMO.checks as [a, b], index}
          {@const mid = (points[a] + points[b]) / 2}
          <path class="check-wire" class:detected={measured?.[index] === 1} d="M {points[a]} 100 L {points[a]} 147 Q {points[a]} 165 {points[a] + 18} 165 L {mid - 18} 165 Q {mid} 165 {mid} 183 L {mid} 210" />
          <path class="check-wire" class:detected={measured?.[index] === 1} d="M {points[b]} 100 L {points[b]} 147 Q {points[b]} 165 {points[b] - 18} 165 L {mid + 18} 165 Q {mid} 165 {mid} 183" />
          <rect class="ancilla" class:detected={measured?.[index] === 1} x={mid - 34} y="196" width="68" height="58" rx="13" />
          <text class="syndrome-digit" x={mid} y="233" text-anchor="middle">{measured === null ? t.unknown : measured[index]}</text>
          <text class="check-name" x={mid} y="278" text-anchor="middle">{t.helpers[index]} · {t.checkLabels[index]}</text>
        {/each}
        {#each points as x, qubit}
          <circle class="data-socket" class:faulty={(errors.x & (1 << qubit)) !== 0} cx={x} cy="90" r="39" />
          {#if (errors.z & (1 << qubit)) !== 0}
            <circle class="phase-marker" cx={x + 37} cy="62" r="14" />
            <text class="phase-glyph" x={x + 37} y="67" text-anchor="middle">{t.zFault}</text>
          {/if}
        {/each}
      </svg>
      {#each points as x, qubit}
        <button
          class="data-button" class:faulty={(errors.x & (1 << qubit)) !== 0}
          style:left="{x / 6.4}%" style:top="{(90 / 290) * 100}%"
          aria-pressed={(errors.x & (1 << qubit)) !== 0}
          aria-label={fill(t.xButton, { qubit: t.data[qubit] })}
          onclick={() => fault("x", qubit)}
        ><span>{t.data[qubit]}</span>{#if (errors.x & (1 << qubit)) !== 0}<small>{t.xFault}</small>{/if}</button>
      {/each}
    </div>
    <div class="mobile-repetition" role="group" aria-label={t.schematicLabel}>
      <p class="mobile-code-label">{t.dataLabel}</p>
      <div class="mobile-data-row">
        {#each DEMO.data as qubit}
          <div class="mobile-data-node">
            <button
              class="mobile-data-button" class:faulty={(errors.x & (1 << qubit)) !== 0}
              aria-pressed={(errors.x & (1 << qubit)) !== 0} aria-label={fill(t.xButton, { qubit: t.data[qubit] })}
              onclick={() => fault("x", qubit)}
            >
              <span>{t.data[qubit]}</span>
              {#if (errors.x & (1 << qubit)) !== 0}<span class="mobile-x-flag" aria-hidden="true">{t.xFault}</span>{/if}
              {#if (errors.z & (1 << qubit)) !== 0}<span class="mobile-z-flag" aria-hidden="true">{t.zFault}</span>{/if}
            </button>
          </div>
        {/each}
      </div>
      <svg class="mobile-code-links" viewBox="0 0 300 76" preserveAspectRatio="none" aria-hidden="true">
        <path class="check-wire" class:detected={measured?.[0] === 1} d="M50 0 V26 Q50 40 64 40 H75 V76 M150 0 V14 Q150 28 136 28 H89 Q75 28 75 42" />
        <path class="check-wire" class:detected={measured?.[1] === 1} d="M250 0 V26 Q250 40 236 40 H225 V76 M150 0 V14 Q150 28 164 28 H211 Q225 28 225 42" />
      </svg>
      <div class="mobile-checks">
        {#each DEMO.checks as [first, second], index}
          <div class="mobile-check" class:detected={measured?.[index] === 1}>
            <strong>{t.helpers[index]} <span>{t.checkLabels[index]}</span></strong>
            <span class="mobile-check-pair">{fill(t.mobileCheckPair, { first: t.data[first], second: t.data[second] })}</span>
            <output aria-label={fill(t.mobileCheckLabel, { helper: t.helpers[index], first: t.data[first], second: t.data[second] })}>{measured === null ? t.unknown : measured[index]}</output>
          </div>
        {/each}
      </div>
      <p class="mobile-code-label mobile-helper-label">{t.helperLabel}</p>
    </div>
    <div class="control-row action-controls">
      <button class="button secondary" onclick={inspect}>{t.measure}</button>
      <button class="button primary" onclick={repair}>{t.correct}</button>
      <button class="button secondary" onclick={() => prepare()}>{t.reset}</button>
    </div>
    <p class="action-status" role="status">{message}</p>
    <div class="control-row phase-controls" role="group" aria-label={t.phaseLabel}>
      <span class="control-label">{t.phaseLabel}</span>
      {#each DEMO.data as q}
        <button class="button secondary phase-toggle" aria-pressed={(errors.z & (1 << q)) !== 0} aria-label={fill(t.zButton, { qubit: t.data[q] })} onclick={() => fault("z", q)}>{t.zFault} · {t.data[q]}</button>
      {/each}
    </div>
  </div>

  <aside class="lab-side">
    <div class="resources">
      <div class="physical-total"><strong>{DEMO.physicalQubits}</strong><span>{t.physical}</span></div>
      <span class="resource-equals" aria-hidden="true">=</span>
      <div><strong>{DEMO.dataQubits}</strong><span>{t.dataCount}</span></div>
      <span class="resource-plus" aria-hidden="true">+</span>
      <div><strong>{DEMO.ancillaQubits}</strong><span>{t.helperCount}</span></div>
    </div>
    <div class="readout logical-count"><span>{t.logical}</span><strong>{DEMO.logicalQubits}</strong></div>
    <p class="side-note">{t.countNote}</p>
    <div class="syndrome-readout">
      <span class="eyebrow">{t.syndrome}</span>
      <div class="syndrome-bits" aria-label={measured === null ? t.notMeasured : `${measured[0]} ${measured[1]}`}>
        {#each DEMO.checks as _, index}<span class:detected={measured?.[index] === 1}>{measured === null ? t.unknown : measured[index]}</span>{/each}
      </div>
      <p>{measured === null ? t.notMeasured : target === null ? t.noTarget : fill(t.target, { qubit: t.data[target] })}</p>
    </div>
    <p class="insight">{insight}</p>
    <div class="readout fidelity"><span>{t.fidelity}</span><strong>{fmtPercent(fidelity)}</strong></div>
    <div class="fidelity-meter" aria-hidden="true"><span style:width="{100 * fidelity}%"></span></div>
    <p class="side-note">{t.fidelityNote}</p>
    <details class="science">
      <summary>{t.scienceTitle}</summary>
      <p class="tablet-context">{t.lead}</p>
      <p>{t.encoding}</p>
      <p>{t.syndromeScience}</p>
      <p>{t.limit}</p>
      <p>{t.fidelityScience}</p>
      <p><a href={SOURCES.correction} target="_blank" rel="noreferrer">{t.source}</a></p>
    </details>
  </aside>
</div>

<section class="encoded-state" aria-label={t.components}>
  <span class="eyebrow">{t.components}</span>
  <div class="state-branches">
    {#each components as component}
      <div class="branch" class:negative={component.amplitude < 0}>
        <span class="amplitude-arrow" aria-hidden="true">{component.amplitude < 0 ? "↓" : "↑"}</span>
        <div><strong>{fill(t.component, { amplitude: amplitudeText(component.amplitude), word: dataWord(component.word) })}</strong><span>{fill(t.probability, { p: fmtPercent(component.p) })}</span></div>
      </div>
    {/each}
  </div>
  <p>{t.simulatorNote}</p>
</section>

<style>
  .correction-lab { min-width: 0; }
  .bench { container: correction-bench / inline-size; }
  .tablet-context { display: none; }
  .lab-side { grid-template-columns: minmax(0, 1fr); }
  .readout { display: grid; gap: .4rem; }
  .readout > span { color: var(--muted); font-size: .77rem; }
  .readout > strong { font-size: 2rem; line-height: 1.15; }
  .control-row { display: flex; flex-wrap: wrap; align-items: center; gap: .45rem; }
  .input-controls .control-label { margin-right: .3rem; font-size: .85rem; }
  .ket-button { min-width: 3.2rem; font-size: 1.05rem; }
  .bench-heading { margin-top: 1.4rem; }
  .bench-heading h3 { margin: 0 0 .45rem; font-size: clamp(1.05rem, 2vw, 1.3rem); line-height: 1.3; }
  .bench-heading p { color: var(--muted); font-size: .9rem; line-height: 1.55; margin: 0 0 .9rem; }
  .repetition-code { position: relative; width: 100%; max-width: 600px; aspect-ratio: 640 / 290; margin: .6rem auto 1rem; }
  .repetition-code svg { display: block; width: 100%; height: auto; overflow: visible; }
  .mobile-repetition { display: none; }
  .section-label { fill: var(--muted); font-size: 17px; }
  .data-backbone { stroke: var(--purple); stroke-width: 6; stroke-linecap: round; opacity: .25; }
  .check-wire { fill: none; stroke: var(--teal); stroke-width: 3; opacity: .6; }
  .check-wire.detected { stroke: var(--amber); opacity: 1; }
  .ancilla { fill: color-mix(in srgb, var(--teal) 8%, var(--panel)); stroke: var(--teal); stroke-width: 2; }
  .ancilla.detected { fill: color-mix(in srgb, var(--amber) 12%, var(--panel)); stroke: var(--amber); }
  .syndrome-digit { fill: var(--ink); font-size: 29px; font-weight: 700; }
  .check-name { fill: var(--muted); font-size: 17px; }
  .data-socket { fill: var(--panel); stroke: color-mix(in srgb, var(--purple) 35%, transparent); stroke-width: 4; }
  .data-socket.faulty { stroke: var(--amber); }
  .phase-marker { fill: var(--purple); }.phase-glyph { fill: var(--paper); font-size: 16px; font-weight: 700; }
  .data-button { position: absolute; transform: translate(-50%, -50%); width: 10.9%; min-width: 44px; min-height: 44px; aspect-ratio: 1; padding: 0; border: 2px solid var(--purple); border-radius: 50%; background: var(--panel); color: var(--ink); display: flex; flex-direction: column; align-items: center; justify-content: center; font-size: clamp(1rem, 2.4vw, 1.6rem); font-weight: 700; line-height: 1.1; cursor: pointer; box-shadow: 0 3px 0 color-mix(in srgb, var(--purple) 16%, transparent); }
  .data-button.faulty { background: color-mix(in srgb, var(--amber) 17%, var(--panel)); color: var(--ink); border-color: var(--amber); box-shadow: 0 3px 0 color-mix(in srgb, var(--amber) 22%, transparent); }
  .data-button small { font-size: .65rem; color: var(--amber); font-weight: 800; }
  .phase-controls { border-top: 1px solid var(--line); padding-top: .8rem; }
  .phase-controls .control-label { width: 100%; margin-bottom: .1rem; font-size: .8rem; }
  .phase-toggle { flex: 1; font-size: .8rem; margin-left: 0; }
  .phase-toggle[aria-pressed="true"] { background: var(--purple); color: var(--paper); border-color: var(--purple); }
  .action-controls { margin-top: 1.1rem; }
  .action-controls .button { flex: 1 1 auto; font-size: .8rem; }
  .action-status { min-height: 2.8em; margin: .65rem 0 1rem; color: var(--muted); font-size: .78rem; line-height: 1.5; }
  .encoded-state { container: correction-state / inline-size; border-top: 1px solid var(--line); margin-top: 1.5rem; padding-top: .8rem; }
  .encoded-state .eyebrow { font-size: .75rem; }
  .state-branches { display: flex; flex-wrap: wrap; gap: .6rem; margin-top: .6rem; }
  .branch { display: flex; align-items: center; flex: 1; gap: .7rem; min-width: 10rem; border: 1px solid color-mix(in srgb, var(--teal) 35%, var(--line)); border-radius: .6rem; background: color-mix(in srgb, var(--teal) 5%, var(--panel)); padding: .7rem; }
  .branch.negative { background: color-mix(in srgb, var(--purple) 5%, var(--panel)); border-color: color-mix(in srgb, var(--purple) 35%, var(--line)); }
  .amplitude-arrow { color: var(--teal); font-size: 2rem; line-height: 1; }
  .negative .amplitude-arrow { color: var(--purple); }
  .branch strong { display: block; font-size: 1rem; font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .branch div > span { display: block; color: var(--muted); font-size: .72rem; margin-top: .2rem; }
  .encoded-state > p { font-size: .7rem; line-height: 1.5; color: var(--muted); margin: .6rem 0 0; }
  .resources { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr) auto minmax(0, 1fr); gap: .4rem; align-items: start; padding: .8rem 0 1rem; border-bottom: 1px solid var(--line); }
  .resources > div { display: grid; gap: .2rem; text-align: center; }
  .resources strong { font-size: 2rem; line-height: 1.15; font-weight: 700; color: var(--purple); font-variant-numeric: tabular-nums; }
  .resources .physical-total strong { color: var(--ink); }
  .resources > div > span { color: var(--muted); font-size: .65rem; line-height: 1.4; }
  .resource-equals, .resource-plus { font-size: 1.15rem; color: var(--muted); padding-top: .4rem; }
  .logical-count { margin-top: .9rem; }
  .logical-count strong { color: var(--teal); }
  .side-note { font-size: .76rem; line-height: 1.6; color: var(--muted); }
  .syndrome-readout { padding-top: .8rem; border-top: 1px solid var(--line); }
  .syndrome-readout .eyebrow { font-size: .74rem; }
  .syndrome-bits { display: flex; gap: .5rem; margin: .6rem 0; }
  .syndrome-bits > span { display: grid; place-items: center; width: 2.5rem; height: 2.8rem; border-radius: .45rem; border: 1px solid var(--line); color: var(--teal); font-size: 1.45rem; font-weight: 650; background: var(--panel); }
  .syndrome-bits .detected { border-color: var(--amber); color: var(--amber); background: color-mix(in srgb, var(--amber) 8%, var(--panel)); }
  .syndrome-readout > p { color: var(--muted); font-size: .76rem; line-height: 1.5; }
  .fidelity strong { font-size: 1.8rem; }
  .fidelity-meter { height: 7px; border-radius: 4px; background: var(--line); overflow: hidden; margin: -.25rem 0 .5rem; }
  .fidelity-meter span { display: block; height: 100%; background: var(--teal); transition: width 180ms ease-out; }
  .science p { font-size: .78rem; line-height: 1.6; margin: .8rem 0; }
  @media (max-width: 1180px), (any-pointer: coarse) {
    .resources > div > span, .side-note, .syndrome-readout > p { font-size: .875rem; }
    .resources > div { min-width: 0; }
    .resources > div > span { overflow-wrap: anywhere; }
  }
  @container correction-bench (max-width: 560px) {
    .repetition-code { display: none; }
    .mobile-repetition { display: block; max-width: 30rem; margin: 1rem auto; }
    .mobile-code-label { margin: 0 0 .8rem; font-size: .875rem; line-height: 1.45; color: var(--muted); text-align: center; }
    .mobile-data-row { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); }
    .mobile-data-node { display: flex; justify-content: center; padding-inline: .25rem; }
    .mobile-data-button { position: relative; display: grid; place-items: center; flex: 0 0 64px; width: 64px; min-height: 64px; padding: 0; border: 2px solid var(--purple); border-radius: 50%; background: var(--panel); color: var(--ink); font-size: 1.25rem; font-weight: 700; }
    .mobile-data-button.faulty { background: color-mix(in srgb, var(--amber) 17%, var(--panel)); border-color: var(--amber); }
    .mobile-x-flag, .mobile-z-flag { position: absolute; right: -.2rem; display: grid; place-items: center; width: 1.5rem; height: 1.5rem; border: 2px solid var(--panel); border-radius: 50%; font-size: .875rem; font-weight: 700; color: var(--paper); }
    .mobile-x-flag { bottom: -.2rem; background: var(--amber); }
    .mobile-z-flag { top: -.2rem; background: var(--purple); }
    .mobile-code-links { display: block; width: 100%; height: 60px; }
    .mobile-code-links .check-wire { stroke-width: 2.5; }
    .mobile-checks { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .mobile-check { display: grid; justify-items: center; gap: .3rem; min-width: 0; margin-inline: .25rem; padding: .65rem .25rem; border: 1px solid var(--teal); border-radius: .65rem; background: color-mix(in srgb, var(--teal) 7%, var(--panel)); }
    .mobile-check.detected { border-color: var(--amber); background: color-mix(in srgb, var(--amber) 10%, var(--panel)); }
    .mobile-check > strong { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: center; gap: .35rem; font-size: 1rem; }
    .mobile-check > strong > span, .mobile-check-pair { font-size: .875rem; color: var(--muted); }
    .mobile-check output { font-size: 1.75rem; line-height: 1.2; color: var(--teal); }
    .mobile-check.detected output { color: var(--amber); }
    .mobile-helper-label { margin: .65rem 0 0; }
    .input-controls .control-label { width: 100%; }
    .phase-toggle, .action-controls .button { min-height: 48px; font-size: .875rem; }
  }
  @container correction-state (max-width: 560px) {
    .state-branches { flex-direction: column; }
    .branch { min-width: 0; }
    .branch strong { white-space: normal; }
  }
  @media (min-width: 740px) and (max-width: 1180px), (min-width: 740px) and (any-pointer: coarse) {
    .bench-heading { margin-top: .8rem; }
    .bench-heading p { display: none; }
    .tablet-context { display: block; }
    .input-controls .control-label { width: auto; font-size: .875rem; }
    .mobile-repetition { margin-block: .5rem; }
    .mobile-code-links { height: 36px; }
    .mobile-check { grid-template-columns: minmax(0, 1fr) 44px; column-gap: .35rem; row-gap: .15rem; align-items: center; padding-inline: .5rem; }
    .mobile-check > strong { grid-column: 1; grid-row: 1; justify-self: start; justify-content: flex-start; }
    .mobile-check-pair { grid-column: 1; grid-row: 2; justify-self: start; }
    .mobile-check output { grid-column: 2; grid-row: 1 / 3; }
    .action-controls { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .4rem; margin-top: .65rem; }
    .action-controls .button { min-height: 56px; padding: .45rem .3rem; font-size: .875rem; }
    .action-status { margin-block: .5rem .75rem; font-size: .875rem; }
    .action-status:empty { display: none; }
    .phase-toggle { min-height: 48px; font-size: .875rem; }
    .phase-controls { margin-top: .8rem; }
  }
  @media (max-width: 420px) {
    .input-controls .control-label { width: 100%; }
    .section-label, .check-name { font-size: 19px; }
    .action-controls { display: grid; grid-template-columns: 1fr; }
    .action-controls .button { width: 100%; }
    .branch { min-width: 9rem; }
    .branch strong { font-size: .93rem; }
  }
  @media (prefers-reduced-motion: reduce) { .fidelity-meter span { transition: none; } }
</style>
