import { describe, expect, it } from "vitest";
import { applyLocal, parseLocal, withLocal } from "../ui/backupLocal";
import { LAYOUTS_KEY, MAX_LAYOUTS, cleanLayouts, cleanSetup, deleteNamed, findNamed, loadLayouts, pineFlags, renameNamed, saveNamed, storeLayouts, type ChartSetup, type NamedLayout } from "./layouts";
import { cleanPanes } from "./panes";
import type { PineScript } from "../pine/pineScripts";
import { STUDIES } from "../studies/studies";
import { cleanSettings } from "../studies/studySettings";

function fake(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
}

function setup(patch: Partial<ChartSetup> = {}): ChartSetup {
  const settings = cleanSettings(null);
  settings.extras.push({ key: "sma-2", study: "sma", params: { period: 50 }, tf: "chart" } as (typeof settings.extras)[number]);
  return cleanSetup({
    symbol: "nvda/spy",
    range: "5y",
    interval: "1wk",
    mode: "heikin",
    studies: { [STUDIES[0].id]: true, nope: true },
    study_settings: settings,
    panes: cleanPanes(null),
    split: true,
    sync_range: true,
    grid: { grid: "6-grid", panes: [{ symbol: "AAPL-MSFT", range: "1y", interval: "1d" }] },
    pine_on: [2, "x", 5],
    ...patch,
  })!;
}

const script = (id: number, on: boolean): PineScript => ({ id, name: `S${id}`, source: "", inputs: {}, styles: {}, on });

describe("cleanSetup", () => {
  it("keeps a valid setup and normalizes the symbol", () => {
    const s = setup();
    expect(s.symbol).toBe("NVDA/SPY");
    expect(s).toMatchObject({ range: "5y", interval: "1wk", mode: "heikin", split: true, sync_range: true, pine_on: [2, 5] });
    expect(s.studies[STUDIES[0].id]).toBe(true);
    expect("nope" in s.studies).toBe(false);
    expect(s.grid).toEqual({ grid: "6-grid", panes: [{ symbol: "AAPL-MSFT", range: "1y", interval: "1d" }] });
    expect(s.study_settings.extras.map((x) => x.key)).toContain("sma-2");
  });
  it("needs a symbol and fills defaults for the rest", () => {
    expect(cleanSetup({})).toBeNull();
    expect(cleanSetup(null)).toBeNull();
    const s = cleanSetup({ symbol: "AAPL", range: "bad", mode: "bad", grid: 3 })!;
    expect(s).toMatchObject({ symbol: "AAPL", range: "1y", mode: "candles", split: false, pine_on: [], grid: { grid: "side", panes: [] } });
    expect(Object.values(s.studies).every((v) => v === false)).toBe(true);
  });
  it("round-trips a snapshot through JSON", () => {
    const s = setup();
    expect(cleanSetup(JSON.parse(JSON.stringify(s)))).toEqual(s);
  });
});

const one = saveNamed([], " Earnings  week ", setup()) as NamedLayout[];

describe("named layouts", () => {
  it("saves under a cleaned name and overwrites the same name in place", () => {
    expect(one.map((l) => l.name)).toEqual(["Earnings week"]);
    const two = saveNamed(one, "Daily", setup({ symbol: "AAPL" })) as NamedLayout[];
    const over = saveNamed(two, "earnings WEEK", setup({ symbol: "MSFT" })) as NamedLayout[];
    expect(over.map((l) => [l.name, l.symbol])).toEqual([["Earnings week", "MSFT"], ["Daily", "AAPL"]]);
    expect(saveNamed(one, "  ", setup())).toBe("Name the layout first");
  });
  it("caps the number of layouts", () => {
    let list: NamedLayout[] = [];
    for (let i = 0; i < MAX_LAYOUTS; i++) list = saveNamed(list, `L${i}`, setup()) as NamedLayout[];
    expect(saveNamed(list, "more", setup())).toBe(`Up to ${MAX_LAYOUTS} layouts`);
    expect(Array.isArray(saveNamed(list, "L3", setup()))).toBe(true);
  });
  it("renames, refusing a name already taken, and deletes", () => {
    const two = saveNamed(one, "Daily", setup()) as NamedLayout[];
    expect((renameNamed(two, "daily", "Swing") as NamedLayout[]).map((l) => l.name)).toEqual(["Earnings week", "Swing"]);
    expect((renameNamed(two, "Daily", "DAILY") as NamedLayout[])[1].name).toBe("DAILY");
    expect(renameNamed(two, "Daily", "earnings week")).toBe("A layout named earnings week already exists");
    expect(renameNamed(two, "Daily", "")).toBe("Name the layout first");
    expect(deleteNamed(two, "EARNINGS WEEK").map((l) => l.name)).toEqual(["Daily"]);
    expect(findNamed(two, " daily ")?.name).toBe("Daily");
    expect(findNamed(two, "none")).toBeNull();
  });
  it("reports a failed write", () => {
    expect(storeLayouts(fake(), one)).toBe(true);
    expect(storeLayouts({ ...fake(), setItem: () => { throw new DOMException("full", "QuotaExceededError"); } }, one)).toBe(false);
  });
  it("loads from storage, dropping bad and duplicate entries", () => {
    const store = fake();
    storeLayouts(store, one);
    expect(loadLayouts(store)).toEqual(one);
    expect(loadLayouts(fake({ [LAYOUTS_KEY]: "{bad" }))).toEqual([]);
    expect(cleanLayouts([{ name: "A", symbol: "X" }, { name: "a", symbol: "Y" }, { name: "", symbol: "Z" }, { name: "B" }, 3]).map((l) => [l.name, l.symbol])).toEqual([["A", "X"]]);
    expect(cleanLayouts("x")).toEqual([]);
  });
});

describe("pineFlags", () => {
  it("turns on exactly the saved scripts and ignores deleted ones", () => {
    const list = [script(1, true), script(2, false), script(3, false)];
    const next = pineFlags(list, [2, 9]);
    expect(next.map((s) => s.on)).toEqual([false, true, false]);
    expect(next[2]).toBe(list[2]);
  });
});

describe("backup", () => {
  it("round-trips layouts and the chart grid", () => {
    const grid = { grid: "8-grid", panes: [{ symbol: "NVDA/SPY", range: "", interval: "auto" }] };
    const src = fake({ [LAYOUTS_KEY]: JSON.stringify(one), "tickr.chartGrid": JSON.stringify(grid) });
    const local = parseLocal(withLocal("{}", src));
    expect(local.chart_layouts).toEqual(one);
    expect(local.chart_grid).toEqual(grid);
    const dst = fake();
    applyLocal(dst, local);
    expect(loadLayouts(dst)).toEqual(one);
    expect(JSON.parse(dst.getItem("tickr.chartGrid")!)).toEqual(grid);
  });
  it("an old backup leaves layouts and the grid alone", () => {
    const dst = fake({ [LAYOUTS_KEY]: "[]", "tickr.chartGrid": '{"grid":"side","panes":[]}' });
    applyLocal(dst, parseLocal('{"app":"tickr","settings":{},"local":{"magnet":true}}'));
    expect(dst.getItem(LAYOUTS_KEY)).toBe("[]");
    expect(dst.getItem("tickr.chartGrid")).toBe('{"grid":"side","panes":[]}');
  });
});
