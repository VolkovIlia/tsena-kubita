<script lang="ts">
  import { onDestroy, tick } from "svelte";
  import { fill, fmtNum, fmtPercent } from "../i18n/format";
  import { architecture as t } from "../i18n/ru/architecture";
  import {
    ARCHITECTURE_DEMO as DEMO, ARCHITECTURE_SOURCES as SOURCES,
    REGISTER_DEMO as REGISTER, CORRECTION_DEMO,
    analyzeCircuit, analyzeShots, moduleForSlot, swapPlacement, topologyEdges,
    prepareRegister, samplePreparedRegister,
    type ArchitectureMode, type LinkKind, type QpuCount, type Topology, type RegisterPreparation, type RegisterComponent,
  } from "../model/architecture";
  import { animate } from "../ui/motion";

  let { onDiscover }: { onDiscover?: (id: string) => void } = $props();
  let mode = $state<ArchitectureMode>("register");
  let registerQubits = $state<number>(REGISTER.initialQubits);
  let preparation = $state<RegisterPreparation>(REGISTER.initialPreparation);
  let inspectedBasis = $state(0);
  let measured = $state<RegisterComponent | null>(null);
  let registerHistory = $state<string[]>([]);
  let basisGrid = $state<HTMLDivElement | null>(null);
  let mobileBasisGrid = $state<HTMLDivElement | null>(null);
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

  const register = $derived(prepareRegister(registerQubits, preparation));
  const basisColumns = $derived(2 ** Math.ceil(registerQubits / 2));
  const denseBasis = $derived(registerQubits > 4);
  // Pagination is a view of the same amplitudes, never an operation on the state.
  const mobilePageBits = 4;
  const mobilePageSize = 2 ** mobilePageBits;
  const mobileColumns = 4;
  const mobileGroup = $derived(Math.floor(inspectedBasis / mobilePageSize));
  const mobilePrefixes = $derived(Array.from({ length: Math.ceil(register.dimension / mobilePageSize) }, (_, group) =>
    register.components[group * mobilePageSize].word.slice(0, Math.max(0, registerQubits - mobilePageBits))));
  const mobileComponents = $derived(register.components.slice(mobileGroup * mobilePageSize, (mobileGroup + 1) * mobilePageSize));
  const inspected = $derived(register.components[inspectedBasis]);
  const probabilityFormat = new Intl.NumberFormat("ru-RU", { style: "percent", maximumFractionDigits: REGISTER.probabilityDecimals });
  const amplitudeText = (index: number) => register.components[index].amplitude === 0
    ? t.zeroAmplitude : fill(t.rootAmplitude, { n: String(register.nonzeroComponents) });
  const ghzFormula = $derived(fill(t.ghzFormula, { zeros: register.components[0].word, ones: register.components[register.dimension - 1].word }));
  const preparationNote = $derived(preparation === "uniform"
    ? fill(t.productNote, { dimension: String(register.dimension) })
    : registerQubits === 1 ? t.singleGhzNote : t.ghzNote);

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

  function resetRegisterReadout() {
    inspectedBasis = 0;
    measured = null;
    registerHistory = [];
  }

  function chooseRegisterWidth(next: number) {
    registerQubits = next;
    resetRegisterReadout();
    onDiscover?.("architecture-register");
  }

  function choosePreparation(next: RegisterPreparation) {
    preparation = next;
    resetRegisterReadout();
    onDiscover?.("architecture-register");
  }

  function measureRegister() {
    const result = samplePreparedRegister(registerQubits, preparation, Math.random);
    measured = result;
    inspectedBasis = result.index;
    registerHistory = [result.word, ...registerHistory].slice(0, REGISTER.historyLimit);
    onDiscover?.("architecture-register");
  }

  function chooseBasisGroup(group: number) {
    const wrapped = (group + mobilePrefixes.length) % mobilePrefixes.length;
    inspectedBasis = Math.min(register.dimension - 1, wrapped * mobilePageSize + inspectedBasis % mobilePageSize);
  }

  async function moveBasis(event: KeyboardEvent, columns = basisColumns, grid = basisGrid) {
    let next = inspectedBasis;
    if (event.key === "ArrowLeft") next--;
    else if (event.key === "ArrowRight") next++;
    else if (event.key === "ArrowUp") next -= columns;
    else if (event.key === "ArrowDown") next += columns;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = register.dimension - 1;
    else return;
    event.preventDefault();
    inspectedBasis = Math.max(0, Math.min(register.dimension - 1, next));
    await tick();
    grid?.querySelector<HTMLButtonElement>(`[data-basis="${inspectedBasis}"]`)?.focus();
  }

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

{#snippet registerControls()}
  <div class="controls register-controls" data-parameters>
    <label class="control-label range-label">
      <span>{fill(t.registerCount, { n: String(registerQubits) })}</span>
      <input type="range" min={REGISTER.minQubits} max={REGISTER.maxQubits} step={1} value={registerQubits} oninput={(event) => chooseRegisterWidth(Number(event.currentTarget.value))} />
    </label>
    <div class="control-row" role="group" aria-label={t.preparationLabel}>
      {#each REGISTER.preparations as value}
        <button class="button secondary" aria-pressed={preparation === value} onclick={() => choosePreparation(value)}>{t.preparations[value]}</button>
      {/each}
    </div>
  </div>
{/snippet}

{#snippet registerMeasurement()}
  <div class="register-measurement">
    <button class="button primary" onclick={measureRegister}>{t.measureRegister}</button>
    <output class="register-result" aria-live="polite" aria-label={t.measurementLabel}>
      <strong>{measured ? fill(t.measuredWord, { word: measured.word }) : t.noMeasurement}</strong>
      {#if measured}<span>{fill(t.measurementProbability, { p: probabilityFormat.format(measured.probability) })}</span>{/if}
    </output>
    <p>{fill(t.measurementRule, { n: String(registerQubits) })}</p>
    {#if registerHistory.length}
      <div class="measurement-history" role="group" aria-label={t.measurementHistory}>
        <span>{t.measurementHistory}</span>
        {#each registerHistory as word}<code>{word}</code>{/each}
      </div>
    {/if}
  </div>
{/snippet}

<div class="lab-grid architecture-lab">
  <div class="bench">
    <div class="controls architecture-controls">
      <div class="control-row" role="group" aria-label={t.modeLabel}>
        {#each ["register", "shots", "circuit"] as m}
          <button class="button secondary" aria-pressed={mode === m} onclick={() => chooseMode(m as ArchitectureMode)}>{t.modes[m as ArchitectureMode]}</button>
        {/each}
      </div>
      {#if mode !== "register"}
        <div class="control-row qpu-controls" role="group" aria-label={t.qpuLabel}>
          <span class="control-label">{t.qpuLabel}</span>
          {#each DEMO.qpuCounts as count}
            <button class="button secondary number-button" aria-pressed={qpus === count} onclick={() => chooseQpus(count)}>{count}</button>
          {/each}
        </div>
      {/if}
    </div>

    {#if mode === "register"}
      <div class="bench-heading register-heading">
        <h3>{t.registerHeading}</h3>
        <p>{t.registerLead}</p>
      </div>
      <div class="inline-register-controls">{@render registerControls()}</div>
      <ol class="register-rack" aria-label={t.carriersLabel}>
        {#each Array.from({ length: registerQubits }, (_, q) => q) as q}
          <li aria-label={measured ? fill(t.carrierOutcome, { n: String(q + 1), bit: measured.word[q] }) : fill(t.carrier, { n: String(q + 1) })}>
            <svg viewBox="0 0 56 56" aria-hidden="true">
              <circle class="carrier-orbit" cx="28" cy="28" r="24" />
              <circle class="carrier-body" cx="28" cy="28" r="19" />
              <circle class="carrier-dot" cx="28" cy="4" r="3" />
              <text x="28" y="29" dominant-baseline="middle" text-anchor="middle">{fill(t.carrier, { n: String(q + 1) })}</text>
            </svg>
            <span class="carrier-label" aria-hidden="true">{fill(t.carrier, { n: String(q + 1) })}</span>
            {#if measured}<strong class="carrier-bit">{measured.word[q]}</strong>{/if}
          </li>
        {/each}
      </ol>
      <div class="register-preparation">
        <span class="eyebrow">{t.beforeMeasurement}</span>
        <strong class="register-formula">{#if preparation === "uniform"}{t.plusKet}<sup>{fill(t.tensorPower, { n: String(registerQubits) })}</sup>{:else}{ghzFormula}{/if}</strong>
        <p>{preparationNote}</p>
      </div>
      <div class="basis-heading">
        <strong>{fill(t.basisHeading, { dimension: String(register.dimension) })}</strong>
        <p class:desktop-basis-help={denseBasis}>{t.basisExplore}</p>
      </div>
      <div
        class="basis-grid" class:dense={denseBasis} style:--basis-columns={basisColumns}
        bind:this={basisGrid} role="group" aria-label={t.basisGridLabel}
      >
        {#each register.components as component}
          <button
            class="basis-cell" class:nonzero={component.amplitude !== 0}
            class:inspected={inspectedBasis === component.index} class:measured={measured?.index === component.index}
            data-basis={component.index} tabindex={inspectedBasis === component.index ? 0 : -1}
            aria-pressed={inspectedBasis === component.index}
            aria-label={fill(t.basisCell, { word: component.word, amplitude: amplitudeText(component.index), probability: probabilityFormat.format(component.probability) })}
            onpointerenter={() => (inspectedBasis = component.index)}
            onfocus={() => (inspectedBasis = component.index)} onclick={() => (inspectedBasis = component.index)} onkeydown={moveBasis}
          >
            {#if !denseBasis}
              <code aria-hidden="true">{fill(t.measuredWord, { word: component.word })}</code>
              <span aria-hidden="true">{fill(t.amplitudeLabel, { value: amplitudeText(component.index) })}</span>
            {:else}<span class="cell-dot" aria-hidden="true"></span>{/if}
          </button>
        {/each}
      </div>
      {#if denseBasis}
        <div class="mobile-basis">
          <div class="basis-navigation">
          <svg class="mobile-overview" viewBox="0 0 {basisColumns * 10} {(register.dimension / basisColumns) * 10}" role="img" aria-label={fill(t.basisOverviewLabel, { dimension: String(register.dimension), word: inspected.word })}>
            {#each register.components as component}
              <rect
                class="overview-cell" class:nonzero={component.amplitude !== 0} class:measured={measured?.index === component.index}
                x={(component.index % basisColumns) * 10 + 1} y={Math.floor(component.index / basisColumns) * 10 + 1}
                width="8" height="8" rx=".8"
              />
            {/each}
            <rect class="overview-group" x=".4" y={(mobileGroup * mobilePageSize / basisColumns) * 10 + .4} width={basisColumns * 10 - .8} height={(mobilePageSize / basisColumns) * 10 - .8} rx="1" />
            <rect class="overview-inspected" x={(inspectedBasis % basisColumns) * 10 + .6} y={Math.floor(inspectedBasis / basisColumns) * 10 + .6} width="8.8" height="8.8" rx="1" />
          </svg>
          <p class="mobile-overview-help">{t.basisOverviewHelp}</p>
          <div class="basis-group-controls">
            <button class="button secondary group-step" aria-label={t.basisPreviousGroup} onclick={() => chooseBasisGroup(mobileGroup - 1)}><span aria-hidden="true">←</span></button>
            <label class="basis-prefix-picker">
              <span>{t.basisGroupLabel}</span>
              <select value={mobileGroup} onchange={(event) => chooseBasisGroup(Number(event.currentTarget.value))}>
                {#each mobilePrefixes as prefix, group}<option value={group}>{prefix}</option>{/each}
              </select>
            </label>
            <button class="button secondary group-step" aria-label={t.basisNextGroup} onclick={() => chooseBasisGroup(mobileGroup + 1)}><span aria-hidden="true">→</span></button>
          </div>
          </div>
          <div class="basis-picker">
          <div class="mobile-picker-heading">
            <strong>{t.basisSuffixLabel}</strong>
            <span>{fill(t.basisGroupCounter, { current: String(mobileGroup + 1), total: String(mobilePrefixes.length) })}</span>
          </div>
          <div class="mobile-state-picker" style:--picker-columns={mobileColumns} bind:this={mobileBasisGrid} role="group" aria-label={t.basisMobileGridLabel}>
            {#each mobileComponents as component}
              <button
                class="mobile-state" class:nonzero={component.amplitude !== 0}
                class:inspected={inspectedBasis === component.index} class:measured={measured?.index === component.index}
                data-basis={component.index} tabindex={inspectedBasis === component.index ? 0 : -1}
                aria-pressed={inspectedBasis === component.index}
                aria-label={fill(t.basisCell, { word: component.word, amplitude: amplitudeText(component.index), probability: probabilityFormat.format(component.probability) })}
                onfocus={() => (inspectedBasis = component.index)} onclick={() => (inspectedBasis = component.index)}
                onkeydown={(event) => moveBasis(event, mobileColumns, mobileBasisGrid)}
              ><code aria-hidden="true">{component.word.slice(-mobilePageBits)}</code><span aria-hidden="true">{amplitudeText(component.index)}</span></button>
            {/each}
          </div>
          </div>
        </div>
      {/if}
      <div class="basis-inspector">
        <span class="inspector-caption">{t.basisSelected}</span>
        <strong>{fill(t.measuredWord, { word: inspected.word })}</strong>
        <span class="inspector-value"><small>{t.basisAmplitude}</small><span>{fill(t.amplitudeLabel, { value: amplitudeText(inspected.index) })}</span></span>
        <span class="inspector-value"><small>{t.basisProbability}</small><span>{fill(t.probabilityLabel, { value: probabilityFormat.format(inspected.probability) })}</span></span>
      </div>
      <div class="basis-legend">
        <span><i class="amplitude-key" aria-hidden="true"></i>{t.nonzeroLegend}</span>
        <span><i class="measurement-key" aria-hidden="true"></i>{t.measuredLegend}</span>
      </div>
      <div class="inline-register-measurement">{@render registerMeasurement()}</div>
      <p class="unit-note register-hint">{t.basisHint}</p>
    {:else if mode === "shots"}
      <div class="bench-heading">
        <h3>{t.shotHeading}</h3>
        <p>{t.shotLead}</p>
      </div>
      <div class="controls shot-controls" data-parameters>
        <label class="control-label range-label">
          <span>{fill(t.shotCount, { n: String(shots) })}</span>
          <input type="range" min={DEMO.minShots} max={DEMO.maxShots} step={DEMO.shotStep} value={shots} oninput={(event) => { shots = Number(event.currentTarget.value); replay(); }} />
        </label>
        <button class="button primary" onclick={replay}>{t.repeat}</button>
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
    {#if mode === "register"}
      <div class="tablet-register-panel">
        {@render registerControls()}
        {@render registerMeasurement()}
      </div>
      <div class="metric-pair register-metrics">
        <div class="readout small-readout"><span>{t.registerWidth}</span><strong>{registerQubits}</strong></div>
        <div class="readout small-readout"><span>{t.dimensionLabel}</span><strong>{fill(t.dimensionFormula, { sup: "⁰¹²³⁴⁵⁶⁷⁸"[registerQubits], n: String(register.dimension) })}</strong></div>
      </div>
      <p class="insight">{t.registerInsight}</p>
      <section class="resource-map" aria-label={t.resourcesTitle}>
        <h3 class="eyebrow">{t.resourcesTitle}</h3>
        <dl>
          <div><dt>{t.resourceCpu}</dt><dd>{t.resourceCpuNote}</dd></div>
          <div><dt>{t.resourceRegister}</dt><dd>{t.resourceRegisterNote}</dd></div>
          <div><dt>{t.resourceQpu}</dt><dd>{t.resourceQpuNote}</dd></div>
        </dl>
      </section>
      <p class="register-limit">{t.registerLimit}</p>
      <p class="side-note">{fill(t.protectionNote, { physical: String(CORRECTION_DEMO.physicalQubits) })}</p>
    {:else if mode === "shots"}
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
      {#if mode === "register"}
        <p class="tablet-context">{t.registerLead}</p>
        <p class="tablet-context">{preparationNote}</p>
        <p class="tablet-context">{t.basisHint}</p>
        {#if denseBasis}<p class="tablet-context">{t.basisOverviewHelp}</p>{/if}
        <p class="register-science-formula">{t.registerFormula}</p>
        <p>{t.registerScience}</p>
        <p>{t.registerProductScience}</p>
        <p>{t.registerMeasurementScience}</p>
        <p>{t.registerCompactScience}</p>
        <ul>
          <li><a href={SOURCES.register} target="_blank" rel="noreferrer">{t.sources.register}</a></li>
          <li><a href={SOURCES.correction} target="_blank" rel="noreferrer">{t.sources.correction}</a></li>
        </ul>
      {:else}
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
      {/if}
    </details>
  </aside>
</div>

<style>
  .architecture-lab { min-width: 0; }
  .bench { container: architecture-bench / inline-size; }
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
  .register-controls { display: grid; gap: .65rem; }
  .register-rack { display: flex; flex-wrap: wrap; justify-content: center; gap: .45rem; margin: 1.1rem 0 .8rem; padding: 0; list-style: none; }
  .register-rack li { display: grid; justify-items: center; gap: .15rem; width: 46px; }
  .register-rack svg { display: block; width: 100%; }
  .carrier-orbit { fill: none; stroke: color-mix(in srgb, var(--teal) 35%, var(--line)); stroke-width: 1; }
  .carrier-body { fill: color-mix(in srgb, var(--teal) 8%, var(--panel)); stroke: var(--teal); stroke-width: 1.5; }
  .carrier-dot { fill: var(--teal); }
  .register-rack text { fill: var(--ink); font-size: 15px; font-weight: 750; }
  .carrier-bit { display: grid; place-items: center; width: 1.3rem; height: 1.3rem; border-radius: .25rem; background: var(--ink); color: var(--paper); font-size: .85rem; }
  .register-preparation { text-align: center; }
  .register-preparation .eyebrow { font-size: .67rem; }
  .register-formula { display: block; margin-top: .35rem; font-size: clamp(.95rem, 2.4vw, 1.2rem); overflow-wrap: anywhere; }
  .register-preparation p { max-width: 35rem; margin: .55rem auto 0; color: var(--muted); font-size: .77rem; line-height: 1.55; }
  .basis-heading { margin-top: 1.1rem; text-align: center; }
  .basis-heading > strong { font-size: .84rem; }
  .basis-heading p { margin: .35rem 0 .7rem; font-size: .72rem; color: var(--muted); line-height: 1.5; }
  .basis-grid { display: grid; grid-template-columns: repeat(var(--basis-columns), minmax(0, 1fr)); gap: .35rem; max-width: 28rem; margin: 0 auto; }
  .basis-grid.dense { max-width: 22rem; gap: 3px; }
  .basis-cell { display: grid; place-content: center; gap: .25rem; min-width: 0; min-height: 44px; padding: .5rem .15rem; border: 1px solid var(--line); border-radius: .3rem; color: var(--muted); background: var(--panel); cursor: pointer; }
  .basis-cell.nonzero { background: color-mix(in srgb, var(--teal) 12%, var(--panel)); border-color: color-mix(in srgb, var(--teal) 45%, var(--line)); color: var(--ink); }
  .basis-cell code { font-size: .8rem; white-space: nowrap; }
  .basis-cell > span { font-size: .64rem; }
  .basis-grid.dense .basis-cell { aspect-ratio: 1; min-height: 0; padding: 0; border-radius: 2px; }
  .basis-grid.dense .basis-cell.nonzero { background: color-mix(in srgb, var(--teal) 48%, var(--panel)); }
  .basis-cell.inspected { outline: 2px solid var(--ink); outline-offset: 1px; z-index: 1; }
  .basis-cell.measured { background: var(--accent) !important; color: var(--paper); border-color: var(--accent); }
  .cell-dot { width: 3px; height: 3px; border-radius: 50%; background: var(--line); }
  .nonzero .cell-dot { background: var(--teal); }
  .measured .cell-dot { background: var(--paper); }
  .basis-inspector { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: center; gap: .3rem .85rem; padding: .75rem .25rem .45rem; font-variant-numeric: tabular-nums; }
  .basis-inspector strong { font-family: var(--font-mono, monospace); font-size: 1.1rem; }
  .basis-inspector > span { font-size: .75rem; color: var(--muted); }
  .inspector-caption, .inspector-value small, .mobile-basis, .carrier-label, .tablet-context, .tablet-register-panel { display: none; }
  .basis-legend { display: flex; flex-wrap: wrap; justify-content: center; gap: .3rem .85rem; color: var(--muted); font-size: .65rem; }
  .basis-legend > span { display: inline-flex; align-items: center; gap: .3rem; }
  .amplitude-key, .measurement-key { display: inline-block; width: .55rem; height: .55rem; border-radius: 2px; background: var(--teal); }
  .measurement-key { background: var(--accent); }
  .register-measurement { display: flex; flex-wrap: wrap; gap: .65rem 1rem; align-items: center; border-top: 1px solid var(--line); padding-top: .9rem; margin-top: .9rem; }
  .register-measurement .button { font-size: .8rem; }
  .register-result { display: grid; gap: .2rem; min-height: 2.5rem; align-content: center; }
  .register-result strong { font-family: var(--font-mono, monospace); font-size: 1.05rem; }
  .register-result > span { color: var(--muted); font-size: .7rem; }
  .register-measurement > p { flex-basis: 100%; font-size: .74rem; color: var(--muted); line-height: 1.5; margin: 0; }
  .measurement-history { display: flex; flex-wrap: wrap; align-items: center; gap: .3rem; width: 100%; color: var(--muted); }
  .measurement-history > span { width: 100%; font-size: .65rem; }
  .measurement-history code { font-size: .7rem; border: 1px solid var(--line); padding: .15rem .3rem; border-radius: .25rem; }
  .register-metrics { grid-template-columns: .8fr 1.2fr; }
  .register-metrics .readout strong { font-size: clamp(1.3rem, 3vw, 1.65rem); }
  .resource-map h3 { margin: 0; font-size: .7rem; }
  .resource-map dl { margin: .55rem 0 0; }
  .resource-map dl > div { border-left: 3px solid var(--line); padding-left: .65rem; margin-top: .8rem; }
  .resource-map dl > div:nth-child(2) { border-color: var(--teal); }
  .resource-map dl > div:nth-child(3) { border-color: var(--purple); }
  .resource-map dt { font-weight: 750; font-size: .8rem; }
  .resource-map dd { margin: .25rem 0 0; color: var(--muted); font-size: .74rem; line-height: 1.5; }
  .register-limit { font-size: .78rem; line-height: 1.6; border-top: 1px solid var(--line); padding-top: .8rem; }
  .register-science-formula { font-family: var(--font-mono, monospace); overflow-wrap: anywhere; }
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
  @media (max-width: 1180px), (any-pointer: coarse) {
    .resource-map dt, .resource-map dd, .side-note { font-size: .875rem; }
    .basis-grid.dense, .desktop-basis-help { display: none; }
    .mobile-basis { display: block; margin-top: .75rem; }
    .mobile-overview { display: block; width: min(100%, 14rem); height: auto; margin: 0 auto; }
    .overview-cell { fill: var(--panel); stroke: var(--line); stroke-width: .4; }
    .overview-cell.nonzero { fill: color-mix(in srgb, var(--teal) 48%, var(--panel)); stroke: var(--teal); }
    .overview-cell.measured { fill: var(--accent); stroke: var(--accent); }
    .overview-group { fill: none; stroke: var(--purple); stroke-width: .8; }
    .overview-inspected { fill: none; stroke: var(--ink); stroke-width: 1.1; }
    .mobile-overview-help { margin: .65rem auto .85rem; max-width: 25rem; font-size: .82rem; line-height: 1.5; text-align: center; color: var(--muted); }
    .basis-group-controls { display: grid; grid-template-columns: 48px minmax(0, 1fr) 48px; align-items: end; gap: .5rem; max-width: 25rem; margin: 0 auto; }
    .group-step { width: 48px; min-height: 48px; padding: 0; font-size: 1.3rem; }
    .basis-prefix-picker { display: grid; gap: .3rem; min-width: 0; font-size: .82rem; color: var(--muted); }
    .basis-prefix-picker select { width: 100%; min-width: 0; min-height: 48px; padding: .5rem; font-size: 1rem; font-family: var(--font-mono, monospace); color: var(--ink); }
    .mobile-picker-heading { display: flex; flex-wrap: wrap; justify-content: space-between; gap: .25rem .6rem; max-width: 25rem; margin: .85rem auto .5rem; font-size: .82rem; }
    .mobile-picker-heading > span { font-size: .75rem; color: var(--muted); }
    .mobile-state-picker { display: grid; grid-template-columns: repeat(var(--picker-columns), minmax(44px, 1fr)); gap: .5rem; max-width: 25rem; margin: 0 auto; }
    .mobile-state { display: grid; place-content: center; gap: .25rem; min-width: 44px; min-height: 56px; padding: .35rem .1rem; border: 1px solid var(--line); border-radius: .4rem; color: var(--muted); background: var(--panel); }
    .mobile-state.nonzero { background: color-mix(in srgb, var(--teal) 12%, var(--panel)); border-color: color-mix(in srgb, var(--teal) 45%, var(--line)); color: var(--ink); }
    .mobile-state.inspected { outline: 2px solid var(--ink); outline-offset: 1px; color: var(--ink); }
    .mobile-state.measured { background: var(--accent); color: var(--paper); border-color: var(--accent); }
    .mobile-state code { font-size: 1rem; white-space: nowrap; }
    .mobile-state > span { font-size: .78rem; }
    .basis-inspector { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .5rem .75rem; max-width: 25rem; margin: .85rem auto .65rem; padding: .85rem; border: 1px solid var(--line); border-radius: .6rem; background: var(--paper); text-align: center; }
    .basis-inspector .inspector-caption { display: block; grid-column: 1 / -1; color: var(--muted); font-size: .78rem; }
    .basis-inspector > strong { grid-column: 1 / -1; font-size: 1.5rem; overflow-wrap: anywhere; }
    .basis-inspector .inspector-value { display: grid; gap: .2rem; color: var(--ink); font-size: 1rem; }
    .inspector-value small { display: block; color: var(--muted); font-size: .75rem; }
    .basis-legend { font-size: .75rem; }
    .register-result strong { font-size: 1.15rem; }
    .register-result > span, .register-measurement > p { font-size: .82rem; }
  }
  @media (min-width: 740px) and (max-width: 1180px), (min-width: 740px) and (any-pointer: coarse) {
    .inline-register-controls, .inline-register-measurement { display: none; }
    .tablet-register-panel { display: grid; gap: .75rem; min-width: 0; }
    .tablet-register-panel .register-controls .range-label { grid-template-columns: minmax(0, 1fr); }
    .tablet-register-panel .register-controls .button { font-size: .875rem; padding-inline: .65rem; }
    .tablet-register-panel .register-measurement { margin: 0; padding-top: .75rem; }
    .tablet-register-panel .register-measurement > .button { width: 100%; min-height: 48px; font-size: .875rem; }
    .tablet-register-panel .register-result { width: 100%; }
    .architecture-controls > .control-row:first-child { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .4rem; }
    .architecture-controls > .control-row:first-child .button { min-height: 52px; padding: .5rem .3rem; font-size: .875rem; }
    .bench-heading { margin-top: .8rem; }
    .register-heading p, .register-preparation > p, .register-hint { display: none; }
    .tablet-context { display: block; }
    .register-controls .range-label { grid-template-columns: minmax(0, 1fr) minmax(96px, .85fr); align-items: center; gap: .6rem; font-size: .875rem; }
    .register-controls { gap: .45rem; }
    .register-rack { gap: .35rem; margin-block: .6rem; }
    .register-rack li { width: 36px; }
    .register-rack svg { display: none; }
    .carrier-label { display: grid; place-items: center; width: 36px; height: 36px; border: 1.5px solid var(--teal); border-radius: 50%; background: color-mix(in srgb, var(--teal) 8%, var(--panel)); font-size: .875rem; font-weight: 700; }
    .carrier-bit { font-size: .875rem; }
    .basis-heading { margin-top: .65rem; }
    .mobile-basis { display: grid; grid-template-columns: 112px minmax(0, 1fr); align-items: center; gap: .5rem .75rem; margin-top: .6rem; }
    .basis-navigation, .basis-picker { display: contents; }
    .mobile-overview { grid-column: 1; grid-row: 1 / 3; width: 100%; }
    .mobile-overview-help { display: none; }
    .basis-group-controls { grid-column: 2; grid-row: 1; width: 100%; gap: .35rem; }
    .mobile-picker-heading { grid-column: 2; grid-row: 2; width: 100%; margin: 0; font-size: .875rem; }
    .mobile-picker-heading > span { font-size: .875rem; }
    .mobile-state-picker { grid-column: 1 / -1; grid-row: 3; width: 100%; max-width: none; }
    .basis-inspector { grid-template-columns: minmax(0, 1.3fr) repeat(2, minmax(0, 1fr)); align-items: center; gap: .2rem .5rem; max-width: none; margin-block: .6rem; padding: .6rem; }
    .basis-inspector .inspector-caption { grid-column: 1; grid-row: 1; font-size: .875rem; }
    .basis-inspector > strong { grid-column: 1; grid-row: 2; font-size: 1.05rem; }
    .basis-inspector .inspector-value { grid-row: 1 / 3; }
    .basis-inspector .inspector-value:nth-last-child(2) { grid-column: 2; }
    .basis-inspector .inspector-value:last-child { grid-column: 3; }
    .inspector-value small, .basis-legend, .register-measurement > p { font-size: .875rem; }
    .register-measurement { margin-top: .6rem; padding-top: .6rem; }
    .shot-controls { grid-template-columns: minmax(0, 1fr) auto; align-items: end; gap: .75rem; }
    @container architecture-bench (min-width: 500px) {
      .mobile-basis { grid-template-columns: minmax(0, .85fr) minmax(0, 1.15fr); gap: 1rem; align-items: start; }
      .basis-navigation, .basis-picker { display: block; min-width: 0; }
      .basis-navigation { grid-column: 1; }
      .basis-picker { grid-column: 2; }
      .mobile-overview { width: min(100%, 14rem); }
      .basis-group-controls { margin-top: .65rem; }
      .mobile-picker-heading { margin-bottom: .5rem; }
    }
  }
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
