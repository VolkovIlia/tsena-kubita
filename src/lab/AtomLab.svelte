<script lang="ts">
  import ArrowIcon from "./ArrowIcon.svelte";
  import { atomsRu as t } from "../i18n/ru/atoms";
  import {
    ATOM_SETTINGS, ATOM_SOURCES, RB_APPARATUS, ZERO_ATOM,
    atomProbabilityZero, atomRandom, atomReadoutDistribution, driveAtom, measureAtom,
    type AtomShot, type BlochState, type MeasurementAxis,
  } from "../model/atoms";

  let { onDiscover }: { onDiscover?: (id: string) => void } = $props();
  type Stage = keyof typeof t.atom.stages;
  const stages = Object.keys(t.atom.stages) as Stage[];
  const defaults = ATOM_SETTINGS.pulse;
  const formatter = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 1 });
  const precise = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 3 });
  const fmt = (n: number) => formatter.format(Math.abs(n) < 1e-10 ? 0 : n);
  const pct = (n: number) => `${fmt(n * 100)}${t.common.percent}`;

  let stage = $state<Stage>("trap");
  let atomState = $state<BlochState>({ ...ZERO_ATOM });
  let alive = $state(true);
  let rabiKhz = $state(defaults.rabiHz / 1000);
  let durationUs = $state(defaults.durationUs);
  let phaseDeg = $state(0);
  let detuningKhz = $state(0);
  let basis = $state<MeasurementAxis>("z");
  let lossPercent = $state(defaults.lossDefault * 100);
  let flipPercent = $state(defaults.readoutFlipDefault * 100);
  let last = $state<AtomShot | null>(null);
  let counts = $state({ zero: 0, one: 0, lost: 0 });
  let status = $state<string>(t.atom.ready);
  let pulseIndex = $state(0);
  let readIndex = $state(0);
  let random = atomRandom(defaults.seed);
  const found = new Set<string>();

  const pulse = $derived({
    rabiHz: rabiKhz * 1000,
    detuningHz: detuningKhz * 1000,
    seconds: durationUs * 1e-6,
    phaseRad: phaseDeg * Math.PI / 180,
  });
  const recipe = $derived(driveAtom(ZERO_ATOM, pulse));
  const distribution = $derived(atomReadoutDistribution(recipe, basis, lossPercent / 100, flipPercent / 100));
  const p0 = $derived(atomProbabilityZero(atomState));
  const total = $derived(counts.zero + counts.one + counts.lost);
  const arrow = $derived({ x: 320 + atomState.x * 47 + atomState.y * 19, y: 247 - atomState.z * 50 + atomState.y * 12 });

  function discover(id: string) {
    if (!found.has(id)) { found.add(id); onDiscover?.(id); }
  }
  function clearSeries() { counts = { zero: 0, one: 0, lost: 0 }; }
  function chooseStage(next: Stage) { stage = next; }
  function prepare(bit: 0 | 1 = 0) {
    atomState = { x: 0, y: 0, z: bit === 0 ? 1 : -1 };
    alive = true;
    last = null;
    clearSeries();
    status = bit === 0 ? t.atom.preparedZero : t.atom.preparedOne;
    discover("atom-levels");
  }
  function applyPulse() {
    const reloaded = !alive;
    atomState = driveAtom(alive ? atomState : ZERO_ATOM, pulse);
    alive = true;
    last = null;
    clearSeries();
    pulseIndex++;
    stage = "pulse";
    status = reloaded ? t.atom.pulseReloaded : t.atom.pulseApplied;
    discover("atom-pulse");
  }
  function preset(kind: "half" | "invert" | "phase") {
    rabiKhz = defaults.rabiHz / 1000;
    durationUs = kind === "invert" ? 1e6 / (2 * defaults.rabiHz) : 1e6 / (4 * defaults.rabiHz);
    phaseDeg = kind === "phase" ? 90 : 0;
    detuningKhz = 0;
    if (kind === "phase") basis = "x";
    else basis = "z";
    atomState = { ...ZERO_ATOM };
    alive = true;
    applyPulse();
  }
  function acceptShot(shot: AtomShot) {
    last = shot;
    alive = shot.state !== null;
    if (shot.state) atomState = shot.state;
    readIndex++;
  }
  function measureCurrent() {
    if (!alive) { atomState = { ...ZERO_ATOM }; alive = true; }
    clearSeries();
    const shot = measureAtom(atomState, basis, lossPercent / 100, flipPercent / 100, random);
    acceptShot(shot);
    stage = "readout";
    status = shot.recorded === "lost" ? t.atom.measuredLost : shot.recorded === 0 ? t.atom.measuredZero : t.atom.measuredOne;
    discover("atom-readout");
    if (shot.recorded === "lost") discover("atom-loss");
  }
  function measureBatch() {
    const next = { zero: 0, one: 0, lost: 0 };
    let shot: AtomShot | null = null;
    for (let i = 0; i < defaults.batchShots; i++) {
      shot = measureAtom(recipe, basis, lossPercent / 100, flipPercent / 100, random);
      if (shot.recorded === "lost") next.lost++;
      else if (shot.recorded === 0) next.zero++;
      else next.one++;
    }
    counts = next;
    acceptShot(shot!);
    stage = "readout";
    status = t.atom.batchDone(fmt(defaults.batchShots));
    discover("atom-readout");
    if (next.lost > 0) discover("atom-loss");
  }
  function reset() {
    rabiKhz = defaults.rabiHz / 1000;
    durationUs = defaults.durationUs;
    phaseDeg = 0;
    detuningKhz = 0;
    basis = "z";
    lossPercent = defaults.lossDefault * 100;
    flipPercent = defaults.readoutFlipDefault * 100;
    random = atomRandom(defaults.seed);
    prepare();
    stage = "trap";
  }
  function keyboard(event: KeyboardEvent, action: () => void) {
    if (event.key === "Enter" || event.key === " ") { event.preventDefault(); action(); }
  }
  const sources = [ATOM_SOURCES.steckRb, ATOM_SOURCES.rbProcessor, ATOM_SOURCES.dipoleTraps];
</script>

<div class="lab-grid atom-lab">
  <section class="bench" aria-label={t.atom.title}>
    <div class="bench-top"><span class="eyebrow">⁸⁷Rb</span><span class="apparatus-note">{t.atom.modelLabel}</span></div>
    <nav class="stage-tabs" aria-label={t.atom.stagesLabel}>
      {#each stages as part, index}
        <button class:chosen={stage === part} aria-pressed={stage === part} onclick={() => chooseStage(part)}>
          <span>{String(index + 1).padStart(2, "0")}</span>{t.atom.stages[part].title}
        </button>
      {/each}
    </nav>

    <svg class="atom-apparatus" viewBox="0 0 720 380" role="group" aria-label={t.atom.svgLabel}>
      <defs>
        <linearGradient id="atom-trap-beam" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="var(--teal)" stop-opacity=".04" />
          <stop offset=".5" stop-color="var(--teal)" stop-opacity=".18" />
          <stop offset="1" stop-color="var(--teal)" stop-opacity=".03" />
        </linearGradient>
        <radialGradient id="atom-core-glow">
          <stop offset="0" stop-color="var(--amber)" stop-opacity=".28" />
          <stop offset="1" stop-color="var(--amber)" stop-opacity="0" />
        </radialGradient>
      </defs>
      <path class="construction" d="M30 310H690 M320 28V338 M478 62V320" />
      <path class="transport" d="M103 234H251" />
      <g class:focused={stage === "source"} class="source interact" role="button" tabindex="0" aria-label={t.common.prepareZero}
        onclick={() => { prepare(); stage = "source"; }} onkeydown={(e) => keyboard(e, () => { prepare(); stage = "source"; })}>
        <rect x="34" y="202" width="74" height="65" rx="8" />
        <path d="M46 216H96 M46 226H96 M46 236H84" />
        <circle cx="93" cy="252" r="3" />
        <text class="caption" x="72" y="291" text-anchor="middle">{t.atom.sourceNode}</text>
      </g>
      <g class:focused={stage === "cooling"} class="cooling">
        <path d="M163 187L187 211 M187 187L163 211 M163 255L187 279 M187 255L163 279" />
        <path d="M149 226H199 M175 214V250" />
        <text class="caption" x="175" y="309" text-anchor="middle">{t.atom.coolNode}</text>
      </g>
      <g class:focused={stage === "trap"}>
        <path class="trap-beam" d="M260 87Q290 204 317 234Q290 269 260 332H380Q350 269 323 234Q350 204 380 87Z" />
        <ellipse class="trap-lens" cx="320" cy="87" rx="64" ry="13" />
        <path class="trap-potential" d="M260 254Q320 345 380 254" />
        <text class="caption" x="320" y="60" text-anchor="middle">{t.atom.trapNode}</text>
        {#if alive}
          <circle cx="320" cy="234" r="46" fill="url(#atom-core-glow)" />
          <circle class="atom-core" cx="320" cy="234" r="10" />
          <circle class="atom-ring" cx="320" cy="234" r="18" />
        {:else}
          <circle class="empty-trap" cx="320" cy="234" r="17" />
          <path class="empty-cross" d="M310 224L330 244M330 224L310 244" />
        {/if}
        <text class="atom-label" x="320" y="364" text-anchor="middle">{alive ? t.atom.atomNode : t.atom.absent}</text>
      </g>
      <g class="pulse-control interact" class:focused={stage === "pulse"} role="button" tabindex="0" aria-label={t.atom.apply}
        onclick={applyPulse} onkeydown={(e) => keyboard(e, applyPulse)}>
        <rect x="168" y="89" width="91" height="58" rx="9" />
        <path d="M180 119Q187 97 195 119T210 119T225 119T240 119" />
        <text class="caption" x="214" y="170" text-anchor="middle">{t.atom.pulseNode}</text>
        <path class="pulse-wire" d="M259 117Q296 115 320 198" />
      </g>
      {#key pulseIndex}
        {#if pulseIndex > 0}<circle class="pulse-flash" cx="320" cy="234" r="19" />{/if}
      {/key}
      <path class="magnifier" d="M343 220L478 138M343 249L478 283" />
      <g class="levels" class:focused={stage === "levels"}>
        <text class="caption" x="585" y="76" text-anchor="middle">{t.atom.levelCaption}</text>
        <g class="interact level-one" role="button" tabindex="0" aria-label={t.common.prepareOne}
          onclick={() => { prepare(1); stage = "levels"; }} onkeydown={(e) => keyboard(e, () => { prepare(1); stage = "levels"; })}>
          <rect class="level-hit" x="488" y="99" width="196" height="68" rx="8" />
          <text x="494" y="121">{t.atom.oneLevel}</text>
          <line x1="491" x2="679" y1="146" y2="146" />
          <circle cx="596" cy="146" r={alive ? 4 + 12 * Math.sqrt(1 - p0) : 4} opacity={alive ? .2 + .8 * (1 - p0) : .15} />
          <text class="population" x="684" y="177" text-anchor="end">{alive ? pct(1 - p0) : "—"}</text>
        </g>
        <g class="interact level-zero" role="button" tabindex="0" aria-label={t.common.prepareZero}
          onclick={() => { prepare(); stage = "levels"; }} onkeydown={(e) => keyboard(e, () => { prepare(); stage = "levels"; })}>
          <rect class="level-hit" x="488" y="218" width="196" height="68" rx="8" />
          <text x="494" y="240">{t.atom.zeroLevel}</text>
          <line x1="491" x2="679" y1="265" y2="265" />
          <circle cx="596" cy="265" r={alive ? 4 + 12 * Math.sqrt(p0) : 4} opacity={alive ? .2 + .8 * p0 : .15} />
          <text class="population" x="684" y="299" text-anchor="end">{alive ? pct(p0) : "—"}</text>
        </g>
        <path class="energy-gap" d="M515 162V248M510 168L515 162L520 168M510 242L515 248L520 242" />
        <text class="frequency" x="537" y="208">{precise.format(RB_APPARATUS.hyperfineFrequencyHz.value / 1e9)} {t.common.ghz}</text>
      </g>
      <g class="sensor interact" class:focused={stage === "readout"} role="button" tabindex="0" aria-label={alive ? t.atom.measure : t.atom.reloadMeasure}
        onclick={measureCurrent} onkeydown={(e) => keyboard(e, measureCurrent)}>
        <rect x="405" y="301" width="71" height="51" rx="8" />
        <path d="M415 314L424 326L415 338M431 314L440 326L431 338" />
        <circle cx="459" cy="326" r="4" />
      </g>
      <path class="sensor-wire" d="M338 247Q390 263 405 323" />
      {#key readIndex}{#if readIndex > 0}<circle class="read-flash" cx="459" cy="326" r="12" />{/if}{/key}
    </svg>

    <div class="stage-explanation" aria-live="polite"><strong>{t.atom.stages[stage].title}</strong><p>{t.atom.stages[stage].body}</p></div>
    <div class="control-row main-actions">
      <button class="button primary" onclick={applyPulse}>{t.atom.apply}<span aria-hidden="true"> <ArrowIcon /></span></button>
      <button class="button secondary" onclick={measureCurrent}>{alive ? t.atom.measure : t.atom.reloadMeasure}</button>
      <button class="button secondary" onclick={() => prepare()}>{t.atom.prepare}</button>
    </div>
    <p class="status" role="status">{status}</p>

    <div class="state-strip">
      <section class="live-state" aria-label={t.atom.current}>
        <div class="state-title"><span>{t.atom.current}</span><strong>{alive ? "⁸⁷Rb" : "∅"}</strong></div>
        {#if alive}
          <svg class="bloch-mini" viewBox="250 182 140 130" aria-label={t.atom.vector} role="img">
            <circle class="bloch-outline" cx="320" cy="247" r="50" />
            <ellipse class="bloch-outline" cx="320" cy="247" rx="50" ry="15" />
            <path class="bloch-axes" d="M265 247H375M320 190V303M292 230L348 264" />
            <line class="bloch-vector" x1="320" y1="247" x2={arrow.x} y2={arrow.y} />
            <circle class="bloch-point" cx={arrow.x} cy={arrow.y} r="4" />
          </svg>
          <div class="coordinates readout">x {fmt(atomState.x)}<span>y {fmt(atomState.y)}</span>z {fmt(atomState.z)}</div>
        {:else}<p class="absent-note">{t.atom.noAtomHint}</p>{/if}
        <p class="microcopy">{t.atom.vectorHint}</p>
      </section>
      <section class="recipe-preview" aria-label={t.atom.recipe}>
        <div class="state-title"><span>{t.atom.recipe}</span></div>
        <p class="microcopy">{t.atom.expected}</p>
        {#each [{ key: "zero", label: t.common.zero, color: "var(--teal)" }, { key: "one", label: t.common.one, color: "var(--purple)" }, { key: "lost", label: t.common.lost, color: "var(--muted)" }] as outcome}
          {@const p = distribution[outcome.key as keyof typeof distribution]}
          <div class="probability-row" style:--outcome={outcome.color}><span>{outcome.label}</span><div class="probability-track"><i style:width={`${p * 100}%`}></i></div><output>{pct(p)}</output></div>
        {/each}
        <p class="microcopy">{t.atom.previewHint}</p>
      </section>
    </div>

    <section class="series">
      <div class="series-heading"><h3>{t.atom.countsTitle}</h3><span>{total > 0 ? fmt(total) : "—"}</span></div>
      <div class="series-counts readout">
        <div><span>{t.common.zero}</span><strong>{fmt(counts.zero)}</strong></div>
        <div><span>{t.common.one}</span><strong>{fmt(counts.one)}</strong></div>
        <div><span>{t.common.lost}</span><strong>{fmt(counts.lost)}</strong></div>
      </div>
      <button class="button secondary batch-button" onclick={measureBatch}>{t.atom.batch(fmt(defaults.batchShots))}</button>
      <p class="microcopy">{t.atom.batchHint}</p>
      {#if last}
        <div class="last-record"><span>{t.atom.recordedResult} <strong>{last.recorded === "lost" ? t.common.lost : last.recorded}</strong></span><span>{t.atom.physicalResult} <strong>{last.physical ?? "—"}</strong></span></div>
        {#if last.physical !== null && last.recorded !== last.physical}<p class="record-warning">{t.atom.recordMismatch}</p>{/if}
      {/if}
    </section>

    <details class="science">
      <summary>{t.common.scientific}</summary>
      <p class="formula">{t.atom.equation}</p>
      <p>{t.atom.exactScope}</p><p>{t.atom.readoutScope}</p><p>{t.atom.apparatusScope}</p>
      <p>{t.atom.frequencyCaption}: {precise.format(RB_APPARATUS.hyperfineFrequencyHz.value / 1e9)} {t.common.ghz}. {t.atom.frequencyHint}</p>
      <h3>{t.common.sources}</h3>
      <ul>{#each sources as source}<li><a href={source.url} target="_blank" rel="noreferrer">{source.title}</a></li>{/each}</ul>
    </details>
  </section>

  <aside class="lab-side">
    <section class="controls">
      <div><h2>{t.atom.program}</h2><p class="microcopy">{t.atom.previewHint}</p></div>
      <label class="control-label"><span>{t.atom.rabi}<output>{fmt(rabiKhz)} {t.common.khz}</output></span><input type="range" aria-label={t.atom.rabi} min="0" max={defaults.rabiMaxHz / 1000} step="1" bind:value={rabiKhz} oninput={clearSeries} /></label>
      <label class="control-label"><span>{t.atom.duration}<output>{fmt(durationUs)} {t.common.microseconds}</output></span><input type="range" aria-label={t.atom.duration} min="0" max={defaults.durationMaxUs} step=".5" bind:value={durationUs} oninput={clearSeries} /></label>
      <label class="control-label"><span>{t.atom.pulsePhase}<output>{fmt(phaseDeg)}{t.common.degrees}</output></span><input type="range" aria-label={t.atom.pulsePhase} min="-180" max="180" step="1" bind:value={phaseDeg} oninput={clearSeries} /></label>
      <label class="control-label"><span>{t.atom.detuning}<output>{fmt(detuningKhz)} {t.common.khz}</output></span><input type="range" aria-label={t.atom.detuning} min={-defaults.detuningMaxHz / 1000} max={defaults.detuningMaxHz / 1000} step="1" bind:value={detuningKhz} oninput={clearSeries} /></label>
      <div class="pulse-angle"><span>{t.atom.pulseArea}</span><strong>{fmt(rabiKhz * durationUs * .36)}{t.common.degrees}</strong></div>
      <div class="presets">
        <button class="button secondary" onclick={() => preset("half")}>{t.atom.half}<span>π/2</span></button>
        <button class="button secondary" onclick={() => preset("invert")}>{t.atom.invert}<span>π</span></button>
        <button class="button secondary" onclick={() => preset("phase")}>{t.atom.phasePreset}<span>φ</span></button>
      </div>
    </section>
    <section class="controls read-controls">
      <h2>{t.atom.basis}</h2>
      <div class="basis-buttons">
        <button class="button secondary" class:active={basis === "z"} aria-pressed={basis === "z"} onclick={() => { basis = "z"; clearSeries(); }}>{t.atom.basisZ}</button>
        <button class="button secondary" class:active={basis === "x"} aria-pressed={basis === "x"} onclick={() => { basis = "x"; clearSeries(); }}>{t.atom.basisX}</button>
      </div>
      {#if basis === "x"}<p class="microcopy">{t.atom.basisXHint}</p>{/if}
      <h3>{t.atom.noiseTitle}</h3>
      <label class="control-label"><span>{t.atom.loss}<output>{fmt(lossPercent)}{t.common.percent}</output></span><input type="range" aria-label={t.atom.loss} min="0" max={defaults.lossMax * 100} step="1" bind:value={lossPercent} oninput={clearSeries} /></label>
      <label class="control-label"><span>{t.atom.flip}<output>{fmt(flipPercent)}{t.common.percent}</output></span><input type="range" aria-label={t.atom.flip} min="0" max={defaults.readoutFlipMax * 100} step="1" bind:value={flipPercent} oninput={clearSeries} /></label>
      <p class="microcopy">{t.atom.noiseHint}</p>
      <button class="button secondary" onclick={reset}>{t.common.reset}</button>
    </section>
  </aside>
</div>

<style>
  .bench-top { display:flex; justify-content:space-between; align-items:center; gap:14px; margin-bottom:18px; }
  .bench-top .eyebrow { color:var(--amber); font-size:1.05rem; letter-spacing:0; }
  .apparatus-note { font-size:.69rem; color:var(--muted); text-align:right; }
  .stage-tabs { display:flex; gap:4px; padding-bottom:12px; border-bottom:1px solid var(--line); overflow-x:auto; }
  .stage-tabs button { flex:1; min-height:46px; padding:6px; border:0; border-radius:5px; background:transparent; color:var(--muted); font:inherit; font-size:.65rem; cursor:pointer; }
  .stage-tabs button span { display:block; font-family:monospace; font-size:.65rem; opacity:.65; margin-bottom:2px; }
  .stage-tabs button.chosen { background:var(--paper); color:var(--teal); box-shadow:inset 0 -2px var(--teal); }
  .atom-apparatus { width:100%; display:block; overflow:visible; margin:15px 0 8px; color:var(--ink); }
  .atom-apparatus text { font-size:15px; }
  .atom-apparatus .caption { font-size:12px; fill:var(--muted); }
  .construction { fill:none; stroke:var(--line); stroke-width:1; stroke-dasharray:3 7; }
  .transport,.magnifier,.sensor-wire { stroke:var(--line); fill:none; stroke-width:1.5; }
  .transport { stroke-dasharray:3 5; }
  .source rect,.pulse-control rect,.sensor rect { fill:var(--paper); stroke:var(--line); stroke-width:1.5; }
  .source path,.source circle { fill:none; stroke:var(--ink); stroke-width:1.7; }
  .cooling { fill:none; stroke:var(--blue); stroke-width:2; }
  .trap-beam { fill:url(#atom-trap-beam); }
  .trap-lens { fill:var(--panel); stroke:var(--teal); stroke-width:2; }
  .trap-potential { fill:none; stroke:var(--teal); stroke-width:1.5; }
  .atom-core { fill:var(--amber); stroke:var(--paper); stroke-width:3; }
  .atom-ring { fill:none; stroke:var(--amber); stroke-width:1; opacity:.6; }
  .empty-trap { fill:none; stroke:var(--muted); stroke-dasharray:3 4; }
  .empty-cross { fill:none; stroke:var(--muted); stroke-width:1.5; }
  .atom-label { fill:var(--muted); font-size:14px; }
  .pulse-control path { fill:none; stroke:var(--purple); stroke-width:2; }
  .pulse-control .pulse-wire { stroke-width:1.2; stroke-dasharray:4 4; }
  .pulse-control rect { stroke:var(--purple); }
  .interact { cursor:pointer; outline:none; }
  .interact:focus-visible > rect,.interact:hover > rect { stroke:var(--teal); stroke-width:3; }
  .focused > rect,.focused .trap-lens { stroke-width:3; }
  .levels text { font-size:16px; }
  .levels line { stroke-width:2; }
  .level-zero line,.level-zero circle { stroke:var(--teal); fill:var(--teal); }
  .level-one line,.level-one circle { stroke:var(--purple); fill:var(--purple); }
  .levels .level-hit { fill:transparent; stroke:transparent; }
  .levels .population { font-size:14px; fill:var(--muted); }
  .levels .frequency { font-size:18px; fill:var(--muted); }
  .energy-gap { fill:none; stroke:var(--line); stroke-width:1.5; }
  .sensor path,.sensor circle { fill:none; stroke:var(--teal); stroke-width:2; }
  .pulse-flash,.read-flash { fill:none; stroke:var(--purple); stroke-width:3; transform-origin:320px 234px; animation:pulse .6s ease-out both; }
  .read-flash { stroke:var(--teal); transform-origin:459px 326px; }
  @keyframes pulse { from { opacity:.9; transform:scale(.7); } to { opacity:0; transform:scale(3.2); } }
  .stage-explanation { min-height:96px; padding:13px 15px; background:var(--paper); border-radius:7px; font-size:.81rem; }
  .stage-explanation strong { font-weight:550; color:var(--teal); }
  .stage-explanation p { margin:5px 0 0; line-height:1.65; color:var(--muted); }
  .main-actions { margin-top:18px; gap:7px; }
  .main-actions .button { font-size:.74rem; padding:.6rem .8rem; }
  .status { min-height:3.5em; margin:12px 0 19px; font-size:.75rem; line-height:1.65; color:var(--muted); }
  .state-strip { display:grid; grid-template-columns:.85fr 1.15fr; border-block:1px solid var(--line); }
  .live-state,.recipe-preview { padding:17px 0; min-width:0; }
  .live-state { padding-right:18px; border-right:1px solid var(--line); }
  .recipe-preview { padding-left:18px; }
  .state-title { display:flex; justify-content:space-between; gap:10px; align-items:center; font-size:.75rem; font-weight:500; }
  .state-title strong { color:var(--amber); font-weight:500; }
  .bloch-mini { display:block; width:115px; height:106px; margin:6px auto 0; color:var(--ink); }
  .bloch-outline { fill:none; stroke:var(--line); stroke-width:1; }
  .bloch-axes { stroke:var(--line); stroke-width:.8; }
  .bloch-vector { stroke:var(--amber); stroke-width:2.5; }
  .bloch-point { fill:var(--amber); }
  .coordinates { display:flex; justify-content:space-between; gap:6px; font-family:monospace; font-size:.72rem; }
  .microcopy { font-size:.72rem !important; color:var(--muted); line-height:1.65; margin:9px 0 0; }
  .probability-row { display:grid; grid-template-columns:46px minmax(0,1fr) 48px; align-items:center; gap:8px; margin:16px 0; font-size:.72rem; }
  .probability-row output { text-align:right; font-variant-numeric:tabular-nums; }
  .probability-track { height:7px; background:var(--line); border-radius:6px; overflow:hidden; }
  .probability-track i { display:block; height:100%; background:var(--outcome); border-radius:6px; transition:width .15s ease; }
  .absent-note { min-height:100px; color:var(--muted); font-size:.8rem; padding-top:20px; }
  .series { padding-top:22px; }
  .series-heading { display:flex; justify-content:space-between; align-items:center; color:var(--muted); font-size:.8rem; }
  .series-heading h3 { margin:0; font-size:.9rem; color:var(--ink); }
  .series-counts { display:grid; grid-template-columns:repeat(3,1fr); gap:12px; margin:12px 0 16px; }
  .series-counts div { border-left:2px solid var(--teal); padding-left:12px; }
  .series-counts div:nth-child(2) { border-color:var(--purple); }
  .series-counts div:nth-child(3) { border-color:var(--muted); }
  .series-counts span { display:block; color:var(--muted); font-size:.68rem; }
  .series-counts strong { display:block; margin-top:2px; font-size:1.65rem; font-weight:450; }
  .batch-button { width:100%; font-size:.8rem; }
  .last-record { display:flex; justify-content:space-between; gap:10px; margin-top:16px; padding-top:12px; border-top:1px dashed var(--line); font-size:.7rem; color:var(--muted); }
  .last-record strong { display:block; margin-top:4px; color:var(--ink); font-size:1rem; font-weight:500; }
  .record-warning { color:var(--amber); font-size:.75rem; margin-top:10px; }
  .pulse-angle { display:flex; justify-content:space-between; font-size:.75rem; color:var(--muted); padding:10px 0; border-block:1px solid var(--line); }
  .pulse-angle strong { color:var(--ink); font-weight:500; font-variant-numeric:tabular-nums; }
  .presets { display:grid; gap:7px; }
  .presets button { justify-content:space-between; text-align:left; font-size:.76rem; }
  .presets button span { color:var(--purple); font-family:Georgia,serif; font-size:1.2rem; }
  .read-controls { border-top:1px solid var(--line); padding-top:20px; }
  .read-controls h2,.read-controls h3 { margin-bottom:0; }
  .basis-buttons { display:grid; gap:6px; }
  .basis-buttons button { font-size:.76rem; }
  .basis-buttons .active { border-color:var(--teal); color:var(--teal); background:var(--panel); }
  .science h3 { margin:18px 0 12px; }
  @media (max-width:540px) {
    .bench-top { margin-bottom:13px; }.apparatus-note { font-size:.63rem; }
    .stage-tabs { gap:2px; }.stage-tabs button { padding:5px 3px; flex:none; min-width:62px; }
    .atom-apparatus { margin:14px -5px 8px; width:calc(100% + 10px); max-width:none; }
    .stage-explanation { min-height:unset; font-size:.78rem; padding:12px; }
    .main-actions .button { flex-basis:100%; }
    .state-strip { grid-template-columns:1fr; }.live-state { border-right:0; padding-right:0; }.recipe-preview { padding-left:0; border-top:1px solid var(--line); }
    .live-state .microcopy { max-width:260px; margin-inline:auto; }.coordinates { max-width:220px; margin:auto; }
    .status { min-height:0; }.last-record { font-size:.68rem; }
  }
  @media (prefers-reduced-motion:reduce) { .pulse-flash,.read-flash { animation:none; opacity:0; }.probability-track i { transition:none; } }
</style>
