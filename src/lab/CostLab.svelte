<script lang="ts">
  import ArrowIcon from "./ArrowIcon.svelte";
  import { priceText as t } from "../i18n/ru/price";
  import { fmtBytes, fmtCount, fmtDuration } from "../i18n/format";
  import { PRICE_DEMO as config, PRICE_SOURCES, inputBytes, priceSearch } from "../model/price";
  import type { ExecutorId } from "../model/tick";
  let { onDiscover }: { onDiscover?: (id: string) => void } = $props();
  let logSize = $state<number>(config.logSize.initial);
  let logCheck = $state<number>(config.logCheck.initial);
  let logInput = $state<number>(config.logInputMB.initial);
  let confidence = $state<number>(config.confidence.initial);
  let noise = $state<number>(config.errorPerIteration.initial);
  let selected = $state<ExecutorId>("qc");
  const n = $derived(2 ** logSize);
  const bytes = $derived(inputBytes(logInput));
  const rows = $derived(priceSearch({ n, checkTicks: 10 ** logCheck, bytes, confidence, errorPerIteration: noise }));
  const winner = $derived(rows.reduce((a, b) => a.total <= b.total ? a : b));
  const current = $derived(rows.find((r) => r.id === selected)!);
  const maximumLog = $derived(Math.max(...rows.map((r) => Math.log10(r.total))));
  const minimumLog = $derived(Math.min(...rows.map((r) => Math.log10(r.total))) - 1);
  const parts = $derived([{ key: "setup", value: current.setup }, { key: "io", value: current.io }, { key: "compute", value: current.compute }, { key: "readout", value: current.readout }, { key: "verify", value: current.verify }] as const);
  const colors: Record<ExecutorId, string> = { core: "var(--amber)", cores: "var(--accent)", gpu: "var(--blue)", qc: "var(--teal)" };
  // Large ideal searches can round to 1 in floating point; avoid claiming an exact guarantee.
  const percent = (p: number) => p > .99999 ? ">99,999%" : (p * 100).toLocaleString("ru-RU", { maximumFractionDigits: 3 }) + "%";
  function change() { onDiscover?.("price-conditions"); }
  function preset(id: keyof typeof config.presets) { const p = config.presets[id]; logSize = p.logSize; logCheck = p.logCheck; logInput = p.logInputMB; noise = 0; change(); }
  function reset() { logSize = config.logSize.initial; logCheck = config.logCheck.initial; logInput = config.logInputMB.initial; confidence = config.confidence.initial; noise = config.errorPerIteration.initial; }
</script>

<div class="lab-grid cost-lab">
  <section class="bench price-bench" aria-label={t.chart}>
    <p class="eyebrow">{t.label}</p><h2>{t.title}</h2><p class="muted small">{t.selection}</p>
    <div class="race">
      {#each rows as row}
        <button class="lane" class:selected={selected === row.id} class:winner={winner.id === row.id} aria-pressed={selected === row.id} style:--machine={colors[row.id]} onclick={() => (selected = row.id)}>
          <span class="machine-icon" aria-hidden="true">{row.id === "qc" ? "ψ" : row.id === "cores" ? "64" : row.id === "gpu" ? "▦" : "1"}</span>
          <span class="lane-body"><span class="lane-heading"><strong>{t.names[row.id]}</strong><span>{fmtDuration(row.total)}</span></span><span class="time-track"><span style:width={Math.max(3, 100 * (Math.log10(row.total) - minimumLog) / (maximumLog - minimumLog)) + "%"}></span></span></span>
          <span class="winner-mark" aria-label={winner.id === row.id ? t.fastest : undefined}>{#if winner.id === row.id}<ArrowIcon />{/if}</span>
        </button>
      {/each}
    </div>
    <p class="muted small">{t.scale}</p>
    <div class="verdict" role="status"><span>{t.fastest}</span><strong>{t.names[winner.id]}</strong></div>
  </section>
  <aside class="lab-side">
    <div class="controls">
      <p class="eyebrow">{t.presets}</p>
      <div class="preset-list"><button class="button secondary" onclick={() => preset("small")}>{t.small}</button><button class="button secondary" onclick={() => preset("wide")}>{t.wide}</button><button class="button secondary" onclick={() => preset("input")}>{t.data}</button></div>
      <label class="control-label"><span>{t.size}<output>2^{logSize}</output></span><input type="range" aria-label={t.size} min={config.logSize.min} max={config.logSize.max} step="1" bind:value={logSize} oninput={change} /></label>
      <label class="control-label"><span>{t.oracle}<output>{fmtCount(10 ** logCheck)}</output></span><input type="range" aria-label={t.oracle} min={config.logCheck.min} max={config.logCheck.max} step="1" bind:value={logCheck} oninput={change} /></label>
      <label class="control-label"><span>{t.input}<output>{bytes ? fmtBytes(bytes) : t.none}</output></span><input type="range" aria-label={t.input} min={config.logInputMB.min} max={config.logInputMB.max} step="1" bind:value={logInput} oninput={change} /></label>
      <label class="control-label"><span>{t.confidence}<output>{percent(confidence)}</output></span><input type="range" aria-label={t.confidence} min={config.confidence.min} max={config.confidence.max} step={config.confidence.step} bind:value={confidence} oninput={change} /></label>
      <label class="control-label"><span>{t.noise}<output>{(noise * 100).toLocaleString("ru-RU", { maximumFractionDigits: 4 })}%</output></span><input type="range" aria-label={t.noise} min={config.errorPerIteration.min} max={config.errorPerIteration.max} step={config.errorPerIteration.step} bind:value={noise} oninput={change} /></label>
      <button class="button secondary" onclick={reset}>{t.reset}</button>
    </div>
    <p class="verdict-explanation">{winner.id === "qc" ? t.quantumWins : t.classicalWins}</p>
    <div class="insight"><h3>{t.taskTitle}</h3><p>{t.task}</p><p class="muted">{t.qcWarning}</p></div>
  </aside>
</div>
<div class="cost-breakdown">
  <h3>{t.details} · {t.names[selected]}</h3>
  <div class="cost-parts">{#each parts as part}<div><span>{t[part.key]}</span><strong>{fmtDuration(part.value)}</strong></div>{/each}</div>
  <dl><div><dt>{t.attempts}</dt><dd>{fmtCount(current.attempts)}</dd></div><div><dt>{t.success}</dt><dd>{percent(current.success)}</dd></div><div><dt>{t.checks}</dt><dd>{fmtCount(current.checks)}</dd></div></dl>
</div>
<details class="science"><summary>{t.science}</summary><p>{t.condition}</p><p>{t.exact}</p><p>{t.overhead}</p><p>{t.noiseNote}</p><ul>{#each Object.values(PRICE_SOURCES) as url, i}<li><a href={url} target="_blank" rel="noreferrer">{t.sources[i]} <ArrowIcon /></a></li>{/each}</ul></details>

<style>
  h2 { margin-top: 9px !important; }.race { display: grid; gap: 12px; margin: 24px 0 14px; }
  .lane { display: flex; align-items: center; gap: 14px; width: 100%; padding: 14px; text-align: left; background: transparent; border: 1px solid var(--line); color: var(--ink); }
  .lane[aria-pressed="true"] { color: var(--ink); background: color-mix(in srgb, var(--machine) 6%, var(--panel)); border-color: var(--machine); }
  .machine-icon { width: 40px; height: 40px; flex-shrink: 0; display: grid; place-items: center; color: var(--machine); border: 1px solid var(--machine); border-radius: 7px; font: 22px Georgia, serif; }
  .lane-body { display: block; flex: 1; min-width: 0; }.lane-heading { display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; font-size: .79rem; }.lane-heading strong { font-weight: 550; }.lane-heading > span { font-variant-numeric: tabular-nums; }
  .time-track { display: block; height: 8px; background: var(--line); margin-top: 10px; overflow: hidden; border-radius: 2px; }.time-track > span { display: block; height: 100%; background: var(--machine); transition: width .25s; }
  .winner-mark { width: 14px; color: var(--machine); }.verdict { padding: 20px 0; margin-top: 8px; }.verdict > span { color: var(--muted); font-size: .75rem; }.verdict > strong { display: block; font-size: 1.65rem; font-weight: 550; margin: 5px 0 10px; }.verdict-explanation { font-size: .85rem; }
  .cost-breakdown { border-top: 1px solid var(--line); margin-top: 24px; padding-top: 18px; }.cost-parts { display: flex; flex-wrap: wrap; gap: 16px 24px; padding: 16px 0; }.cost-parts span { display: block; color: var(--muted); font-size: .7rem; }.cost-parts strong { font-size: .82rem; font-weight: 500; font-variant-numeric: tabular-nums; }
  dl { margin: 0; display: grid; gap: 6px; font-size: .75rem; }dl > div { display: flex; justify-content: space-between; gap: 12px; }dt { color: var(--muted); }dd { margin: 0; font-variant-numeric: tabular-nums; }.preset-list { display: flex; flex-wrap: wrap; gap: 7px; }.preset-list button { font-size: .75rem; padding: .5rem .65rem; }
  @media (max-width: 560px) {
    .lane { display: grid; grid-template-columns: 40px minmax(0, 1fr) 16px; gap: 10px; padding: 12px; min-height: 72px; }
    .lane-heading { flex-direction: column; align-items: flex-start; gap: 4px; font-size: 1rem; line-height: 1.4; overflow-wrap: anywhere; }
    .lane-heading > span { font-size: .9375rem; }
    .winner-mark { width: 16px; }
    .verdict > span { font-size: .875rem; }
    .verdict > strong { font-size: 1.35rem; }
    .verdict-explanation, .small { font-size: .9375rem; }
    .cost-parts { display: grid; gap: 12px; }
    .cost-parts > div, dl > div { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: baseline; gap: 12px; }
    .cost-parts span, dl { font-size: .875rem; }
    .cost-parts strong, dd { font-size: 1rem; text-align: end; overflow-wrap: anywhere; }
    dl { gap: 12px; }
    .preset-list { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }
    .cost-lab .button { width: 100%; min-height: 48px; padding: .7rem .75rem; font-size: 1rem; white-space: normal; }
    .control-label { min-width: 0; font-size: 1rem; }
    .control-label > span { flex-wrap: wrap; gap: 4px 12px; }
    .control-label output { margin-inline-start: auto; text-align: end; overflow-wrap: anywhere; }
    input[type="range"] { width: 100%; min-width: 0; min-height: 48px; margin: 0; }
    .science summary { min-height: 48px; padding-block: .65rem; font-size: .9375rem; }
  }
  @media (min-width: 740px) and (max-width: 1180px) {
    .race { gap: 10px; margin: 18px 0 12px; }
    .lane { gap: 10px; padding: 10px; min-height: 62px; }
    .lane-heading { gap: 4px 8px; font-size: .875rem; line-height: 1.25; }
    .small, .verdict-explanation { font-size: .875rem; line-height: 1.4; }
    .verdict { padding: 12px 0 0; margin: 0; }
    .verdict > span { font-size: .875rem; }
    .verdict > strong { font-size: 1.35rem; margin: 4px 0 0; }
    .controls { gap: .6rem; }
    .control-label { gap: 4px; font-size: .875rem; }
    .control-label > span { gap: 4px 8px; line-height: 1.35; }
    .preset-list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .5rem; }
    .preset-list .button:last-child { grid-column: 1 / -1; }
    .cost-lab .button { min-height: 44px; padding: .6rem .5rem; font-size: .875rem; }
    .cost-parts { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 12px; }
    .cost-parts span, dl { font-size: .875rem; }
    .cost-parts strong { font-size: 1rem; }
  }
  @media (prefers-reduced-motion: reduce) { .time-track > span { transition: none; } }
</style>
