export const LAB_IDS = ["qubit", "atoms", "species", "correlation", "grover", "architecture", "correction", "cost"] as const;
export type LabId = (typeof LAB_IDS)[number];
export type Route = { page: "home" | "catalog" } | { page: "experiment"; mode: "story" | "lab"; id: LabId };

const legacy: Record<string, LabId | "home"> = {
  prologue: "home", "chapter-1": "cost", "chapter-2": "grover", "chapter-3": "architecture",
  "chapter-4": "cost", "chapter-5": "qubit", "chapter-6": "grover", "chapter-7": "cost",
  "chapter-8": "cost", "chapter-9": "species", finale: "cost",
};

export function parseRoute(hash: string): Route {
  const value = hash.replace(/^#\/?/, "").split("?")[0];
  if (!value || value === "home") return { page: "home" };
  if (value === "laboratory") return { page: "catalog" };
  if (Object.hasOwn(legacy, value)) return legacy[value] === "home" ? { page: "home" } : { page: "experiment", mode: "lab", id: legacy[value] as LabId };
  const [mode, id] = value.split("/");
  if ((mode === "story" || mode === "lab") && LAB_IDS.includes(id as LabId)) return { page: "experiment", mode, id: id as LabId };
  return { page: "home" };
}

export function labLink(id: LabId, mode: "story" | "lab" = "lab"): string {
  return "#" + mode + "/" + id;
}

export function neighbour(id: LabId, direction: -1 | 1): LabId | null {
  return LAB_IDS[LAB_IDS.indexOf(id) + direction] ?? null;
}

export type Notebook = Partial<Record<LabId, string[]>>;
export const NOTEBOOK_KEY = "tsena-kubita:lab:v2";

export function readNotebook(raw: string | null): Notebook {
  try {
    const data: unknown = JSON.parse(raw ?? "{}");
    if (!data || typeof data !== "object" || Array.isArray(data)) return {};
    const out: Notebook = {};
    for (const id of LAB_IDS) {
      const entries = (data as Record<string, unknown>)[id];
      if (Array.isArray(entries)) out[id] = [...new Set(entries.filter((s): s is string => typeof s === "string" && s.length <= 160))].slice(0, 40);
    }
    return out;
  } catch { return {}; }
}

export function discover(book: Notebook, lab: LabId, observation: string): Notebook {
  const list = book[lab] ?? [];
  if (!observation || list.includes(observation) || list.length >= 40) return book;
  return { ...book, [lab]: [...list, observation] };
}
