<script lang="ts">
  import ArrowIcon from "./ArrowIcon.svelte";
  import { groverText as t } from "../i18n/ru/grover";
  import { GROVER_LAB as config, GROVER_SOURCE, groverAmplitudes, groverOptimal, sampleAmplitudes } from "../model/grover-lab";
  let { onDiscover }: { onDiscover?: (id: string) => void } = $props();
  let n = $state<number>(config.initialSize);
  let target = $state<number>(config.initialTarget);
  let k = $state(0);
  let collapsed = $state<number | null>(null);
  let counts = $state<number[]>(Array(config.initialSize).fill(0));
  let note = $state<string>(t.initial);
  let history = $state<{ k: number; collapsed: number | null }[]>([]);
  const prepared = $derived(groverAmplitudes(n, k, target));
  const amps = $derived(collapsed === null ? prepared : Array.from({ length: n }, (_, i) => i === collapsed ? 1 : 0));
  const chance = $derived(amps[target] ** 2);
  const total = $derived(counts.reduce((sum, value) => sum + value, 0));
  const percentage = (p: number) => (100 * p).toLocaleString("ru-RU", { maximumFractionDigits: 1 }) + "%";

  function remember() { history = [...history.slice(-config.maxHistory + 1), { k, collapsed }]; }
  function reset() { k = 0; collapsed = null; counts = Array(n).fill(0); history = []; note = t.resetNote; }
  function choose(i: number) { target = i; reset(); }
  function resize(value: number) { n = value; target = Math.min(target, n - 1); reset(); }
  function step() {
    remember();
    if (collapsed !== null) { k = 0; collapsed = null; }
    k += 1;
    counts = Array(n).fill(0);
    note = k > groverOptimal(n) ? t.overshoot : k === groverOptimal(n) ? t.peak : t.growing;
    if (k > groverOptimal(n)) onDiscover?.("grover-overshoot");
    else if (k === groverOptimal(n)) onDiscover?.("grover-amplification");
  }
  function measure() {
    remember();
    collapsed = sampleAmplitudes(amps, 1).findIndex((count) => count === 1);
    note = t.afterMeasurement;
  }
  function undo() {
    const last = history.at(-1);
    if (!last) { note = t.undoEmpty; return; }
    history = history.slice(0, -1); k = last.k; collapsed = last.collapsed; counts = Array(n).fill(0); note = t.rewind;
  }
  function batch() { const fresh = sampleAmplitudes(prepared, config.sampleSize); counts = counts.map((c, i) => c + fresh[i]); onDiscover?.("grover-statistics"); }
</script>

<div class="lab-grid grover-lab">
  <section class="bench grover-bench" aria-label={t.bench}>
    <div class="bench-top"><p class="eyebrow">{t.bench}</p><span class="readout">N = {n}</span></div>
    <p class="muted small">{t.chooseTarget}</p>
    <div class="iteration-actions">
      <div class="control-row"><button class="button primary" onclick={step}>{t.step}</button><button class="button secondary" onclick={measure}>{t.measure}</button></div>
      <div class="control-row small-actions"><button class="button secondary" onclick={undo}>{t.undo}</button><button class="button secondary" onclick={reset}>{t.reset}</button></div>
    </div>
    <div class="result-strip">
      <div><span>{t.iterations}</span><strong>{k}</strong></div>
      <div><span>{t.probability}</span><strong>{percentage(chance)}</strong></div>
      <div><span>{t.measured}</span><strong>{collapsed === null ? t.none : collapsed.toString(2).padStart(Math.log2(n), "0")}</strong></div>
    </div>
    <div class="answers" style:--columns={n === 4 ? 4 : 4}>
      {#each amps as amplitude, i}
        <button class="answer" class:target={i === target} class:measured={i === collapsed} aria-pressed={i === target} aria-label={t.target + " " + i + ". " + t.amplitude + " " + amplitude.toFixed(3) + ". " + percentage(amplitude ** 2)} onclick={() => choose(i)}>
          <span class="answer-number">{i.toString(2).padStart(Math.log2(n), "0")}</span>
          <span class="amplitude-well" aria-hidden="true"><span class="zero-axis"></span><span class="amplitude-bar" class:negative={amplitude < 0} style:height={Math.abs(amplitude) * 45 + "%"}></span></span>
          <span class="answer-probability">{percentage(amplitude ** 2)}</span>
          {#if i === target}<span class="target-star" aria-hidden="true">✦</span>{/if}
        </button>
      {/each}
    </div>
    <p class="muted small">{t.barHint}</p>
  </section>
  <aside class="lab-side">
    <div class="controls">
      <label class="control-label">{t.size}<select value={n} onchange={(e) => resize(Number(e.currentTarget.value))}>{#each config.sizes as size}<option value={size}>{size}</option>{/each}</select></label>
      <button class="button secondary" onclick={batch}>{t.batch} · {config.sampleSize}</button>
      <p class="readout">{total ? counts[target] + " " + t.successes + " / " + total + " " + t.shots : t.empty}</p>
      <p class="muted small">{t.seriesNote}</p>
    </div>
    <p class="narrator" role="status">{note}</p>
    <div class="insight"><h3>{t.taskTitle}</h3><p>{t.task}</p></div>
    <div class="insight"><h3>{t.whyTitle}</h3><p>{t.why}</p><p>{t.oracle}</p></div>
  </aside>
</div>
<details class="science"><summary>{t.science}</summary><p class="formula">{t.formula}</p><p>{t.assumption}</p><p><a href={GROVER_SOURCE} target="_blank" rel="noreferrer">{t.source} <ArrowIcon /></a></p></details>

<style>
  .bench-top { display: flex; justify-content: space-between; gap: 12px; margin-bottom: 8px; }
  .answers { display: grid; grid-template-columns: repeat(var(--columns), minmax(0, 1fr)); gap: 12px; margin: 24px 0 16px; }
  .answer { position: relative; display: grid; gap: 6px; justify-items: center; padding: 10px 5px; background: var(--paper); border: 1px solid var(--line); min-width: 0; color: var(--ink); }
  .answer[aria-pressed="true"] { background: color-mix(in srgb, var(--purple) 9%, var(--panel)); color: var(--ink); border-color: var(--purple); }
  .answer.measured { box-shadow: inset 0 0 0 2px var(--teal); }
  .answer-number { font: 500 .9rem monospace; }.answer-probability { font-size: .75rem; font-variant-numeric: tabular-nums; }
  .amplitude-well { height: 96px; display: block; position: relative; width: 100%; }
  .zero-axis { position: absolute; top: 50%; left: 10%; right: 10%; height: 1px; background: var(--line); }
  .amplitude-bar { position: absolute; bottom: 50%; width: 35%; left: 32.5%; background: var(--teal); transition: height .25s; border-radius: 2px 2px 0 0; }
  .amplitude-bar.negative { bottom: auto; top: 50%; background: var(--accent); border-radius: 0 0 2px 2px; }
  .answer.target .amplitude-bar { background: var(--purple); }.target-star { position: absolute; right: 6px; top: 6px; color: var(--purple); font-size: .7rem; }
  .result-strip { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 12px; padding: 20px 0; margin-top: 8px; border-top: 1px solid var(--line); }
  .result-strip span { display: block; font-size: .7rem; color: var(--muted); }.result-strip strong { display: block; font-size: 1.6rem; font-weight: 550; font-variant-numeric: tabular-nums; margin-top: 4px; }
  .iteration-actions { margin-top: 1rem; }
  .small-actions { margin-top: 8px; }.small-actions button { font-size: .78rem; }
  .narrator { margin-top: 20px; font-size: .9rem; min-height: 3em; }
  @media (max-width: 560px) {
    .bench-top { flex-wrap: wrap; align-items: center; }
    .answers { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; margin-top: 20px; }
    .answer { grid-template-columns: minmax(0, 1fr) 40px; grid-template-rows: auto auto; justify-items: start; gap: 5px 4px; padding: 12px 8px; min-height: 100px; }
    .answer-number { grid-column: 1; grid-row: 1; align-self: end; font-size: 1rem; }
    .answer-probability { grid-column: 1; grid-row: 2; align-self: start; font-size: .875rem; }
    .amplitude-well { grid-column: 2; grid-row: 1 / 3; height: 76px; }
    .target-star { top: 4px; right: 6px; font-size: .875rem; }
    .result-strip { grid-template-columns: minmax(0, 1fr); gap: 12px; }
    .result-strip > div { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: baseline; gap: 12px; }
    .result-strip span { font-size: .9375rem; }
    .result-strip strong { margin: 0; font-size: 1.25rem; text-align: end; }
    .grover-lab .button { width: 100%; min-height: 48px; padding: .7rem .75rem; font-size: 1rem; white-space: normal; }
    .control-row { display: grid; grid-template-columns: minmax(0, 1fr); align-items: stretch; }
    .small-actions { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .control-label { font-size: 1rem; }
    select { width: 100%; min-width: 0; min-height: 48px; font-size: 1rem; }
    .small, .narrator { font-size: .9375rem; }
    .science summary { min-height: 48px; padding-block: .65rem; font-size: .9375rem; }
  }
  @media (min-width: 740px) and (max-width: 1180px) {
    .bench-top { align-items: baseline; gap: .75rem; }
    .small { font-size: .875rem; line-height: 1.4; }
    .iteration-actions { margin-top: .75rem; }
    .iteration-actions .control-row { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .5rem; }
    .grover-lab .button { min-height: 44px; padding: .6rem .5rem; font-size: .875rem; }
    .answers { gap: 8px; margin: 12px 0; }
    .answer { grid-template-columns: minmax(0, 1fr) 24px; grid-template-rows: auto auto; justify-items: start; gap: 4px; min-height: 74px; padding: 6px; }
    .answer-number { grid-column: 1; grid-row: 1; align-self: end; font-size: .875rem; line-height: 1.2; }
    .answer-probability { grid-column: 1; grid-row: 2; align-self: start; font-size: .875rem; line-height: 1.2; }
    .amplitude-well { grid-column: 2; grid-row: 1 / 3; height: 60px; }
    .target-star { top: 3px; right: 3px; }
    .result-strip { gap: 10px; padding: 8px 0; }
    .result-strip span { font-size: .875rem; line-height: 1.25; }
    .result-strip strong { font-size: 1.25rem; line-height: 1.3; margin-top: 2px; }
    .controls { gap: .65rem; }
    .narrator { margin-top: 0; }
  }
  @media (prefers-reduced-motion: reduce) { .amplitude-bar { transition: none; } }
</style>
