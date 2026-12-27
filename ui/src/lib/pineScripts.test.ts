import { describe, expect, it } from "vitest";
import { addScript, cleanScripts, duplicateScript, EXAMPLE, migrateScripts, paneOf, scriptName } from "./pineScripts";

const src = '//@version=6\nindicator("My RSI", overlay=false)\nplot(ta.rsi(close, 14))\n';

describe("pine script list", () => {
  it("reads a title in single quotes", () => {
    expect(scriptName("//@version=6\nindicator('It is \"mine\"', overlay=true)")).toBe('It is "mine"');
  });

  it("keeps every script and its whole source after a restart", () => {
    const source = `${src}//${"x".repeat(150_000)}`;
    const back = cleanScripts(Array.from({ length: 130 }, (_, i) => ({ id: i + 1, name: `S${i}`, source })));
    expect([back.length, back[129].source.length]).toEqual([130, source.length]);
  });

  it("migrates the single v0.12.1 indicator with its inputs and styles", () => {
    const old = { on: true, script: src, inputs: { "input:0": 21 }, styles: { "plot:0": { hidden: true } } };
    expect(migrateScripts(null, old)).toEqual([{ id: 1, name: "My RSI", source: src, inputs: { "input:0": 21 }, styles: { "plot:0": { hidden: true } }, on: true }]);
  });

  it("starts from the example when nothing was saved", () => {
    expect(migrateScripts(null, null)).toEqual([{ id: 1, name: "Momentum", source: EXAMPLE, inputs: {}, styles: {}, on: false }]);
  });

  it("prefers the saved list over the old key", () => {
    expect(migrateScripts([], { script: src })).toEqual([]);
  });

  it("cleans bad entries and repairs duplicate ids", () => {
    const list = cleanScripts([{ id: 2, name: " A ", source: src, on: true }, { id: 2, source: src, inputs: [1], styles: "x" }, "junk", { id: -1 }]);
    expect(list.map((s) => [s.id, s.name, s.on])).toEqual([[2, "A", true], [3, "My RSI", false], [4, "Untitled script", false], [5, "Untitled script", false]]);
    expect(list[1].inputs).toEqual({});
    expect(cleanScripts("nope")).toEqual([]);
  });

  it("adds and duplicates scripts with fresh ids", () => {
    const a = addScript([], { source: src, on: true });
    expect(a).toMatchObject({ id: 1, list: [{ id: 1, name: "My RSI", on: true }] });
    const b = duplicateScript(a.list, 1);
    expect(b.id).toBe(2);
    expect(b.list[1]).toEqual({ ...a.list[0], id: 2, name: "My RSI copy", on: false });
    b.list[1].inputs.x = 1;
    expect(a.list[0].inputs).toEqual({});
  });

  it("names scripts and panes", () => {
    expect(scriptName('strategy(title = "Cross")')).toBe("Cross");
    expect(scriptName("plot(close)", "x")).toBe("x");
    expect([paneOf(1), paneOf(4)]).toEqual(["pine", "pine-4"]);
  });
});
