import { fredUrl, parseFredCsv, type FredTable } from "./econSeries";
import { fetchPublic } from "../webFetch";

export interface CurvePoint {
  label: string;
  years: number;
  now: number | null;
  m1: number | null;
  y1: number | null;
}

export interface Curve {
  id: string;
  name: string;
  source: string;
  asOf: number | null;
  points: CurvePoint[];
}

export type Series = Map<string, [t: number, v: number][]>;

export const US_TENORS: [id: string, label: string, years: number][] = [
  ["DGS1MO", "1M", 1 / 12],
  ["DGS3MO", "3M", 0.25],
  ["DGS6MO", "6M", 0.5],
  ["DGS1", "1Y", 1],
  ["DGS2", "2Y", 2],
  ["DGS3", "3Y", 3],
  ["DGS5", "5Y", 5],
  ["DGS7", "7Y", 7],
  ["DGS10", "10Y", 10],
  ["DGS20", "20Y", 20],
  ["DGS30", "30Y", 30],
];

export const ECB_TENORS: [key: string, label: string, years: number][] = [
  ["SR_3M", "3M", 0.25],
  ["SR_6M", "6M", 0.5],
  ["SR_1Y", "1Y", 1],
  ["SR_2Y", "2Y", 2],
  ["SR_3Y", "3Y", 3],
  ["SR_5Y", "5Y", 5],
  ["SR_7Y", "7Y", 7],
  ["SR_10Y", "10Y", 10],
  ["SR_15Y", "15Y", 15],
  ["SR_20Y", "20Y", 20],
  ["SR_30Y", "30Y", 30],
];

export const OECD_ECONOMIES: [cc: string, name: string][] = [
  ["AU", "Australia"], ["AT", "Austria"], ["BE", "Belgium"], ["BR", "Brazil"], ["CA", "Canada"], ["CL", "Chile"], ["CN", "China"], ["CO", "Colombia"],
  ["CR", "Costa Rica"], ["CZ", "Czechia"], ["DK", "Denmark"], ["EE", "Estonia"], ["EZ", "Euro area"], ["FI", "Finland"], ["FR", "France"], ["DE", "Germany"],
  ["GR", "Greece"], ["HU", "Hungary"], ["IS", "Iceland"], ["IN", "India"], ["ID", "Indonesia"], ["IE", "Ireland"], ["IL", "Israel"], ["IT", "Italy"],
  ["JP", "Japan"], ["KR", "South Korea"], ["LV", "Latvia"], ["LT", "Lithuania"], ["LU", "Luxembourg"], ["MX", "Mexico"], ["NL", "Netherlands"], ["NZ", "New Zealand"],
  ["NO", "Norway"], ["PL", "Poland"], ["PT", "Portugal"], ["RU", "Russia"], ["SK", "Slovakia"], ["SI", "Slovenia"], ["ZA", "South Africa"], ["ES", "Spain"],
  ["SE", "Sweden"], ["CH", "Switzerland"], ["TR", "Turkey"], ["GB", "United Kingdom"],
];

export const shortId = (cc: string) => `IR3TIB01${cc}M156N`;
export const longId = (cc: string) => `IRLTLT01${cc}M156N`;

const DAY = 86_400;

export function toSeries(tables: FredTable[]): Series {
  const out: Series = new Map();
  for (const table of tables) {
    table.ids.forEach((id, i) => {
      const pts = table.rows.flatMap((r) => (r.v[i] == null ? [] : [[r.t, r.v[i]] as [number, number]]));
      if (pts.length) out.set(id, pts.sort((a, b) => a[0] - b[0]));
    });
  }
  return out;
}

export function valueAt(pts: [number, number][] | undefined, t: number): number | null {
  if (!pts) return null;
  let v: number | null = null;
  for (const [pt, pv] of pts) {
    if (pt > t) break;
    v = pv;
  }
  return v;
}

export function buildCurve(id: string, name: string, source: string, series: Series, tenors: [id: string, label: string, years: number][]): Curve {
  const lasts = tenors.map(([sid]) => series.get(sid)?.at(-1)?.[0]).filter((t): t is number => t != null);
  const asOf = lasts.length ? Math.max(...lasts) : null;
  const points = tenors.map(([sid, label, years]) => {
    const pts = series.get(sid);
    return {
      label,
      years,
      now: pts?.at(-1)?.[1] ?? null,
      m1: asOf == null ? null : valueAt(pts, asOf - 28 * DAY),
      y1: asOf == null ? null : valueAt(pts, asOf - 364 * DAY),
    };
  });
  return { id, name, source, asOf, points };
}

export const oecdCurve = (cc: string, name: string, series: Series) =>
  buildCurve(cc, name, "OECD via FRED, monthly", series, [
    [shortId(cc), "3M", 0.25],
    [longId(cc), "10Y", 10],
  ]);

export function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted && ch === '"' && line[i + 1] === '"') {
      cur += '"';
      i++;
    } else if (ch === '"') quoted = !quoted;
    else if (ch === "," && !quoted) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

export function parseEcbCsv(text: string): Series {
  const lines = text.trim().split(/\r?\n/);
  const head = splitCsvLine(lines[0] ?? "");
  const [k, tp, ov] = ["KEY", "TIME_PERIOD", "OBS_VALUE"].map((h) => head.indexOf(h));
  if (k < 0 || tp < 0 || ov < 0) throw new Error("ECB returned no data");
  const out: Series = new Map();
  for (const line of lines.slice(1)) {
    const cells = splitCsvLine(line);
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(cells[tp] ?? "");
    const v = Number(cells[ov]);
    const key = (cells[k] ?? "").split(".").at(-1) ?? "";
    if (!m || cells[ov] === "" || !Number.isFinite(v) || !key) continue;
    const pts = out.get(key) ?? [];
    pts.push([Date.UTC(+m[1], +m[2] - 1, +m[3]) / 1000, v]);
    out.set(key, pts.sort((a, b) => a[0] - b[0]));
  }
  return out;
}

export const ecbUrl = () =>
  `https://data-api.ecb.europa.eu/service/data/YC/B.U2.EUR.4F.G_N_A.SV_C_YM.${ECB_TENORS.map(([k]) => k).join("+")}?format=csvdata&lastNObservations=1`;

export interface YieldRow {
  id: string;
  name: string;
  m3: number | null;
  y10: number | null;
  spread: number | null;
  inverted: boolean;
  asOf: number | null;
  symbol: string;
}

export function yieldRow(curve: Curve, symbol: string): YieldRow {
  const m3 = curve.points.find((p) => p.label === "3M")?.now ?? null;
  const y10 = curve.points.find((p) => p.label === "10Y")?.now ?? null;
  const spread = m3 != null && y10 != null ? y10 - m3 : null;
  return { id: curve.id, name: curve.name, m3, y10, spread, inverted: spread != null && spread < 0, asOf: curve.asOf, symbol };
}

export async function fetchFredIds(ids: string[], start: string, get: (url: string) => Promise<string> = fetchPublic): Promise<FredTable[]> {
  let first: unknown = null;
  const go = async (part: string[]): Promise<FredTable[]> => {
    try {
      return [parseFredCsv(await get(fredUrl(part, start)))];
    } catch (e) {
      first ??= e;
      if (part.length < 2) return [];
      const mid = Math.ceil(part.length / 2);
      return (await Promise.all([go(part.slice(0, mid)), go(part.slice(mid))])).flat();
    }
  };
  const out = ids.length ? await go(ids) : [];
  if (ids.length && !out.length) throw first;
  return out;
}
