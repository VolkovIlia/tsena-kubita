import { describe, expect, it } from "vitest";
import { LAB_IDS, discover, labLink, neighbour, parseRoute, readNotebook } from "./navigation";

describe("open laboratory navigation", () => {
  it("every laboratory can be entered directly without progress", () => {
    for (const id of LAB_IDS) for (const mode of ["story", "lab"] as const) expect(parseRoute(labLink(id, mode))).toEqual({ page: "experiment", id, mode });
  });
  it("preserves meaningful old bookmarks and safely handles unknown ones", () => {
    expect(parseRoute("#chapter-5")).toEqual({ page: "experiment", mode: "lab", id: "qubit" });
    expect(parseRoute("#finale")).toEqual({ page: "experiment", mode: "lab", id: "cost" });
    expect(parseRoute("#unknown")).toEqual({ page: "home" });
    for (const hash of ["#constructor", "#toString", "#__proto__"]) expect(parseRoute(hash)).toEqual({ page: "home" });
    expect(neighbour("qubit", -1)).toBeNull();
    expect(neighbour("cost", 1)).toBeNull();
  });
  it("corrupt storage cannot break entry or inject unknown lab keys", () => {
    expect(readNotebook("{bad")).toEqual({});
    expect(readNotebook('{"qubit":["phase",17,"phase"],"evil":["x"]}')).toEqual({ qubit: ["phase"] });
    expect(readNotebook("null")).toEqual({});
  });
  it("observations are idempotent and do not mutate saved progress", () => {
    const before = { qubit: ["phase"] };
    const next = discover(before, "qubit", "mixture");
    expect(before.qubit).toEqual(["phase"]);
    expect(next.qubit).toEqual(["phase", "mixture"]);
    expect(discover(next, "qubit", "phase")).toBe(next);
  });
});
