const TIME = ["timestamp", "time", "datetime", "date", "t"];
const PRICE = ["price", "last", "trade", "p"];
const SIZE = ["size", "qty", "quantity", "volume", "v"];
const BAR = ["open", "o", "high", "h", "low", "l", "close", "c"];
const ISO = /^(\d{4})-(\d\d)-(\d\d)[ T](\d\d):(\d\d):(\d\d)(?:\.\d+)?(Z|[+-]\d\d:?\d\d)?$/i;

export interface TickColumns {
  sep: string;
  t: number;
  p: number;
  v: number;
}

export function tickColumns(header: string): TickColumns | null {
  const sep = [",", ";", "\t"].find((s) => header.includes(s)) ?? ",";
  const cols = header.split(sep).map((h) => h.trim().replace(/^"|"$/g, "").toLowerCase());
  const at = (names: string[]) => cols.findIndex((h) => names.includes(h));
  const [t, p] = [at(TIME), at(PRICE)];
  return t >= 0 && p >= 0 && at(BAR) < 0 ? { sep, t, p, v: at(SIZE) } : null;
}

export function tickTime(s: string): number | null {
  if (/^\d+(\.\d+)?$/.test(s)) {
    const n = Number(s);
    return n > 1e17 ? n / 1e9 : n > 1e14 ? n / 1e6 : n > 1e11 ? n / 1e3 : n;
  }
  const m = ISO.exec(s);
  if (!m) return null;
  const [y, mo, d, h, mi, se] = m.slice(1, 7).map(Number);
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || se > 60) return null;
  const z = m[7] && m[7].toUpperCase() !== "Z" ? m[7].replace(":", "") : null;
  const offset = z ? (z[0] === "-" ? -1 : 1) * (Number(z.slice(1, 3)) * 3600 + Number(z.slice(3, 5)) * 60) : 0;
  return Date.UTC(y, mo - 1, d, h, mi, se) / 1000 - offset;
}

async function* lines(chunks: AsyncIterable<string>): AsyncGenerator<string> {
  let carry = "";
  for await (const chunk of chunks) {
    const parts = (carry + chunk).split("\n");
    carry = parts.pop() ?? "";
    yield* parts;
  }
  if (carry) yield carry;
}

export async function ticksToBars(chunks: AsyncIterable<string>, secs = 60): Promise<string> {
  const out = ["t,o,h,l,c,v"];
  let cols: TickColumns | null = null;
  let bar: { t: number; o: number; h: number; l: number; c: number; v: number } | null = null;
  const flush = () => bar && out.push(`${bar.t},${bar.o},${bar.h},${bar.l},${bar.c},${bar.v}`);
  let n = 0;
  for await (const raw of lines(chunks)) {
    n++;
    const line = raw.trim();
    if (!line) continue;
    if (!cols) {
      cols = tickColumns(line);
      if (!cols) throw new Error("A tick file needs a header with timestamp and price columns");
      continue;
    }
    const f = line.split(cols.sep);
    const field = (i: number) => (f[i] ?? "").trim().replace(/^"|"$/g, "");
    const time = tickTime(field(cols.t));
    const price = Number(field(cols.p));
    const size = cols.v >= 0 ? Number(field(cols.v)) : 0;
    if (time == null || !(price > 0) || !Number.isFinite(price) || !(size >= 0) || !Number.isFinite(size)) throw new Error(`Line ${n} is not a valid tick`);
    const t = Math.floor(time / secs) * secs;
    if (bar && t < bar.t) throw new Error(`Line ${n} is earlier than the line before it; sort the ticks by time`);
    if (bar && bar.t === t) {
      bar.h = Math.max(bar.h, price);
      bar.l = Math.min(bar.l, price);
      bar.c = price;
      bar.v += size;
    } else {
      flush();
      bar = { t, o: price, h: price, l: price, c: price, v: size };
    }
  }
  flush();
  if (out.length < 2) throw new Error("The tick file has no ticks");
  return out.join("\n");
}

async function* decoded(file: Blob): AsyncGenerator<string> {
  const reader = file.stream().pipeThrough(new TextDecoderStream()).getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    yield value;
  }
}

export async function importText(file: Blob): Promise<string> {
  const head = (await file.slice(0, 4096).text()).split("\n").find((l) => l.trim()) ?? "";
  return tickColumns(head) ? ticksToBars(decoded(file)) : file.text();
}
