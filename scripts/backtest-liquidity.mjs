import { mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { runnerImport } from "vite";

const SYMBOLS = (process.argv[2] || "SPY,QQQ,IWM,DIA,AAPL,MSFT,NVDA,MU").split(",");
const EVERY = Number(process.argv[3] || 1);
const DAYS = 59;
const HISTORY = 1500;
const HORIZON = 1500;
const IN_SAMPLE = 0.6;
const FACTS = ["structure", "sweep", "distance", "gaps"];
const cache = join(tmpdir(), "tickr-liquidity");

const load = async (name) => (await runnerImport(resolve(import.meta.dirname, `../ui/src/lib/${name}.ts`), { configFile: false, logLevel: "error" })).module;
const { closedBars, htfGaps, liquidityDraw, liquidityLevels, untouched } = await load("studies/liquidity");
const { classifyBars, exchangeOffset } = await load("session");

async function bars(symbol, interval, days, extended) {
  const file = join(cache, `${symbol}-${interval}-${new Date().toISOString().slice(0, 10)}.json`);
  const saved = await readFile(file, "utf8").then(JSON.parse, () => null);
  if (saved) return saved;
  const to = Math.floor(Date.now() / 1000);
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=${interval}&period1=${to - days * 86_400}&period2=${to}&includePrePost=${extended}`;
  const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" } });
  if (!res.ok) throw new Error(`${symbol} ${interval}: HTTP ${res.status}`);
  const r = (await res.json()).chart.result[0];
  const q = r.indicators.quote[0];
  const candles = r.timestamp.map((t, i) => ({ t, o: q.open[i], h: q.high[i], l: q.low[i], c: q.close[i], v: q.volume[i] ?? 0 })).filter((c) => [c.o, c.h, c.l, c.c].every((x) => x > 0));
  const out = { candles, clock: { timezone: r.meta.exchangeTimezoneName, gmtoffset: r.meta.gmtoffset }, periods: r.meta.currentTradingPeriod };
  await mkdir(cache, { recursive: true });
  await writeFile(file, JSON.stringify(out));
  return out;
}

async function sample(symbol) {
  const five = await bars(symbol, "5m", DAYS, true);
  const hourly = (await bars(symbol, "60m", 240, false)).candles;
  const daily = (await bars(symbol, "1d", 800, false)).candles;
  const { candles, clock, periods } = five;
  const kinds = classifyBars(candles.map((c) => c.t), clock, periods, "5m");
  const out = [];
  let tried = 0;
  for (let i = 390; i < candles.length; i++) {
    if (kinds[i] !== "regular" || i % EVERY) continue;
    const from = Math.max(0, i + 1 - HISTORY);
    const seen = candles.slice(from, i + 1);
    const seenKinds = kinds.slice(from, i + 1);
    const { t, c: price } = candles[i];
    const htf = closedBars(seen, seenKinds, 300, { hourly, daily, at: t + 300 }, { clock, periods });
    const levels = liquidityLevels(seen, seenKinds, htf, clock);
    const { reasons } = liquidityDraw(seen, levels, htfGaps(seen, htf, 300, clock, { hour: true, day: true }), htf, clock);
    const [above, below] = [untouched(levels, price, true)[0], untouched(levels, price, false)[0]];
    tried++;
    if (!above || !below) continue;
    const end = candles.slice(i + 1, i + 1 + HORIZON).find((c) => c.h > above.price || c.l < below.price);
    const [up, down] = end ? [end.h > above.price, end.l < below.price] : [false, false];
    if (up === down) continue;
    const [toUp, toDown] = [above.price - price, price - below.price];
    out.push({ day: Math.floor((t + exchangeOffset(t, clock)) / 86_400), votes: reasons.map((r) => r.vote), up, nearUp: toUp < toDown, pUp: toUp + toDown ? toDown / (toUp + toDown) : 0.5 });
  }
  return { out, skipped: tried - out.length };
}

function score(rows, weights, need = 1.5) {
  const s = { n: 0, hit: 0, near: 0, chance: 0 };
  for (const r of rows) {
    const total = r.votes.reduce((x, v, k) => x + v * weights[k], 0);
    if (Math.abs(total) < need) continue;
    const up = total > 0;
    s.n++;
    s.hit += up === r.up;
    s.near += r.nearUp === r.up;
    s.chance += up ? r.pUp : 1 - r.pUp;
  }
  return s;
}

function interval(rows, weights, need) {
  const days = [...Map.groupBy(rows, (r) => r.day).values()].map((d) => score(d, weights, need));
  let seed = 1;
  const pick = () => days[Math.floor(((seed = (seed * 16807) % 2147483647) / 2147483647) * days.length)];
  const edges = Array.from({ length: 2000 }, () => {
    let [n, d] = [0, 0];
    for (let k = 0; k < days.length; k++) {
      const s = pick();
      n += s.n;
      d += s.hit - s.near;
    }
    return n ? (100 * d) / n : 0;
  }).sort((a, b) => a - b);
  return [edges[50], edges[1949]];
}

const pct = (x, n) => (n ? `${((100 * x) / n).toFixed(1)}%` : "-").padStart(7);
const signed = (x) => `${x >= 0 ? "+" : ""}${x.toFixed(1)}`;
function line(name, rows, weights, need) {
  const s = score(rows, weights, need);
  const [lo, hi] = interval(rows, weights, need);
  console.log(`${name.padEnd(34)}${String(s.n).padStart(6)}${pct(s.n, rows.length)}${pct(s.hit, s.n)}${pct(s.near, s.n)}${pct(s.chance, s.n)}  ${signed((100 * (s.hit - s.near)) / (s.n || 1))} [${signed(lo)}, ${signed(hi)}]`);
}

const all = [];
for (const symbol of SYMBOLS) {
  const { out, skipped } = await sample(symbol);
  all.push(...out.map((r) => ({ ...r, symbol })));
  console.log(`${symbol}: ${out.length} candles judged, ${skipped} left out (a side with no level, or both or neither reached)`);
}
const days = [...new Set(all.map((r) => r.day))].sort((a, b) => a - b);
const split = days[Math.floor(days.length * IN_SAMPLE)];
const parts = [["All", all], ["In sample", all.filter((r) => r.day < split)], ["Out of sample", all.filter((r) => r.day >= split)]];

const grid = [];
const steps = [0, 0.5, 1, 1.5, 2];
for (const a of steps) for (const b of steps) for (const c of steps) for (const d of steps) grid.push([a, b, c, d]);
const edge = (rows, w) => {
  const s = score(rows, w);
  return s.n < rows.length / 10 ? -Infinity : (s.hit - s.near) / s.n;
};
const best = grid.reduce((x, y) => (edge(parts[1][1], y) > edge(parts[1][1], x) ? y : x));

for (const [name, rows] of parts) {
  console.log(`\n${name}: ${new Set(rows.map((r) => r.day)).size} days, ${rows.length} candles\n${"".padEnd(34)} calls  share   rule nearest chance  rule minus nearest, points [95%]`);
  line("Rule as shipped", rows, [1, 1, 1, 1]);
  FACTS.forEach((f, k) => line(`Without ${f}`, rows, FACTS.map((_, j) => +(j !== k))));
  FACTS.forEach((f, k) => line(`Only ${f}`, rows, FACTS.map((_, j) => +(j === k)), 0.5));
  line(`Best in sample ${best.join("/")}`, rows, best);
  for (const symbol of SYMBOLS) line(`Rule on ${symbol}`, rows.filter((r) => r.symbol === symbol), [1, 1, 1, 1]);
}
