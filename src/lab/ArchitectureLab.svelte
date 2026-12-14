<script lang="ts">
  import { onDestroy } from "svelte";
  import { fill, fmtNum, fmtPercent } from "../i18n/format";
  import { architecture as t } from "../i18n/ru/architecture";
  import {
    ARCHITECTURE_DEMO as DEMO, ARCHITECTURE_SOURCES as SOURCES,
    analyzeCircuit, analyzeShots, moduleForSlot, swapPlacement, topologyEdges,
    type ArchitectureMode, type LinkKind, type QpuCount, type Topology,
  } from "../model/architecture";
  import { animate } from "../ui/motion";

  let { onDiscover }: { onDiscover?: (id: string) => void } = $props();
  let mode = $state<ArchitectureMode>("circuit");
  let qpus = $state<QpuCount>(DEMO.initialQpus);
  let topology = $state<Topology>("chain");
  let link = $state<LinkKind>("quantum");
  let placement = $state<number[]>([...DEMO.placement]);
  let selected = $state<number | null>(null);
  let gateIndex = $state(0);
  let remoteUnits = $state<number>(DEMO.remoteGateUnits);
  let remoteFault = $state<number>(DEMO.remoteFaultProbability);
  let shots = $state<number>(DEMO.shots);
  let shotProgress = $state(1);
  let cancelAnimation = () => {};
  onDestroy(() => cancelAnimation());

  const circuit = $derived(analyzeCircuit({ placement, qpus, topology, link, remoteGateUnits: remoteUnits, remoteFaultProbability: remoteFault }));
  const route = $derived(circuit.routes[gateIndex]);
  const edges = $derived(topologyEdges(DEMO.slots, topology));
  const queue = $derived(analyzeShots(shots, qpus));
  const maxLoad = $derived(Math.max(...queue.loads));
  const doneOn = (load: number) => Math.min(load, Math.floor(maxLoad * shotProgress));
  const completed = $derived(queue.loads.reduce((sum, load) => sum + doneOn(load), 0));
  const edgeKey = (a: number, b: number) => `${Math.min(a, b)}:${Math.max(a, b)}`;
  const highlighted = $derived(new Set(route.path.slice(1).map((b, i) => edgeKey(route.path[i], b))));
  const points = [{ x: 160, y: 105 }, { x: 480, y: 105 }, { x: 480, y: 315 }, { x: 160, y: 315 }];
  const qpuFrames = $derived(
    qpus === 1
      ? [{ x: 66, y: 34, width: 508, height: 352, labelX: 320, labelY: 28 }]
      : qpus === 2
        ? [{ x: 80, y: 56, width: 480, height: 106, labelX: 320, labelY: 58 }, { x: 80, y: 258, width: 480, height: 106, labelX: 320, labelY: 260 }]
        : points.map((p) => ({ x: p.x - 66, y: p.y - 50, width: 132, height: 112, labelX: p.x, labelY: p.y + 55 })),
  );
  const insight = $derived(
    !circuit.executable ? t.blocked
      : qpus === 1 ? t.localOnly
        : circuit.swaps > 0 ? fill(t.routed, { swaps: String(circuit.swaps) })
          : t.direct,
  );

  function replay() {
    cancelAnimation();
    shotProgress = 0;
    cancelAnimation = animate(1400, (f) => (shotProgress = f));
    if (qpus > 1) onDiscover?.("architecture-shots");
  }

  function chooseMode(next: ArchitectureMode) {
    mode = next;
    if (next === "shots") replay();
    else cancelAnimation();
  }

  function chooseQpus(next: QpuCount) {
    qpus = next;
    selected = null;
    if (mode === "shots") replay();
    else if (qpus > 1) onDiscover?.("architecture-link");
  }

  function chooseLink(next: LinkKind) {
    link = next;
    if (qpus > 1) onDiscover?.("architecture-link");
  }

  function chooseTopology(next: Topology) {
    topology = next;
    onDiscover?.("architecture-routing");
  }

  function chooseSlot(slot: number) {
    if (selected === null) selected = slot;
    else {
      if (selected !== slot) {
        placement = swapPlacement(placement, selected, slot);
        onDiscover?.("architecture-routing");
      }
      selected = null;
    }
  }
</script>

<div class="lab-grid architecture-lab">
  <div class="bench">
    <div class="controls architecture-controls">
      <div class="control-row" role="group" aria-label={t.modeLabel}>
        {#each ["shots", "circuit"] as m}
          <button class="button secondary" aria-pressed={mode === m} onclick={() => chooseMode(m as ArchitectureMode)}>{t.modes[m as ArchitectureMode]}</button>
        {/each}
      </div>
      <div class="control-row qpu-controls" role="group" aria-label={t.qpuLabel}>
        <span class="control-label">{t.qpuLabel}</span>
        {#each DEMO.qpuCounts as count}
          <button class="button secondary number-button" aria-pressed={qpus === count} onclick={() => chooseQpus(count)}>{count}</button>
        {/each}
      </div>
    </div>

    {#if mode === "shots"}
      <div class="bench-heading">
        <h3>{t.shotHeading}</h3>
        <p>{t.shotLead}</p>
      </div>
      <div class="queue-header">
        <span class="eyebrow">{fill(t.qubitsEach, { n: String(DEMO.qubitsPerQpu) })}</span>
        <span class="queue-total" aria-live="off">{fill(t.completed, { done: String(completed), total: String(shots) })}</span>
      </div>
      <div class="qpu-grid" class:single={qpus === 1} aria-label={t.progressLabel}>
        {#each queue.loads as load, index}
          <div class="processor-card">
            <header><span class="chip-mark" aria-hidden="true"></span><strong>{fill(t.qpu, { n: String(index + 1) })}</strong><span>{fill(t.load, { n: String(load) })}</span></header>
            <svg class="mini-circuit" viewBox="0 0 220 70" aria-hidden="true">
              {#each Array.from({ length: DEMO.qubitsPerQpu }, (_, q) => q) as q}
                <line x1="14" x2="206" y1={14 + q * 14} y2={14 + q * 14} />
                <rect x={38 + q * 31} y={7 + q * 14} width="14" height="14" rx="3" />
              {/each}
              <line class="mini-link" x1="173" x2="173" y1="14" y2="56" />
              <circle cx="173" cy="14" r="3" /><circle cx="173" cy="56" r="5" />
            </svg>
            <div class="shot-board" aria-hidden="true">
              {#each Array.from({ length: load }, (_, i) => i) as i}
                <span class:complete={i < doneOn(load)}></span>
              {/each}
            </div>
            <div class="processor-footer"><span>{fill(t.completed, { done: String(doneOn(load)), total: String(load) })}</span></div>
          </div>
        {/each}
      </div>
      <div class="controls shot-controls">
        <label class="control-label range-label">
          <span>{fill(t.shotCount, { n: String(shots) })}</span>
          <input type="range" min={DEMO.minShots} max={DEMO.maxShots} step={DEMO.shotStep} value={shots} oninput={(event) => { shots = Number(event.currentTarget.value); replay(); }} />
        </label>
        <button class="button primary" onclick={replay}>{t.repeat}</button>
      </div>
      <p class="unit-note">{fill(t.oneShot, { n: String(DEMO.oneShotUnits) })} · {t.units}</p>
    {:else}
      <div class="bench-heading">
        <h3>{t.circuitHeading}</h3>
        <p>{t.circuitLead}</p>
      </div>
      <div class="control-row topology-controls" role="group" aria-label={t.topologyLabel}>
        {#each DEMO.topologies as shape}
          <button class="button secondary" aria-pressed={topology === shape} onclick={() => chooseTopology(shape)}>{t.topologies[shape]}</button>
        {/each}
      </div>
      <div class="network">
        <svg viewBox="0 0 640 420" role="img" aria-label={t.networkLabel}>
          {#each qpuFrames as frame, index}
            <rect class="qpu-frame module-{index}" x={frame.x} y={frame.y} width={frame.width} height={frame.height} rx="18" />
          {/each}
          {#each edges as [a, b]}
            {@const remote = moduleForSlot(a, qpus) !== moduleForSlot(b, qpus)}
            <line
              class="network-edge" class:remote class:unavailable={remote && link === "classical"}
              class:highlight={highlighted.has(edgeKey(a, b))}
              x1={points[a].x} y1={points[a].y} x2={points[b].x} y2={points[b].y}
            />
          {/each}
          {#each points as p, slot}
            <circle class="socket" class:chosen={selected === slot} cx={p.x} cy={p.y} r="36" />
          {/each}
        </svg>
        {#each qpuFrames as frame, index}
          <span class="module-label module-{index}" style:left="{frame.labelX / 6.4}%" style:top="{frame.labelY / 4.2}%">{fill(t.qpu, { n: String(index + 1) })}</span>
        {/each}
        {#each points as p, slot}
          <button
            class="node-button module-{moduleForSlot(slot, qpus)}" class:selected={selected === slot}
            style:left="{p.x / 6.4}%" style:top="{p.y / 4.2}%"
            aria-pressed={selected === slot}
            aria-label={fill(t.position, { n: String(slot + 1), wire: t.wires[placement[slot]], qpu: String(moduleForSlot(slot, qpus) + 1) })}
            onclick={() => chooseSlot(slot)}
          >{t.wires[placement[slot]]}</button>
        {/each}
      </div>
      <div class="network-legend">
        <span><i class="local-dot" aria-hidden="true"></i>{t.localEdge}</span>
        <span><i class="remote-dot" aria-hidden="true"></i>{t.remoteEdge}</span>
        <button class="button secondary reset-placement" onclick={() => { placement = [...DEMO.placement]; selected = null; }}>{t.resetLayout}</button>
      </div>
      <p class="selection-hint" role="status">{selected === null ? "" : fill(t.selected, { wire: t.wires[placement[selected]] })}</p>
      <div class="program">
        <span class="eyebrow">{t.programLabel}</span>
        <div class="program-gates" role="group" aria-label={t.programLabel}>
          {#each DEMO.program as gate, index}
            <button
              class="button secondary gate-button" aria-pressed={gateIndex === index}
              aria-label={fill(t.gateLabel, { from: t.wires[gate[0]], to: t.wires[gate[1]] })}
              onclick={() => (gateIndex = index)}
            ><span aria-hidden="true">● {t.wires[gate[0]]}<span class="gate-arrow">→</span>⊕ {t.wires[gate[1]]}</span></button>
          {/each}
        </div>
        <p class="route-summary" aria-label={t.routeLabel}>{fill(t.routeSummary, { hops: String(route.path.length - 1), swaps: String(route.swaps), gates: String(route.localGates + route.remoteGates) })}</p>
      </div>
      <div class="control-row link-controls" role="group" aria-label={t.linkLabel}>
        <span class="control-label">{t.linkLabel}</span>
        {#each ["classical", "quantum"] as value}
          <button class="button secondary" aria-pressed={link === value} onclick={() => chooseLink(value as LinkKind)}>{t.links[value as LinkKind]}</button>
        {/each}
      </div>
      <div class="controls link-sliders">
        <label class="control-label range-label">
          <span>{fill(t.remoteLatency, { n: fmtNum(remoteUnits) })}</span>
          <input type="range" min={DEMO.minRemoteUnits} max={DEMO.maxRemoteUnits} step={1} value={remoteUnits} oninput={(event) => { remoteUnits = Number(event.currentTarget.value); if (qpus > 1) onDiscover?.("architecture-link"); }} />
        </label>
        <label class="control-label range-label">
          <span>{fill(t.remoteFault, { n: fmtPercent(remoteFault) })}</span>
          <input type="range" min={0} max={DEMO.maxRemoteFaultProbability} step={DEMO.remoteFaultStep} value={remoteFault} oninput={(event) => { remoteFault = Number(event.currentTarget.value); if (qpus > 1) onDiscover?.("architecture-link"); }} />
        </label>
      </div>
      <p class="unit-note">{t.units}</p>
    {/if}
  </div>

  <aside class="lab-side">
    {#if mode === "shots"}
      <div class="readout"><span>{t.shotsTime}</span><strong>{fill(t.timeValue, { n: fmtNum(queue.duration) })}</strong></div>
      <div class="readout small-readout"><span>{t.shotsSpeedup}</span><strong>{fill(t.speedupValue, { n: fmtNum(queue.speedup) })}</strong></div>
      <div class="readout small-readout"><span>{t.shotsWidth}</span><strong>{queue.circuitWidth}</strong></div>
      <p class="insight">{fill(t.shotInsight, { width: String(queue.circuitWidth) })}</p>
      <p class="side-note">{t.shotAssumption}</p>
    {:else}
      <div class="readout" class:blocked={!circuit.executable}>
        <span>{t.duration}</span>
        <strong class:unavailable-value={!circuit.executable}>{circuit.duration === null ? t.cannotRun : fill(t.timeValue, { n: fmtNum(circuit.duration) })}</strong>
      </div>
      {#if circuit.executable}
        <div class="cost-composition" aria-label={t.duration}>
          <div class="cost-bar" aria-hidden="true"><span class="local-cost" style:flex-grow={circuit.localUnits}></span><span class="link-cost" style:flex-grow={circuit.linkUnits}></span></div>
          <div><span>{fill(t.localCost, { n: fmtNum(circuit.localUnits) })}</span><span>{fill(t.linkCost, { n: fmtNum(circuit.linkUnits) })}</span></div>
        </div>
      {/if}
      <div class="metric-pair">
        <div class="readout small-readout"><span>{t.swaps}</span><strong>{circuit.swaps}</strong></div>
        <div class="readout small-readout"><span>{t.primitives}</span><strong>{circuit.totalGates}</strong></div>
      </div>
      <p class="insight">{insight}</p>
      {#if circuit.noFaultProbability !== null}
        <div class="readout small-readout"><span>{t.noFault}</span><strong>{fmtPercent(circuit.noFaultProbability)}</strong></div>
        <p class="side-note">{t.faultFootnote}</p>
      {/if}
      <div class="width-note">
        <div><span>{t.width}</span><strong>{circuit.registerWidth}</strong></div>
        <div><span>{t.availableWidth}</span><strong>{circuit.availableWidth}</strong></div>
        <p>{t.noExponential}</p>
      </div>
    {/if}
    <details class="science">
      <summary>{t.scienceTitle}</summary>
      <p>{fill(t.routingScience, { n: String(DEMO.swapCnotCount) })}</p>
      <p>{fill(t.timeScience, { local: String(DEMO.localGateUnits) })}</p>
      <p>{fill(t.errorScience, { p: fmtPercent(DEMO.localFaultProbability) })}</p>
      <p>{fill(t.widthScience, { shown: String(DEMO.slots), capacity: String(DEMO.qubitsPerQpu) })}</p>
      <p>{t.cuttingScience}</p>
      <ul>
        <li><a href={SOURCES.routing} target="_blank" rel="noreferrer">{t.sources.routing}</a></li>
        <li><a href={SOURCES.distributed} target="_blank" rel="noreferrer">{t.sources.distributed}</a></li>
        <li><a href={SOURCES.repetitions} target="_blank" rel="noreferrer">{t.sources.repetitions}</a></li>
        <li><a href={SOURCES.cutting} target="_blank" rel="noreferrer">{t.sources.cutting}</a></li>
      </ul>
    </details>
  </aside>
</div>

<style>
  .architecture-lab { min-width: 0; }
  .lab-side { grid-template-columns: minmax(0, 1fr); }
  .readout { display: grid; gap: .4rem; }
  .readout > span { color: var(--muted); font-size: .77rem; }
  .readout > strong { font-size: 2rem; line-height: 1.15; }
  .architecture-controls { display: grid; gap: .75rem; }
  .control-row { display: flex; flex-wrap: wrap; align-items: center; gap: .45rem; }
  .qpu-controls .control-label { margin-right: .25rem; }
  .number-button { min-width: 2.8rem; font-variant-numeric: tabular-nums; }
  .bench-heading { margin-top: 1.4rem; }
  .bench-heading h3 { margin: 0 0 .45rem; font-size: clamp(1.05rem, 2vw, 1.3rem); line-height: 1.3; }
  .bench-heading p { color: var(--muted); font-size: .9rem; line-height: 1.55; margin: 0 0 .9rem; }
  .network { position: relative; width: 100%; aspect-ratio: 640 / 420; margin-top: .35rem; }
  .network svg { display: block; width: 100%; height: auto; overflow: visible; }
  .qpu-frame { fill: color-mix(in srgb, var(--teal) 4%, var(--panel)); stroke: color-mix(in srgb, var(--teal) 28%, var(--line)); stroke-width: 1.5; }
  .qpu-frame.module-1 { fill: color-mix(in srgb, var(--purple) 4%, var(--panel)); stroke: color-mix(in srgb, var(--purple) 28%, var(--line)); }
  .qpu-frame.module-2 { fill: color-mix(in srgb, var(--blue) 4%, var(--panel)); stroke: color-mix(in srgb, var(--blue) 28%, var(--line)); }
  .qpu-frame.module-3 { fill: color-mix(in srgb, var(--amber) 4%, var(--panel)); stroke: color-mix(in srgb, var(--amber) 28%, var(--line)); }
  .network-edge { stroke: var(--teal); stroke-width: 2.5; opacity: .35; }
  .network-edge.remote { stroke: var(--purple); }
  .network-edge.highlight { stroke-width: 6; opacity: .9; }
  .network-edge.unavailable { stroke: var(--muted); stroke-dasharray: 9 10; opacity: .5; }
  .socket { fill: var(--panel); stroke: var(--line); stroke-width: 2; }
  .socket.chosen { stroke: var(--accent); stroke-width: 5; }
  .module-label { position: absolute; transform: translate(-50%, -50%); font-size: .72rem; font-weight: 700; letter-spacing: .03em; color: var(--teal); background: var(--panel); padding: .08rem .35rem; border-radius: .3rem; white-space: nowrap; }
  .module-label.module-1 { color: var(--purple); }.module-label.module-2 { color: var(--blue); }.module-label.module-3 { color: var(--amber); }
  .node-button { position: absolute; transform: translate(-50%, -50%); min-width: 44px; min-height: 44px; width: 10.4%; aspect-ratio: 1; padding: 0; display: grid; place-items: center; border: 2px solid var(--teal); border-radius: 50%; font-size: clamp(1rem, 2.4vw, 1.65rem); font-weight: 750; background: var(--panel); color: var(--ink); box-shadow: 0 3px 0 color-mix(in srgb, var(--teal) 15%, transparent); cursor: pointer; }
  .node-button.module-1 { border-color: var(--purple); }.node-button.module-2 { border-color: var(--blue); }.node-button.module-3 { border-color: var(--amber); }
  .node-button.selected { background: var(--ink); color: var(--paper); border-color: var(--ink); box-shadow: 0 0 0 5px color-mix(in srgb, var(--accent) 25%, transparent); }
  .network-legend { display: flex; align-items: center; flex-wrap: wrap; gap: .4rem 1rem; font-size: .73rem; color: var(--muted); }
  .network-legend > span { display: inline-flex; gap: .35rem; align-items: center; }
  .local-dot, .remote-dot { display: inline-block; height: 3px; width: 1rem; background: var(--teal); }
  .remote-dot { background: var(--purple); }
  .reset-placement { margin-left: auto; font-size: .75rem; }
  .selection-hint { min-height: 1.4em; margin: .25rem 0 .65rem; color: var(--accent); font-size: .8rem; }
  .program { border-top: 1px solid var(--line); padding-top: .85rem; }
  .program .eyebrow { font-size: .75rem; }
  .program-gates { display: flex; gap: .4rem; flex-wrap: wrap; margin-top: .5rem; }
  .gate-button { flex: 1; padding-inline: .5rem; font-size: .82rem; white-space: nowrap; }
  .gate-arrow { margin: 0 .35rem; color: var(--muted); }
  .gate-button[aria-pressed="true"] .gate-arrow { color: inherit; }
  .route-summary { margin: .55rem 0 0; font-size: .73rem; color: var(--muted); line-height: 1.5; font-variant-numeric: tabular-nums; }
  .link-controls { margin-top: 1rem; }
  .link-controls .control-label { width: 100%; font-size: .8rem; }
  .link-sliders { display: grid; gap: .8rem; margin-top: 1rem; }
  .range-label { display: grid; gap: .4rem; font-size: .82rem; min-width: 0; }
  .range-label input { width: 100%; min-width: 0; min-height: 44px; accent-color: var(--accent); cursor: pointer; }
  .unit-note { color: var(--muted); font-size: .69rem; line-height: 1.5; margin: .9rem 0 0; }
  .queue-header { display: flex; flex-wrap: wrap; justify-content: space-between; gap: .5rem; margin: 1rem 0 .75rem; font-size: .77rem; }
  .queue-header .eyebrow { font-size: inherit; }
  .queue-total { font-variant-numeric: tabular-nums; font-weight: 700; }
  .qpu-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .75rem; }
  .qpu-grid.single { grid-template-columns: 1fr; }
  .processor-card { border: 1px solid color-mix(in srgb, var(--teal) 35%, var(--line)); border-radius: .8rem; background: color-mix(in srgb, var(--teal) 4%, var(--panel)); overflow: hidden; }
  .processor-card header { display: flex; align-items: center; gap: .4rem; padding: .7rem .75rem .4rem; flex-wrap: wrap; font-size: .8rem; }
  .processor-card header > span:last-child { margin-left: auto; font-size: .68rem; color: var(--muted); }
  .chip-mark { width: .55rem; height: .55rem; border: 2px solid var(--teal); border-radius: 2px; }
  .mini-circuit { width: 100%; height: 66px; padding: 0 .4rem; color: var(--teal); }
  .mini-circuit line { stroke: var(--line); stroke-width: 1.5; }
  .mini-circuit rect { fill: var(--panel); stroke: var(--teal); stroke-width: 1.6; }
  .mini-circuit circle { fill: var(--teal); }
  .mini-circuit .mini-link { stroke: var(--teal); }
  .shot-board { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 3px; padding: .5rem .75rem; min-height: 2rem; align-content: start; }
  .shot-board span { height: 7px; background: var(--line); border-radius: 2px; }
  .shot-board .complete { background: var(--teal); }
  .processor-footer { border-top: 1px solid var(--line); padding: .35rem .75rem; font-size: .69rem; font-variant-numeric: tabular-nums; color: var(--muted); }
  .shot-controls { display: grid; gap: .75rem; margin-top: 1rem; }
  .shot-controls .button { justify-self: start; }
  .metric-pair { display: grid; grid-template-columns: 1fr 1fr; gap: .75rem; }
  .small-readout strong { font-size: 1.7rem; }
  .unavailable-value { font-size: 1.2rem !important; color: var(--amber); line-height: 1.35; }
  .side-note { font-size: .76rem; line-height: 1.6; color: var(--muted); }
  .cost-composition { margin-top: -.25rem; margin-bottom: 1rem; }
  .cost-bar { display: flex; gap: 2px; height: 9px; overflow: hidden; border-radius: 5px; background: var(--line); }
  .cost-bar span { flex-basis: 0; }
  .local-cost { background: var(--teal); }.link-cost { background: var(--purple); }
  .cost-composition > div:last-child { display: flex; justify-content: space-between; flex-wrap: wrap; gap: .35rem; margin-top: .4rem; color: var(--muted); font-size: .72rem; }
  .width-note { border-top: 1px solid var(--line); padding-top: .8rem; font-size: .77rem; }
  .width-note > div { display: flex; gap: 1rem; justify-content: space-between; margin-bottom: .35rem; }
  .width-note strong { font-variant-numeric: tabular-nums; }
  .width-note p { color: var(--muted); line-height: 1.55; }
  .science p, .science li { font-size: .78rem; line-height: 1.6; }
  .science p { margin: .8rem 0; }.science ul { padding-left: 1.1rem; }
  @media (max-width: 420px) {
    .architecture-controls .button, .topology-controls .button, .link-controls .button { padding-inline: .65rem; font-size: .76rem; }
    .program-gates { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .module-label { font-size: .65rem; }
    .network-legend { gap: .35rem .6rem; }
    .network-legend .reset-placement { margin-left: 0; }
    .processor-card header { padding-inline: .5rem; gap: .3rem; }
    .processor-card header > span:last-child { width: 100%; margin-left: .85rem; }
    .shot-board { padding-inline: .5rem; gap: 2px; }
  }
</style>
