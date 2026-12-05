import { heatColor } from "./heatmap";

export interface MacroIndicator {
  id: string;
  label: string;
  diverging: boolean;
  unit: "%" | "$" | "n" | "y";
}

export const MACRO_INDICATORS: MacroIndicator[] = [
  { id: "NY.GDP.MKTP.KD.ZG", label: "GDP growth", diverging: true, unit: "%" },
  { id: "FP.CPI.TOTL.ZG", label: "Inflation", diverging: true, unit: "%" },
  { id: "SL.UEM.TOTL.ZS", label: "Unemployment", diverging: false, unit: "%" },
  { id: "NY.GDP.PCAP.CD", label: "GDP per capita", diverging: false, unit: "$" },
  { id: "NY.GDP.MKTP.CD", label: "GDP", diverging: false, unit: "$" },
  { id: "GC.DOD.TOTL.GD.ZS", label: "Government debt % GDP", diverging: false, unit: "%" },
  { id: "BN.CAB.XOKA.GD.ZS", label: "Current account % GDP", diverging: true, unit: "%" },
  { id: "FR.INR.RINR", label: "Real interest rate", diverging: true, unit: "%" },
  { id: "NE.EXP.GNFS.ZS", label: "Exports % GDP", diverging: false, unit: "%" },
  { id: "SP.POP.TOTL", label: "Population", diverging: false, unit: "n" },
  { id: "SP.POP.GROW", label: "Population growth", diverging: true, unit: "%" },
  { id: "SP.DYN.LE00.IN", label: "Life expectancy", diverging: false, unit: "y" },
];

const GRID = `
CAN 2 1|USA 2 2|MEX 1 3|CUB 3 3|BHS 4 3|GTM 1 4|BLZ 2 4|JAM 3 4|HTI 4 4|DOM 5 4|PRI 6 4|VCT 7 4|SLV 1 5|HND 2 5|NIC 3 5|KNA 6 5|ATG 7 5|GRD 8 5
CRI 2 6|PAN 3 6|DMA 6 6|LCA 7 6|BRB 8 6|COL 3 7|VEN 4 7|GUY 5 7|SUR 6 7|TTO 7 7|ECU 2 8|PER 3 8|BOL 4 8|BRA 5 8|CHL 3 9|PRY 4 9|URY 5 9|ARG 4 10
ISL 11 0|NOR 14 0|SWE 15 0|FIN 16 0|IRL 11 1|GBR 12 1|DNK 14 1|EST 17 1|RUS 20 1|BEL 12 2|NLD 13 2|DEU 14 2|POL 15 2|LTU 16 2|LVA 17 2|BLR 18 2
FRA 12 3|LUX 13 3|CZE 14 3|SVK 15 3|HUN 16 3|UKR 17 3|MDA 18 3|PRT 10 4|ESP 11 4|CHE 13 4|AUT 14 4|SVN 15 4|HRV 16 4|ROU 17 4
ITA 14 5|BIH 15 5|SRB 16 5|BGR 17 5|MLT 13 6|MNE 15 6|XKX 16 6|MKD 17 6|ALB 16 7|GRC 17 7
MAR 11 8|DZA 12 8|TUN 13 8|LBY 14 8|EGY 15 8|CPV 9 9|MRT 10 9|MLI 11 9|NER 13 9|TCD 14 9|SDN 15 9|ERI 16 9|DJI 17 9
GMB 9 10|SEN 10 10|BFA 11 10|BEN 12 10|NGA 13 10|CAF 14 10|SSD 15 10|ETH 16 10|SOM 17 10
GNB 9 11|GIN 10 11|CIV 11 11|GHA 12 11|TGO 13 11|CMR 14 11|COD 15 11|UGA 16 11|KEN 17 11|SYC 19 11
SLE 9 12|LBR 10 12|STP 11 12|GNQ 12 12|GAB 13 12|COG 14 12|BDI 15 12|RWA 16 12|TZA 17 12
AGO 14 13|ZMB 15 13|MWI 16 13|MOZ 17 13|COM 18 13|NAM 14 14|BWA 15 14|ZWE 16 14|MDG 18 14|MUS 19 14|ZAF 15 15|SWZ 16 15|LSO 15 16
KAZ 22 2|MNG 24 2|PRK 26 2|GEO 19 3|AZE 20 3|TKM 21 3|UZB 22 3|KGZ 23 3|CHN 24 3|KOR 26 3|JPN 28 3|ARM 19 4|AFG 22 4|TJK 23 4|HKG 25 4
TUR 18 5|SYR 19 5|IRQ 20 5|IRN 21 5|PAK 22 5|NPL 24 5|BTN 25 5|CYP 18 6|LBN 19 6|JOR 20 6|KWT 21 6|IND 23 6|BGD 24 6|MMR 25 6|LAO 26 6|VNM 27 6
ISR 19 7|PSE 20 7|BHR 21 7|QAT 22 7|LKA 23 7|THA 25 7|KHM 26 7|PHL 28 7|SAU 20 8|ARE 21 8|OMN 22 8|MDV 23 8|MYS 25 8|BRN 26 8|FSM 29 8
YEM 20 9|SGP 25 9|IDN 26 9|TLS 27 9|KIR 30 9|PNG 28 10|SLB 29 10|AUS 27 11|VUT 29 11|FJI 30 11|NZL 29 12|TON 30 12|WSM 31 12`;

export const TILES: Record<string, [col: number, row: number]> = Object.fromEntries(
  GRID.trim()
    .split(/[|\n]/)
    .map((cell) => cell.trim().split(" "))
    .map(([iso, c, r]) => [iso, [Number(c), Number(r)]]),
);

export const GRID_COLS = Math.max(...Object.values(TILES).map(([c]) => c)) + 1;
export const GRID_ROWS = Math.max(...Object.values(TILES).map(([, r]) => r)) + 1;

export interface MacroRow {
  iso3: string;
  name: string;
  year: number;
  value: number;
}

type WbHeader = { message?: { value?: string }[] };

function wbRows<T>(json: unknown): T[] {
  if (Array.isArray(json) && Array.isArray(json[1])) return json[1] as T[];
  const msg = Array.isArray(json) ? (json[0] as WbHeader)?.message?.[0]?.value : null;
  throw new Error(msg ? `World Bank: ${msg}` : "World Bank returned no data");
}

export function parseCountries(json: unknown): Map<string, string> {
  const rows = wbRows<{ id?: string; region?: { id?: string; value?: string } }>(json);
  return new Map(rows.filter((r) => r.id && r.region?.id && r.region.id !== "NA").map((r) => [r.id!, (r.region!.value ?? "").trim()]));
}

export function parseLatest(json: unknown, countries: Map<string, string> | null): MacroRow[] {
  const rows = wbRows<{ countryiso3code?: string; country?: { value?: string }; date?: string; value?: number | null }>(json);
  return rows.flatMap((r) => {
    const iso3 = r.countryiso3code ?? "";
    const year = Number(r.date);
    const keep = countries ? countries.has(iso3) : iso3 in TILES;
    return keep && typeof r.value === "number" && Number.isFinite(r.value) && Number.isInteger(year) ? [{ iso3, name: r.country?.value ?? iso3, year, value: r.value }] : [];
  });
}

export const latestUrl = (indicator: string) => `https://api.worldbank.org/v2/country/all/indicator/${indicator}?format=json&per_page=400&mrnev=1`;
export const COUNTRIES_URL = "https://api.worldbank.org/v2/country?format=json&per_page=400";

function quantile(sorted: number[], q: number): number {
  if (!sorted.length) return 0;
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(q * (sorted.length - 1))))];
}

export function seqColor(t: number): string {
  return `color-mix(in srgb, var(--accent) ${Math.round(8 + Math.min(1, Math.max(0, t)) * 72)}%, var(--surface))`;
}

export function colorScale(values: number[], diverging: boolean): { color: (v: number) => string; lo: number; hi: number } {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (diverging) {
    const clamp = quantile(sorted.map(Math.abs).sort((a, b) => a - b), 0.9) || 1;
    return { color: (v) => heatColor(v, clamp), lo: -clamp, hi: clamp };
  }
  const n = sorted.length;
  const rank = (v: number) => {
    let lo = 0;
    let hi = n;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (sorted[mid] < v) lo = mid + 1;
      else hi = mid;
    }
    return n > 1 ? lo / (n - 1) : 0.5;
  };
  return { color: (v) => seqColor(rank(v)), lo: sorted[0] ?? 0, hi: sorted[n - 1] ?? 0 };
}
