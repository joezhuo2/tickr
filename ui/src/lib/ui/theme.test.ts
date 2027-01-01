import { describe, expect, it } from "vitest";
import css from "../../theme.css?raw";
import { luminance, mix } from "./color";

type Vars = Record<string, string>;

const blocks: Record<string, Vars> = {};
for (const [, sel, body] of css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
  const vars = (blocks[sel.trim()] ??= {});
  for (const [, name, value] of body.matchAll(/(--[\w-]+):\s*([^;]+);/g)) vars[name] = value.trim();
}

const SCHEMES: Record<string, string[]> = {
  "light standard": [":root"],
  "dark standard": [":root", ':root[data-theme="dark"]'],
  "light accessible": [":root", ':root[data-palette="accessible"]'],
  "dark accessible": [":root", ':root[data-theme="dark"]', ':root[data-palette="accessible"]', ':root[data-palette="accessible"][data-theme="dark"]'],
};

function scheme(selectors: string[]) {
  const vars: Vars = Object.assign({}, ...selectors.map((s) => blocks[s]));
  const get = (name: string): string => {
    const v = vars[`--${name}`];
    const ref = v?.match(/^var\(--([\w-]+)\)$/);
    return ref ? get(ref[1]) : v;
  };
  return get;
}

const ratio = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

describe("theme contrast", () => {
  it("keeps the media-query dark block in sync with the data-theme dark block", () => {
    expect(blocks[':root[data-theme="dark"]']).toHaveProperty("--on-up", "var(--dark-on-up)");
    expect(blocks[':root:not([data-theme="light"])']).toEqual(blocks[':root[data-theme="dark"]']);
    expect(blocks[':root[data-palette="accessible"]:not([data-theme="light"])']).toEqual(blocks[':root[data-palette="accessible"][data-theme="dark"]']);
  });

  for (const [label, selectors] of Object.entries(SCHEMES)) {
    const get = scheme(selectors);
    it(`${label}: price colors read as text on bg and surface`, () => {
      for (const name of ["up", "down", "flat"]) for (const bg of ["bg", "surface"]) expect(ratio(get(name), get(bg)), `${name} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    });
    it(`${label}: on-X text reads over its X fill and the primary hover`, () => {
      for (const name of ["accent", "up", "down", "flat", "dividend"]) expect(ratio(get(`on-${name}`), get(name)), `on-${name}`).toBeGreaterThanOrEqual(4.5);
      expect(ratio(get("on-accent"), mix(get("accent"), get("text"), 0.12)), "primary hover").toBeGreaterThanOrEqual(4.5);
    });
    it(`${label}: session marks stand out from bg and surface`, () => {
      for (const bg of ["bg", "surface"]) expect(ratio(get("session"), get(bg)), `session on ${bg}`).toBeGreaterThanOrEqual(3);
    });
  }
});
