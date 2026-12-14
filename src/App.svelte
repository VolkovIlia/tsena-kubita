<script lang="ts">
  import ArrowIcon from "./lab/ArrowIcon.svelte";
  import { onMount } from "svelte";
  import { laboratory as t } from "./i18n/ru/laboratory";
  import QubitLab from "./lab/QubitLab.svelte";
  import AtomLab from "./lab/AtomLab.svelte";
  import SpeciesLab from "./lab/SpeciesLab.svelte";
  import CorrelationLab from "./lab/CorrelationLab.svelte";
  import GroverLab from "./lab/GroverLab.svelte";
  import ArchitectureLab from "./lab/ArchitectureLab.svelte";
  import CorrectionLab from "./lab/CorrectionLab.svelte";
  import CostLab from "./lab/CostLab.svelte";
  import { LabAudio } from "./lab/audio";
  import { LAB_IDS, NOTEBOOK_KEY, discover, labLink, neighbour, parseRoute, readNotebook, type LabId, type Notebook, type Route } from "./lab/navigation";
  import { phaseOutputProbability, INTRO_PHASE_STEP } from "./model/intro";

  let route = $state<Route>({ page: "home" });
  let visited = $state<LabId[]>([]);
  let book = $state<Notebook>({});
  let notebookOpen = $state(false);
  let toast = $state(false);
  let theme = $state<"light" | "dark">("light");
  let ready = $state(false);
  let music = $state(false);
  let effects = $state(false);
  let musicLevel = $state(18);
  let effectsLevel = $state(24);
  let audioError = $state(false);
  let heroPhase = $state(0);
  const heroProbability = $derived(phaseOutputProbability(heroPhase));
  const audio = new LabAudio();
  const components = { qubit: QubitLab, atoms: AtomLab, species: SpeciesLab, correlation: CorrelationLab, grover: GroverLab, architecture: ArchitectureLab, correction: CorrectionLab, cost: CostLab };
  const featured: LabId[] = ["qubit", "species", "architecture"];
  const observed = $derived(LAB_IDS.filter((id) => (book[id]?.length ?? 0) > 0));
  let toastTimer: ReturnType<typeof setTimeout>;

  function navigate() {
    const next = parseRoute(location.hash);
    if (next.page === "experiment" && !visited.includes(next.id)) visited = [...visited, next.id];
    route = next;
    notebookOpen = false;
    requestAnimationFrame(() => {
      window.scrollTo({ top: 0, behavior: "instant" });
      document.querySelector<HTMLElement>("main section:not([hidden]) h1")?.focus({ preventScroll: true });
    });
  }

  function jumpToExperiment(part: "model" | "controls") {
    const active = document.querySelector<HTMLElement>(".experiment-page:not([hidden])");
    const inlineControls = Array.from(active?.querySelectorAll<HTMLElement>("[data-parameters]") ?? [])
      .find((element) => element.getClientRects().length > 0);
    const target = part === "model"
      ? active?.querySelector<HTMLElement>(".bench")
      : inlineControls ?? active?.querySelector<HTMLElement>(".lab-side");
    if (!target) return;
    target.tabIndex = -1;
    target.focus({ preventScroll: true });
    target.scrollIntoView({
      block: "start",
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }

  function record(id: LabId, observation: string) {
    const next = discover(book, id, observation);
    if (next === book) return;
    const first = !book[id]?.length;
    book = next;
    if (first) {
      audio.discovery();
      toast = true;
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => (toast = false), 3500);
    }
  }

  async function toggleMusic() {
    try { await audio.unlock(); music = !music; audio.setMusic(music); audioError = false; }
    catch { audioError = true; music = false; }
  }

  async function toggleEffects() {
    try { await audio.unlock(); effects = !effects; audio.setEffects(effects); audioError = false; }
    catch { audioError = true; effects = false; }
  }

  $effect(() => {
    if (!ready) return;
    document.documentElement.dataset.theme = theme;
    audio.setVolumes(musicLevel / 100, effectsLevel / 100);
    try {
      localStorage.setItem(NOTEBOOK_KEY, JSON.stringify(book));
      localStorage.setItem("tsena-kubita:settings:v2", JSON.stringify({ theme, musicLevel, effectsLevel }));
    } catch { /* The laboratory also works with unavailable storage. */ }
  });

  onMount(() => {
    try {
      book = readNotebook(localStorage.getItem(NOTEBOOK_KEY));
      const settings = JSON.parse(localStorage.getItem("tsena-kubita:settings:v2") ?? "{}");
      theme = settings?.theme === "dark" || settings?.theme === "light" ? settings.theme : matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
      if (Number.isFinite(settings?.musicLevel)) musicLevel = Math.max(0, Math.min(50, settings.musicLevel));
      if (Number.isFinite(settings?.effectsLevel)) effectsLevel = Math.max(0, Math.min(50, settings.effectsLevel));
    } catch { theme = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"; }
    ready = true;
    navigate();
    const visibility = () => audio.setVisible(!document.hidden);
    window.addEventListener("hashchange", navigate);
    document.addEventListener("visibilitychange", visibility);
    return () => { window.removeEventListener("hashchange", navigate); document.removeEventListener("visibilitychange", visibility); clearTimeout(toastTimer); audio.destroy(); };
  });
</script>

<svelte:head>
  <title>{route.page === "experiment" ? t.chapters[route.id].title + " — " : ""}{t.title}</title>
  <meta name="description" content="Открытая интерактивная лаборатория квантовых вычислений. Фаза, запутанность, битва атомов, квантовые процессоры и цена правильного ответа." />
</svelte:head>

<a href="#main-content" class="skip-link" onclick={(event) => { event.preventDefault(); document.getElementById("main-content")?.focus(); }}>{t.skipContent}</a>
<div class="app-shell" class:has-mobile-nav={route.page === "experiment"}>
  <header class="app-header">
    <a class="wordmark" href="#home" aria-label={t.title + ". " + t.home}><span class="brand-symbol" aria-hidden="true">q<span>·</span></span><span>{t.title}<small>{t.edition}</small></span></a>
    <nav class="header-nav" aria-label={t.labs}>
      <a href="#laboratory" class:active={route.page === "catalog"}>{t.labs}</a>
      <button class="nav-button" class:active={notebookOpen} aria-expanded={notebookOpen} aria-controls="notebook" onclick={() => (notebookOpen = !notebookOpen)}>{t.notebook}<span class="count">{observed.length}</span></button>
      <details class="sound-menu">
        <summary><span class:playing={music} class="sound-dot" aria-hidden="true"></span>{t.sound}</summary>
        <div class="sound-panel">
          <strong>{t.audioTitle}</strong>
          <button class="button secondary" aria-pressed={music} onclick={toggleMusic}>{music ? t.musicStop : t.musicStart}</button>
          <label class="control-label">{t.musicVolume}<input type="range" min="0" max="50" step="1" bind:value={musicLevel} /></label>
          <button class="button secondary" aria-pressed={effects} onclick={toggleEffects}>{t.effects}<span aria-hidden="true">{effects ? " ✓" : " ○"}</span></button>
          <label class="control-label">{t.effectsVolume}<input type="range" min="0" max="50" step="1" bind:value={effectsLevel} /></label>
          <p class="muted small">{t.audioHint}</p>
          {#if audioError}<p role="status">{t.audioUnavailable}</p>{/if}
        </div>
      </details>
      <button class="theme-button" aria-label={t.theme} onclick={() => (theme = theme === "dark" ? "light" : "dark")}><span aria-hidden="true">◐</span></button>
    </nav>
  </header>

  {#if notebookOpen}
    <aside id="notebook" class="notebook" aria-label={t.notebookTitle}>
      <div class="notebook-heading"><h2>{t.notebookTitle}</h2><button class="button secondary" onclick={() => (notebookOpen = false)}>{t.notebookClose}</button></div>
      {#if observed.length === 0}<p>{t.notebookEmpty}</p>{:else}
        <div class="notebook-grid">{#each observed as id}<a href={labLink(id)}><span class="eyebrow">{t.chapters[id].tag}</span><strong>{t.chapters[id].title}</strong><p>{t.chapters[id].takeaway}</p></a>{/each}</div>
      {/if}
      <p class="muted small">{t.notebookHint}</p>
    </aside>
  {/if}

  <main id="main-content" tabindex="-1">
    <section class="home-page" hidden={route.page !== "home"}>
      <div class="hero">
        <div class="hero-copy">
          <p class="eyebrow hero-kicker"><span class="tiny-rule"></span>{t.heroKicker}</p>
          <h1 tabindex="-1">{t.heroTitle[0]}<br /><span>{t.heroTitle[1]}</span></h1>
          <p class="hero-lead">{t.heroLead}</p>
          <div class="hero-actions"><a class="button primary" href={labLink("qubit", "story")}>{t.heroAction}<span aria-hidden="true"><ArrowIcon /></span></a><a class="text-link" href="#laboratory">{t.heroExplore}<span aria-hidden="true">→</span></a></div>
          <p class="hero-hint">{t.heroHint}</p>
        </div>
        <div class="hero-experiment">
          <div class="bench-coordinate" aria-hidden="true">01 / ψ</div>
          <svg class="hero-device" viewBox="0 0 540 330" role="img" aria-label={t.heroDevice}>
            <defs><marker id="hero-arrow" markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto"><path d="M0 0 L6 3 L0 6" fill="var(--teal)" /></marker></defs>
            <path d="M50 165 H490 M140 55 V275" class="construction" />
            <circle cx="140" cy="165" r="81" class="orbit" />
            <circle cx="140" cy="165" r="105" class="outer-orbit" />
            <line x1="140" y1="165" x2={140 + 70 * Math.cos(heroPhase * Math.PI / 180)} y2={165 - 70 * Math.sin(heroPhase * Math.PI / 180)} class="phase-needle" marker-end="url(#hero-arrow)" />
            <circle cx="140" cy="165" r="7" class="core-dot" />
            <path d="M245 165 C300 165 300 90 365 90 H404 M245 165 C300 165 300 240 365 240 H404" class="beam" />
            <rect x="285" y="139" width="53" height="53" rx="8" class="h-gate" /><text x="311" y="175" class="gate-letter" text-anchor="middle">H</text>
            <circle cx="448" cy="90" r="39" class="detector" style:fill={"color-mix(in srgb, var(--teal) " + heroProbability * 60 + "%, var(--panel))"} />
            <circle cx="448" cy="240" r="39" class="detector" style:fill={"color-mix(in srgb, var(--accent) " + (1 - heroProbability) * 60 + "%, var(--panel))"} />
            <text x="448" y="100" class="detector-number" text-anchor="middle">0</text><text x="448" y="250" class="detector-number" text-anchor="middle">1</text>
            <text x="140" y="311" class="phase-letter" text-anchor="middle">φ = {heroPhase}°</text>
          </svg>
          <div class="hero-result"><span>{t.heroProbability}</span><strong>{Math.round(heroProbability * 100)}<small>%</small></strong></div>
          <button class="button secondary phase-button" onclick={() => (heroPhase = (heroPhase + INTRO_PHASE_STEP) % 360)}>{t.heroTurn}<span aria-hidden="true">↻</span></button>
          <p class="hero-caption">{t.heroFootnote}</p>
        </div>
      </div>
      <div class="chapter-preview">{#each featured as id, i}<a href={labLink(id)} style:--lab-color={"var(--" + t.chapters[id].color + ")"}><span class="preview-number">0{i + 1}</span><span><span class="eyebrow">{t.chapters[id].tag}</span><strong>{t.chapters[id].title}</strong></span><span aria-hidden="true"><ArrowIcon /></span></a>{/each}</div>
    </section>

    <section class="catalog-page" hidden={route.page !== "catalog"}>
      <div class="page-heading"><p class="eyebrow">{t.catalogKicker}</p><h1 tabindex="-1">{t.catalogTitle}</h1><p>{t.catalogLead}</p></div>
      <div class="catalog-grid">{#each LAB_IDS as id, i}
        <a class="lab-card" href={labLink(id)} style:--lab-color={"var(--" + t.chapters[id].color + ")"}>
          <div class="card-top"><span class="lab-index">{String(i + 1).padStart(2, "0")}</span><span class="eyebrow">{t.chapters[id].tag}</span><span class="card-arrow" aria-hidden="true"><ArrowIcon /></span></div>
          <div class="card-illustration" aria-hidden="true"><span>{t.chapters[id].symbol}</span><i></i><i></i><i></i></div>
          <h2>{t.chapters[id].title}</h2><p>{t.chapters[id].description}</p>
          <span class="card-status" class:observed={(book[id]?.length ?? 0) > 0}>{(book[id]?.length ?? 0) > 0 ? "✓ " + t.observed : t.open + " →"}</span>
        </a>
      {/each}</div>
    </section>

    {#each visited as id}
      {@const active = route.page === "experiment" && route.id === id}
      {@const mode = route.page === "experiment" ? route.mode : "lab"}
      {@const Component = components[id]}
      {@const prev = neighbour(id, -1)}
      {@const next = neighbour(id, 1)}
      <section class="experiment-page" hidden={!active} style:--lab-color={"var(--" + t.chapters[id].color + ")"} aria-label={t.chapters[id].title}>
        <div class="experiment-heading">
          <div class="experiment-context"><a href="#laboratory">{t.labs}</a><span aria-hidden="true">/</span><span>{String(LAB_IDS.indexOf(id) + 1).padStart(2, "0")} · {t.chapters[id].tag}</span><span class="mode-label">{mode === "story" ? t.story : t.free}</span></div>
          <h1 tabindex="-1">{t.chapters[id].title}</h1><p>{t.chapters[id].question}</p>
          <nav class="route-dots" aria-label={t.labs}>{#each LAB_IDS as step, stepIndex}<a class:current={step === id} href={labLink(step, mode)} aria-label={t.chapters[step].title} title={t.chapters[step].title} aria-current={step === id ? "step" : undefined}><span class="route-number" aria-hidden="true">{stepIndex + 1}</span><span class="route-mark" aria-hidden="true"></span></a>{/each}</nav>
        </div>
        <Component onDiscover={(observation: string) => record(id, observation)} />
        <nav class="experiment-footer" aria-label={t.story}>
          {#if prev}<a class="text-link" href={labLink(prev, mode)}><span aria-hidden="true">←</span>{t.previous}</a>{:else}<a class="text-link" href="#laboratory">{t.labs}</a>{/if}
          <span class="muted small">{t.skip}</span>
          <a class="button primary" href={next ? labLink(next, mode) : "#laboratory"}>{next ? t.next : t.finish}<span aria-hidden="true">→</span></a>
        </nav>
      </section>
    {/each}
  </main>
  <footer class="site-footer"><p>{t.footer}</p><div><span>{t.version}</span><a href="https://github.com/VolkovIlia/tsena-kubita" target="_blank" rel="noreferrer">{t.source}<span class="sr-only"> · {t.newPage}</span> <ArrowIcon /></a></div></footer>
</div>
{#if route.page === "experiment"}
  <nav class="mobile-lab-nav" aria-label={t.mobileNavigation}>
    <button onclick={() => jumpToExperiment("model")}>{t.mobileModel}</button>
    <button onclick={() => jumpToExperiment("controls")}>{t.mobileControls}</button>
    <a href="#laboratory">{t.labs}</a>
  </nav>
{/if}
{#if toast}<div class="discovery-toast" role="status"><span aria-hidden="true">✦</span>{t.toast}</div>{/if}
