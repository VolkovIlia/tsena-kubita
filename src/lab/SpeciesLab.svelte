<script lang="ts">
  import ArrowIcon from "./ArrowIcon.svelte";
  import { onDestroy } from "svelte";
  import { atomsRu as t } from "../i18n/ru/atoms";
  import {
    ATOMS, ATOM_SETTINGS, ATOM_SOURCES, REFERENCE_TRAP_CURVATURE,
    atomById, atomRandom, countRamseyShots, harmonicMotion,
    magneticRamsey, ramseyProbability, recoilVelocity, thermalVelocitySigma,
    type AtomicSpecies, type RamseyResult, type SpeciesId,
  } from "../model/atoms";

  let { onDiscover }: { onDiscover?: (id: string) => void } = $props();
  type Mode = keyof typeof t.arena.modes;
  const modes = Object.keys(t.arena.modes) as Mode[];
  const colors: Record<SpeciesId, string> = { na23: "var(--amber)", rb87: "var(--teal)", cs133: "var(--purple)", yb171: "var(--blue)" };
  const formatter = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 1 });
  const detailed = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 3 });
  const fmt = (n: number) => formatter.format(Math.abs(n) < 1e-8 ? 0 : n);
  const pct = (n: number) => `${fmt(n * 100)}${t.common.percent}`;
  const found = new Set<string>();
  const recoilAtoms = ATOMS.filter((atom) => atom.d2WavelengthNm !== null);
  const dataSources = [ATOM_SOURCES.steckNa, ATOM_SOURCES.steckRb, ATOM_SOURCES.steckCs, ATOM_SOURCES.ybData];

  let mode = $state<Mode>("recoil");
  let selected = $state<SpeciesId>("rb87");
  let temperatureMicroK = $state(ATOM_SETTINGS.recoil.temperatureMicroK);
  let absorbed = $state(false);
  let photonIndex = $state(0);
  let biasGauss = $state(ATOM_SETTINGS.ramsey.biasGauss);
  let sigmaMilliGauss = $state(ATOM_SETTINGS.ramsey.sigmaMilliGauss);
  let timeMs = $state(ATOM_SETTINGS.ramsey.timeMs);
  let phaseDeg = $state(0);
  let samples = $state<Partial<Record<SpeciesId, { zero: number; one: number }>>>({});
  let curvatureScale = $state(1);
  let trapTimeUs = $state(ATOM_SETTINGS.trap.timeUs);
  let animating = $state(false);
  let frame = 0;
  let random = atomRandom(ATOM_SETTINGS.ramsey.seed);

  const selectedAtom = $derived(atomById(selected));
  const selectedText = $derived(t.species[selected]);
  const results = $derived(ATOMS.map((atom) => ({
    atom,
    result: magneticRamsey(atom, {
      biasGauss, sigmaGauss: sigmaMilliGauss / 1000, seconds: timeMs / 1000,
      analyzerPhaseRad: phaseDeg * Math.PI / 180,
    }),
  })));
  const leading = $derived([...results].sort((a, b) => b.result.contrast - a.result.contrast)[0]);
  const noiseless = $derived(timeMs === 0 || sigmaMilliGauss === 0);
  const velocityLimit = $derived(Math.max(...recoilAtoms.map((atom) => 3.2 * thermalVelocitySigma(atom, temperatureMicroK * 1e-6) + recoilVelocity(atom)!)));
  const curvature = $derived(REFERENCE_TRAP_CURVATURE * curvatureScale);
  const trapPositions = $derived(ATOMS.map((atom) => ({ atom, ...harmonicMotion(atom, curvature, trapTimeUs * 1e-6, ATOM_SETTINGS.trap.initialDisplacementM) })));

  function discover(id: string) { if (!found.has(id)) { found.add(id); onDiscover?.(id); } }
  function clearSamples() { samples = {}; }
  function stopMotion() { if (frame) cancelAnimationFrame(frame); frame = 0; animating = false; }
  function changeMode(next: Mode) { stopMotion(); mode = next; }
  function sendPhotons() { absorbed = true; photonIndex++; discover("species-recoil"); }
  function ramseyPreset(kind: "small" | "large" | "zero" | "quiet") {
    if (kind === "quiet") sigmaMilliGauss = 0;
    else {
      biasGauss = kind === "small" ? ATOM_SETTINGS.ramsey.biasGauss : kind === "large" ? ATOM_SETTINGS.ramsey.biasHighGauss : 0;
      sigmaMilliGauss = ATOM_SETTINGS.ramsey.sigmaMilliGauss;
      timeMs = ATOM_SETTINGS.ramsey.timeMs;
    }
    clearSamples();
    discover("species-ramsey");
  }
  function sample() {
    const next: Partial<Record<SpeciesId, { zero: number; one: number }>> = {};
    for (const { atom, result } of results) next[atom.id] = countRamseyShots(result.probabilityZero, ATOM_SETTINGS.ramsey.shots, random);
    samples = next;
    discover("species-ramsey");
  }
  function moveTime() { stopMotion(); discover("species-motion"); }
  function animateMotion() {
    if (animating) { stopMotion(); return; }
    discover("species-motion");
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      trapTimeUs = (trapTimeUs + ATOM_SETTINGS.trap.timeMaxUs / 4) % ATOM_SETTINGS.trap.timeMaxUs;
      return;
    }
    animating = true;
    trapTimeUs = 0;
    const start = performance.now();
    const duration = 4200;
    const advance = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      trapTimeUs = progress * ATOM_SETTINGS.trap.timeMaxUs;
      if (progress < 1 && animating) frame = requestAnimationFrame(advance);
      else { animating = false; frame = 0; }
    };
    frame = requestAnimationFrame(advance);
  }
  onDestroy(stopMotion);

  function gaussianPath(atom: AtomicSpecies, after: boolean, rowY: number): string {
    const sigma = thermalVelocitySigma(atom, temperatureMicroK * 1e-6);
    const mean = after && absorbed ? recoilVelocity(atom)! : 0;
    const points = Array.from({ length: 141 }, (_, index) => {
      const velocity = (index / 140 * 2 - 1) * velocityLimit;
      const height = Math.exp(-0.5 * ((velocity - mean) / sigma) ** 2);
      return `${index === 0 ? "M" : "L"}${210 + index / 140 * 330},${rowY - 43 * height}`;
    });
    return points.join(" ");
  }
  function fringePath(result: RamseyResult, rowY: number): string {
    return Array.from({ length: 121 }, (_, index) => {
      const p = ramseyProbability(result, (index / 120 * 2 - 1) * Math.PI);
      return `${index === 0 ? "M" : "L"}${155 + index / 120 * 365},${rowY + 28 - 56 * p}`;
    }).join(" ");
  }
  function motionPath(atom: AtomicSpecies, rowY: number): string {
    return Array.from({ length: 201 }, (_, index) => {
      const sample = harmonicMotion(atom, curvature, index / 200 * ATOM_SETTINGS.trap.timeMaxUs * 1e-6, ATOM_SETTINGS.trap.initialDisplacementM);
      return `${index === 0 ? "M" : "L"}${330 + index / 200 * 270},${rowY - sample.xM / ATOM_SETTINGS.trap.initialDisplacementM * 26}`;
    }).join(" ");
  }
  function reset() {
    stopMotion();
    temperatureMicroK = ATOM_SETTINGS.recoil.temperatureMicroK;
    absorbed = false;
    biasGauss = ATOM_SETTINGS.ramsey.biasGauss;
    sigmaMilliGauss = ATOM_SETTINGS.ramsey.sigmaMilliGauss;
    timeMs = ATOM_SETTINGS.ramsey.timeMs;
    phaseDeg = 0;
    curvatureScale = 1;
    trapTimeUs = ATOM_SETTINGS.trap.timeUs;
    clearSamples();
    random = atomRandom(ATOM_SETTINGS.ramsey.seed);
  }
</script>

<div class="species-lab">
  <nav class="mode-tabs" aria-label={t.arena.modesLabel}>
    {#each modes as next, i}
      <button class:chosen={mode === next} aria-pressed={mode === next} onclick={() => changeMode(next)}><span>0{i + 1}</span>{t.arena.modes[next]}<span class="mode-symbol" aria-hidden="true">{#if next === "recoil"}<ArrowIcon />{:else}{next === "ramsey" ? "φ" : "∿"}{/if}</span></button>
    {/each}
  </nav>

  <div class="lab-grid">
    <section class="bench">
      <div class="bench-heading"><span class="eyebrow">{t.arena.condition}</span><span class="model-tag">{t.common.model}</span></div>
      <h2>{mode === "recoil" ? t.arena.recoilQuestion : mode === "ramsey" ? t.arena.ramseyQuestion : t.arena.trapQuestion}</h2>

      {#if mode === "recoil"}
        <p class="intro">{t.arena.recoilIntro}</p>
        <svg class="experiment recoil" viewBox="0 0 680 400" role="img" aria-label={t.arena.svgLabels.recoil}>
          {#each recoilAtoms as atom, i}
            {@const rowY = 95 + i * 105}
            {@const kick = recoilVelocity(atom)!}
            <g style:--species={colors[atom.id]}>
              <text class="element" x="22" y={rowY - 32}>{atom.isotope}<tspan dx="3" class="symbol">{atom.symbol}</tspan></text>
              <circle class="atom-halo" cx="109" cy={rowY - 22} r="22" />
              <circle class="atom-point" cx="109" cy={rowY - 22} r="9" />
              <path class="photon-line" d={`M25 ${rowY - 5}q7 -12 14 0t14 0t14 0t14 0`} />
              {#if absorbed}
                <path class="kick-arrow" d={`M124 ${rowY - 22}h${12 + 45 * kick / recoilVelocity(recoilAtoms[0])!}m-7 -4l7 4l-7 4`} />
              {/if}
              {#key photonIndex}{#if photonIndex > 0}<circle class="photon-flash" style:--flash-y={`${rowY - 22}px`} cx="109" cy={rowY - 22} r="13" />{/if}{/key}
              <text class="wavelength" x="22" y={rowY + 26}>{fmt(atom.d2WavelengthNm!.value)} {t.common.nanometers}</text>
              <line class="axis-line" x1="210" x2="540" y1={rowY} y2={rowY} />
              <line class="zero-line" x1="375" x2="375" y1={rowY - 53} y2={rowY + 8} />
              <path class="before-curve" d={gaussianPath(atom, false, rowY)} />
              {#if absorbed}<path class="after-curve" d={gaussianPath(atom, true, rowY)} />{/if}
              <text class="kick-value" x="656" y={rowY - 25} text-anchor="end">+{detailed.format(kick * 1000)}</text>
              <text class="chart-unit" x="656" y={rowY - 4} text-anchor="end">{t.common.mmPerSecond}</text>
              <text class="axis-tick" x="375" y={rowY + 21} text-anchor="middle">0</text>
              {#if i === 2}<text class="axis-tick" x="540" y={rowY + 21} text-anchor="end">{fmt(velocityLimit * 1000)}</text>{/if}
            </g>
          {/each}
          <text class="axis-caption" x="375" y="379" text-anchor="middle">{t.arena.recoilAxis} · {t.common.mmPerSecond}</text>
        </svg>
        <div class="chart-legend"><span class="before-key">{t.common.before}</span><span class="after-key">{t.common.after}</span><span>{t.arena.recoilDelta} Δv</span></div>
        <div class="control-row experiment-actions"><button class="button primary" onclick={sendPhotons}>{t.arena.photon} <ArrowIcon /></button><button class="button secondary" onclick={() => { absorbed = false; }}>{t.arena.undoPhoton}</button></div>
        <p class="scope-note">{t.arena.ybNoD2}</p>
        <div class="insight"><p>{t.arena.recoilInsight}</p></div>
      {:else if mode === "ramsey"}
        <p class="sequence">{t.arena.ramseySequence}</p>
        <svg class="experiment ramsey" viewBox="0 0 680 445" role="img" aria-label={t.arena.svgLabels.ramsey}>
          {#each results as { atom, result }, i}
            {@const rowY = 65 + i * 92}
            {@const currentX = 155 + (phaseDeg + 180) / 360 * 365}
            <g style:--species={colors[atom.id]}>
              <text class="element" x="18" y={rowY - 16}>{atom.isotope}<tspan class="symbol" dx="3">{atom.symbol}</tspan></text>
              <circle class="coherence-outline" cx="108" cy={rowY} r="21" />
              <line class="coherence-needle" x1="108" y1={rowY} x2={108 + result.re * 20} y2={rowY - result.im * 20} />
              <circle class="coherence-dot" cx={108 + result.re * 20} cy={rowY - result.im * 20} r="3" />
              <line class="axis-line" x1="155" x2="520" y1={rowY} y2={rowY} />
              <line class="chart-bound" x1="155" x2="520" y1={rowY - 28} y2={rowY - 28} />
              <line class="chart-bound" x1="155" x2="520" y1={rowY + 28} y2={rowY + 28} />
              <path class="fringe" d={fringePath(result, rowY)} />
              <line class="phase-cursor" x1={currentX} x2={currentX} y1={rowY - 35} y2={rowY + 35} />
              <circle class="fringe-point" cx={currentX} cy={rowY + 28 - 56 * result.probabilityZero} r="5" />
              <text class="p-value" x="657" y={rowY - 4} text-anchor="end">{pct(result.probabilityZero)}</text>
              <text class="chart-unit" x="657" y={rowY + 19} text-anchor="end">P₀</text>
            </g>
          {/each}
          <text class="axis-tick" x="155" y="396">−180°</text><text class="axis-tick" x="337.5" y="396" text-anchor="middle">0°</text><text class="axis-tick" x="520" y="396" text-anchor="end">180°</text>
          <text class="axis-caption" x="337" y="429" text-anchor="middle">{t.arena.phaseAxis}</text>
        </svg>
        <div class="ramsey-metrics">
          {#each results as { atom, result }}
            <button class:selected={selected === atom.id} style:--species={colors[atom.id]} onclick={() => { selected = atom.id; }} aria-label={t.arena.selectSpecies(t.species[atom.id].name)}>
              <span class="metric-symbol">{atom.isotope}{atom.symbol}</span><span class="metric-label">{t.arena.contrast}</span><strong>{pct(result.contrast)}</strong>
              <span class="sample-result">{samples[atom.id] ? t.arena.sampleCount(fmt(samples[atom.id]!.zero), fmt(ATOM_SETTINGS.ramsey.shots)) : "—"}</span>
            </button>
          {/each}
        </div>
        <button class="button primary sample-button" onclick={sample}>{t.arena.sample(fmt(ATOM_SETTINGS.ramsey.shots))}</button>
        <p class="microcopy">{t.arena.sampleHint}</p>
        <div class="insight"><p>{noiseless ? t.arena.ramseyTie : leading.result.contrast < 1e-8 ? t.arena.contrastZero : t.arena.ramseyLead(`${leading.atom.isotope}${leading.atom.symbol}`)}</p>{#if biasGauss === 0}<p>{t.arena.ramseyZero}</p>{/if}</div>
      {:else}
        <p class="intro">{t.arena.trapIntro}</p>
        <svg class="experiment trap" viewBox="0 0 680 445" role="img" aria-label={t.arena.svgLabels.trap}>
          {#each trapPositions as point, i}
            {@const rowY = 65 + i * 92}
            {@const normalizedX = point.xM / ATOM_SETTINGS.trap.initialDisplacementM}
            {@const currentX = 330 + trapTimeUs / ATOM_SETTINGS.trap.timeMaxUs * 270}
            <g style:--species={colors[point.atom.id]}>
              <text class="element" x="16" y={rowY - 10}>{point.atom.isotope}<tspan class="symbol" dx="3">{point.atom.symbol}</tspan></text>
              <text class="wavelength" x="16" y={rowY + 15}>{fmt(point.frequencyHz / 1000)} {t.common.khz}</text>
              <path class="well" d={`M139 ${rowY - 32}Q199 ${rowY + 77}259 ${rowY - 32}`} />
              <line class="axis-line" x1="139" x2="259" y1={rowY} y2={rowY} />
              <line class="zero-line" x1="199" x2="199" y1={rowY - 40} y2={rowY + 32} />
              <circle class="atom-halo" cx={199 + normalizedX * 45} cy={rowY} r="19" />
              <circle class="atom-point" cx={199 + normalizedX * 45} cy={rowY} r="8" />
              <line class="axis-line" x1="330" x2="600" y1={rowY} y2={rowY} />
              <path class="motion-trace" d={motionPath(point.atom, rowY)} />
              <line class="phase-cursor" x1={currentX} x2={currentX} y1={rowY - 35} y2={rowY + 35} />
              <circle class="fringe-point" cx={currentX} cy={rowY - normalizedX * 26} r="4" />
            </g>
          {/each}
          <text class="axis-tick" x="330" y="396">0</text><text class="axis-tick" x="600" y="396" text-anchor="end">{ATOM_SETTINGS.trap.timeMaxUs}</text>
          <text class="axis-caption" x="199" y="429" text-anchor="middle">{t.arena.displacement}</text><text class="axis-caption" x="465" y="429" text-anchor="middle">t · {t.common.microseconds}</text>
        </svg>
        <div class="trap-action-row"><button class="button primary" onclick={animateMotion}>{animating ? t.arena.trapPause : t.arena.trapAnimate}<span aria-hidden="true"> {animating ? "Ⅱ" : "▷"}</span></button><output class="time-display">{fmt(trapTimeUs)} <small>{t.common.microseconds}</small></output></div>
        <div class="insight"><p>{t.arena.trapInsight}</p></div>
      {/if}

      <details class="science">
        <summary>{t.common.scientific}</summary>
        <p class="formula">{mode === "recoil" ? t.arena.recoilEquation : mode === "ramsey" ? t.arena.ramseyEquation : t.arena.trapEquation}</p>
        {#if mode === "ramsey"}<p class="formula">{t.arena.ramseyNoiseEquation}</p>{/if}
        <p>{mode === "recoil" ? t.arena.recoilScope : mode === "ramsey" ? t.arena.ramseyScope : t.arena.trapScope}</p>
        {#if mode === "recoil"}<p>{t.arena.recoilWavelengthHint} {t.arena.gaussianHint}</p>{/if}
        {#if mode === "trap"}<p>{t.arena.trapReference(fmt(ATOM_SETTINGS.trap.referenceFrequencyHz / 1000))}</p>{/if}
        <h3>{t.common.sources}</h3><p>{t.common.sourceHint}</p>
        <ul>{#each dataSources as source}<li><a href={source.url} target="_blank" rel="noreferrer">{source.title}</a></li>{/each}</ul>
      </details>
    </section>

    <aside class="lab-side">
      <section class="controls">
        {#if mode === "recoil"}
          <h2>{t.arena.d2}</h2>
          <label class="control-label"><span>{t.arena.temperature}<output>{fmt(temperatureMicroK)} {t.common.microkelvin}</output></span><input type="range" aria-label={t.arena.temperature} min={ATOM_SETTINGS.recoil.temperatureMinMicroK} max={ATOM_SETTINGS.recoil.temperatureMaxMicroK} step=".1" bind:value={temperatureMicroK} /></label>
          <div class="thermal-table">
            <div class="table-heading"><span>{t.arena.thermal}</span><span>σv</span></div>
            {#each recoilAtoms as atom}<div class="thermal-row" style:--species={colors[atom.id]}><strong>{atom.isotope}{atom.symbol}</strong><output>{fmt(thermalVelocitySigma(atom, temperatureMicroK * 1e-6) * 1000)} {t.common.mmPerSecond}</output></div>{/each}
          </div>
          <p class="microcopy">{t.arena.recoilWavelengthHint}</p>
        {:else if mode === "ramsey"}
          <h2>{t.arena.modes.ramsey}</h2>
          <label class="control-label"><span>{t.arena.bias}<output>{detailed.format(biasGauss)} {t.common.gauss}</output></span><input type="range" aria-label={t.arena.bias} min="0" max={ATOM_SETTINGS.ramsey.biasMaxGauss} step=".01" bind:value={biasGauss} oninput={clearSamples} /></label>
          <label class="control-label"><span>{t.arena.noise}<output>{fmt(sigmaMilliGauss)} {t.common.milligauss}</output></span><input type="range" aria-label={t.arena.noise} min="0" max={ATOM_SETTINGS.ramsey.sigmaMaxMilliGauss} step=".1" bind:value={sigmaMilliGauss} oninput={clearSamples} /></label>
          <label class="control-label"><span>{t.arena.storage}<output>{fmt(timeMs)} {t.common.milliseconds}</output></span><input type="range" aria-label={t.arena.storage} min="0" max={ATOM_SETTINGS.ramsey.timeMaxMs} step="10" bind:value={timeMs} oninput={clearSamples} /></label>
          <label class="control-label"><span>{t.arena.analysis}<output>{fmt(phaseDeg)}{t.common.degrees}</output></span><input type="range" aria-label={t.arena.analysis} min="-180" max="180" step="1" bind:value={phaseDeg} oninput={clearSamples} /></label>
          <div class="presets"><button class="button secondary" onclick={() => ramseyPreset("small")}>{t.arena.smallField}<span>0,1 {t.common.gauss}</span></button><button class="button secondary" onclick={() => ramseyPreset("large")}>{t.arena.largeField}<span>1 {t.common.gauss}</span></button><button class="button secondary" onclick={() => ramseyPreset("zero")}>{t.arena.zeroField}<span>0</span></button><button class="button secondary" onclick={() => ramseyPreset("quiet")}>{t.arena.noNoise}<span>σ = 0</span></button></div>
          <p class="microcopy">{t.arena.ramseyBiasHint}</p>
        {:else}
          <h2>{t.arena.modes.trap}</h2>
          <label class="control-label"><span>{t.arena.trapCurvature}<output>×{fmt(curvatureScale)}</output></span><input type="range" aria-label={t.arena.trapCurvature} min={ATOM_SETTINGS.trap.curvatureScaleMin} max={ATOM_SETTINGS.trap.curvatureScaleMax} step=".05" bind:value={curvatureScale} oninput={stopMotion} /></label>
          <label class="control-label"><span>{t.arena.trapTime}<output>{fmt(trapTimeUs)} {t.common.microseconds}</output></span><input type="range" aria-label={t.arena.trapTime} min="0" max={ATOM_SETTINGS.trap.timeMaxUs} step=".05" bind:value={trapTimeUs} oninput={moveTime} /></label>
          <div class="thermal-table"><div class="table-heading"><span>{t.arena.trapFrequency}</span><span>ω/2π</span></div>{#each trapPositions as point}<div class="thermal-row" style:--species={colors[point.atom.id]}><strong>{point.atom.isotope}{point.atom.symbol}</strong><output>{fmt(point.frequencyHz / 1000)} {t.common.khz}</output></div>{/each}</div>
          <p class="microcopy">{t.arena.trapReference(fmt(ATOM_SETTINGS.trap.referenceFrequencyHz / 1000))}</p>
        {/if}
        <button class="button secondary reset-button" onclick={reset}>{t.common.reset}</button>
      </section>

      <section class="element-detail">
        <h2>{t.arena.speciesDetails}</h2>
        <div class="element-picker">
          {#each ATOMS as atom}<button class:selected={selected === atom.id} style:--species={colors[atom.id]} aria-pressed={selected === atom.id} aria-label={t.arena.selectSpecies(t.species[atom.id].name)} onclick={() => { selected = atom.id; }}><sup>{atom.isotope}</sup>{atom.symbol}</button>{/each}
        </div>
        <div class="element-story" style:--species={colors[selected]}>
          <div class="element-title"><strong>{selectedText.name}</strong></div>
          <h3>{selectedText.short}</h3><p>{selectedText.structure}</p><p>{selectedText.strength}</p><p>{selectedText.cost}</p>
          <div class="encoding"><span>{t.arena.encoding}</span><p>{selectedText.encoding}</p></div>
          {#if mode === "ramsey"}
            {@const selectedResult = results.find(({ atom }) => atom.id === selected)!.result}
            <div class="sensitivity"><span>{t.arena.sensitivity}</span><strong>{fmt(selectedResult.sensitivityHzPerGauss)} <small>{t.common.hzPerGauss}</small></strong></div>
          {/if}
          <div class="element-sources">{#each selectedAtom.sourceIds as id}{@const source = ATOM_SOURCES[id as keyof typeof ATOM_SOURCES]}<a href={source.url} target="_blank" rel="noreferrer">{source.title.split(" — ")[0]} <ArrowIcon /></a>{/each}</div>
        </div>
        <p class="microcopy final-note">{t.arena.notRanking}</p>
      </section>
    </aside>
  </div>
</div>

<style>
  .mode-tabs { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:10px; margin-bottom:22px; }
  .mode-tabs button { display:flex; gap:13px; align-items:center; padding:16px; min-height:62px; font:inherit; font-size:.85rem; text-align:left; color:var(--muted); border:1px solid var(--line); border-radius:8px; background:var(--panel); cursor:pointer; }
  .mode-tabs button > span:first-child { font-family:monospace; font-size:.7rem; color:var(--muted); }
  .mode-tabs .mode-symbol { margin-left:auto; font-family:Georgia,serif; font-size:1.55rem; line-height:1; }
  .mode-tabs .chosen { color:var(--teal); border-color:var(--teal); background:var(--paper); }
  .bench-heading { display:flex; justify-content:space-between; align-items:center; gap:12px; margin-bottom:18px; }
  .bench-heading .eyebrow { font-size:.6rem; letter-spacing:.06em; }.model-tag { color:var(--muted); font-size:.63rem; }
  .bench h2 { font-size:1.2rem; line-height:1.4; max-width:440px; }.intro { color:var(--muted); font-size:.8rem; line-height:1.7; margin-top:10px; }
  .experiment { display:block; width:100%; overflow:visible; margin:15px 0 2px; color:var(--ink); }
  .experiment .element { font-size:13px; fill:var(--species); }.experiment .symbol { font-size:25px; }.experiment .wavelength { font-size:13px; fill:var(--muted); }
  .atom-halo { fill:var(--species); opacity:.11; }.atom-point { fill:var(--species); stroke:var(--panel); stroke-width:2; }
  .photon-line { fill:none; stroke:var(--species); stroke-width:1.2; opacity:.5; }.kick-arrow { fill:none; stroke:var(--species); stroke-width:2.5; }
  .axis-line { stroke:var(--line); stroke-width:1; }.zero-line { stroke:var(--line); stroke-width:1; stroke-dasharray:3 4; }
  .before-curve { fill:none; stroke:var(--muted); stroke-width:1.5; stroke-dasharray:4 4; opacity:.65; }.after-curve { fill:none; stroke:var(--species); stroke-width:2.6; }
  .kick-value { font-size:24px; font-weight:450; fill:var(--species); }.chart-unit { font-size:13px; fill:var(--muted); }
  .axis-tick { font-size:12px; fill:var(--muted); }.axis-caption { font-size:13px; fill:var(--muted); }
  .photon-flash { fill:none; stroke:var(--species); stroke-width:2; transform-origin:109px var(--flash-y); animation:flash .65s ease-out both; }
  @keyframes flash { from { opacity:.9; transform:scale(.6); } to { opacity:0; transform:scale(2.6); } }
  .chart-legend { display:flex; flex-wrap:wrap; align-items:center; justify-content:center; gap:20px; font-size:.66rem; color:var(--muted); padding-bottom:14px; }
  .chart-legend span { display:flex; align-items:center; gap:7px; }.before-key::before,.after-key::before { content:""; width:18px; border-top:2px solid var(--teal); }.before-key::before { border-color:var(--muted); border-top-style:dashed; }
  .experiment-actions { padding:12px 0 3px; }.experiment-actions button { font-size:.8rem; }
  .scope-note { color:var(--muted); font-size:.73rem; padding:13px 15px; border:1px dashed var(--line); border-radius:6px; margin:15px 0 20px; line-height:1.65; }
  .insight { margin-top:20px; }.insight p { font-size:.8rem; line-height:1.7; color:var(--muted); }
  .sequence { font-size:.7rem; color:var(--muted); margin:14px 0 0; line-height:1.7; }
  .coherence-outline { stroke:var(--line); stroke-width:1; fill:none; }.coherence-needle { stroke:var(--species); stroke-width:2; }.coherence-dot { fill:var(--species); }
  .chart-bound { stroke:var(--line); stroke-width:.65; stroke-dasharray:2 5; }.fringe { fill:none; stroke:var(--species); stroke-width:2.7; }.phase-cursor { stroke:var(--muted); stroke-width:1; stroke-dasharray:3 4; }.fringe-point { fill:var(--species); stroke:var(--panel); stroke-width:2; }.p-value { fill:var(--species); font-size:25px; }
  .ramsey-metrics { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:8px; margin:14px 0 16px; }
  .ramsey-metrics button { text-align:left; font:inherit; border:1px solid var(--line); border-top:3px solid var(--species); background:transparent; color:var(--ink); padding:10px; border-radius:5px; cursor:pointer; min-width:0; }
  .ramsey-metrics button.selected { background:var(--paper); border-color:var(--species); }
  .metric-symbol { display:block; color:var(--species); font-size:.76rem; margin-bottom:8px; }.metric-label { display:block; color:var(--muted); font-size:.61rem; }.ramsey-metrics strong { display:block; font-size:1.2rem; font-weight:500; margin:4px 0; font-variant-numeric:tabular-nums; }.sample-result { display:block; font-size:.57rem; line-height:1.6; min-height:1.6em; color:var(--muted); }
  .sample-button { width:100%; font-size:.8rem; }.microcopy { font-size:.72rem !important; color:var(--muted); line-height:1.65; margin:10px 0 0; }
  .well { fill:var(--paper); stroke:var(--species); stroke-width:1.2; opacity:.6; }.motion-trace { fill:none; stroke:var(--species); stroke-width:2.2; }
  .trap-action-row { display:flex; align-items:center; justify-content:space-between; gap:18px; margin:15px 0; }.trap-action-row button { font-size:.8rem; }.time-display { font-size:1.7rem; font-weight:450; font-variant-numeric:tabular-nums; }.time-display small { font-size:.75rem; color:var(--muted); }
  .science h3 { margin:20px 0 10px; }.science ul { font-size:.75rem; }
  .controls h2 { margin-bottom:0; }.thermal-table { border-block:1px solid var(--line); padding:14px 0 4px; }.table-heading { display:flex; gap:12px; justify-content:space-between; margin-bottom:14px; color:var(--muted); font-size:.68rem; }.thermal-row { display:flex; align-items:center; justify-content:space-between; gap:12px; padding:8px 0; font-size:.8rem; font-variant-numeric:tabular-nums; }.thermal-row strong { color:var(--species); font-weight:500; }
  .presets { display:grid; gap:7px; }.presets button { justify-content:space-between; text-align:left; font-size:.72rem; }.presets button span { color:var(--muted); font-variant-numeric:tabular-nums; white-space:nowrap; font-size:.65rem; }.reset-button { font-size:.75rem; }
  .element-detail { padding-top:20px; border-top:1px solid var(--line); }.element-picker { display:flex; gap:6px; margin:18px 0; }.element-picker button { background:var(--panel); color:var(--species); border:1px solid var(--line); padding:10px 5px; min-height:50px; border-radius:6px; flex:1; font:inherit; font-size:1.2rem; cursor:pointer; }.element-picker sup { font-size:.6rem; }.element-picker button.selected { border-color:var(--species); box-shadow:inset 0 -2px var(--species); }
  .element-story { border-left:2px solid var(--species); padding-left:16px; }.element-title { display:flex; justify-content:space-between; align-items:center; gap:12px; }.element-title strong { font-size:1.1rem; color:var(--species); font-weight:500; }.element-story h3 { margin:8px 0 14px; font-size:.84rem; font-weight:500; }.element-story p { font-size:.78rem; color:var(--muted); margin-top:10px; line-height:1.75; }.encoding { border-top:1px solid var(--line); padding-top:12px; margin-top:18px; }.encoding > span { color:var(--muted); font-size:.65rem; }.encoding p { color:var(--ink); font-size:.74rem; margin-top:5px; }.sensitivity { display:grid; gap:5px; margin-top:15px; }.sensitivity > span { font-size:.65rem; color:var(--muted); }.sensitivity strong { font-size:1.2rem; font-weight:500; }.sensitivity small { color:var(--muted); font-size:.7rem; font-weight:400; }.element-sources { display:grid; gap:8px; margin-top:16px; }.element-sources a { font-size:.62rem; color:var(--muted); text-decoration-color:var(--line); text-underline-offset:3px; }.final-note { margin-top:18px; }
  @media (max-width:1050px) { .mode-tabs button { font-size:.78rem; gap:9px; padding:13px; }.ramsey-metrics { grid-template-columns:repeat(2,minmax(0,1fr)); }.sample-result { min-height:0; }.ramsey-metrics strong { font-size:1.35rem; } }
  @media (max-width:540px) {
    .mode-tabs { gap:6px; margin-bottom:15px; }.mode-tabs button { flex-wrap:wrap; gap:7px; font-size:.7rem; padding:11px 9px; line-height:1.5; }.mode-tabs button > span:first-child { flex-basis:100%; font-size:.61rem; }.mode-tabs .mode-symbol { display:none; }
    .bench-heading .eyebrow { font-size:.53rem; }.model-tag { display:none; }.bench h2 { font-size:1.08rem; }.intro { font-size:.76rem; }
    .experiment { width:calc(100% + 12px); max-width:none; margin-inline:-6px; }.chart-legend { gap:13px; font-size:.62rem; }.chart-legend span:last-child { flex-basis:100%; justify-content:center; }
    .experiment-actions { gap:8px; }.experiment-actions button { width:100%; }.trap-action-row { gap:10px; flex-wrap:wrap; }.trap-action-row button { flex:1; }.time-display { font-size:1.35rem; }.sequence { font-size:.63rem; }
  }
  @media (prefers-reduced-motion:reduce) { .photon-flash { animation:none; opacity:0; } }
</style>
