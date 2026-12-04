import { describe, fail, isNa, num, PArr, PMap, PMat, type Args, type Value } from "./pineBase";
import type { Call } from "./pineParse";
import { modeOf, type Builtin } from "./pineTa";

export function targs(t: string): string[] {
  const inner = t.slice(t.indexOf("<") + 1, -1);
  const out: string[] = [];
  let d = 0;
  let from = 0;
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (ch === "<") d++;
    else if (ch === ">") d--;
    else if (ch === "," && d === 0) {
      out.push(inner.slice(from, i));
      from = i + 1;
    }
  }
  out.push(inner.slice(from));
  return out;
}

const mat = (v: Value | undefined, e: Call): PMat => (v instanceof PMat ? v : fail(e.line, isNa(v) ? `${e.name}: the matrix is na` : `${e.name} needs a matrix but found a ${describe(v)}`));
const map = (v: Value | undefined, e: Call): PMap => (v instanceof PMap ? v : fail(e.line, isNa(v) ? `${e.name}: the map is na` : `${e.name} needs a map but found a ${describe(v)}`));
const elemOf = (m: PMat) => targs(m.t)[0];
const rowsOf = (m: PMat) => m.m.length;
const whole = (v: Value | undefined, e: Call, d: number) => {
  const n = v === undefined ? d : num(v, e.line);
  if (!Number.isInteger(n) || n < 0) fail(e.line, `${e.name}: ${n} is not a whole number of at least 0`);
  return n;
};
const at = (v: Value | undefined, n: number, e: Call, what: "row" | "column", insert = false) => {
  const i = num(v, e.line);
  if (!Number.isInteger(i) || i < 0 || i > (insert ? n : n - 1)) fail(e.line, `${e.name}: ${what} ${i} is out of bounds (${n} ${what}s)`);
  return i;
};
const grid = (r: number, c: number, f: (i: number, j: number) => Value, t: string) =>
  new PMat(
    Array.from({ length: r }, (_, i) => Array.from({ length: c }, (_, j) => f(i, j))),
    c,
    t,
  );
const nums = (m: PMat) => m.m.flat().filter((y): y is number => typeof y === "number" && y === y);
const N = (v: Value) => (typeof v === "number" ? v : NaN);
const numeric = (m: PMat) => m.m.map((r) => r.map(N));
const square = (m: PMat, e: Call) => {
  if (rowsOf(m) !== m.cols) fail(e.line, `${e.name} needs a square matrix but found ${rowsOf(m)}x${m.cols}`);
  return m;
};
const stat = (f: (v: number[]) => number): Builtin => ({ p: "id", f: (a, _x, _s, e) => ((v) => (v.length ? f(v) : NaN))(nums(mat(a[0], e))) });
const test = (f: (m: number[][], n: number) => boolean): Builtin => ({ p: "id", f: (a, _x, _s, e) => ((m) => rowsOf(m) === m.cols && rowsOf(m) > 0 && f(numeric(m), rowsOf(m)))(mat(a[0], e)) });
const every = (n: number, f: (i: number, j: number) => boolean) => {
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (!f(i, j)) return false;
  return true;
};

function product(a: PMat, b: PMat, e: Call): PMat {
  if (a.cols !== rowsOf(b)) fail(e.line, `${e.name}: a ${rowsOf(a)}x${a.cols} matrix cannot be multiplied by a ${rowsOf(b)}x${b.cols} matrix`);
  return grid(
    rowsOf(a),
    b.cols,
    (i, j) => {
      let s = 0;
      for (let k = 0; k < a.cols; k++) s += N(a.m[i][k]) * N(b.m[k][j]);
      return s;
    },
    a.t,
  );
}

function eliminate(src: number[][], extra: number[][] | null): { rank: number; det: number } {
  const a = src.map((r) => r.slice());
  const rows = a.length;
  const cols = rows ? a[0].length : 0;
  let det = 1;
  let r = 0;
  for (let c = 0; c < cols && r < rows; c++) {
    let p = r;
    for (let i = r + 1; i < rows; i++) if (Math.abs(a[i][c]) > Math.abs(a[p][c])) p = i;
    if (!(Math.abs(a[p][c]) > 1e-12)) {
      det = 0;
      continue;
    }
    if (p !== r) {
      [a[p], a[r]] = [a[r], a[p]];
      if (extra) [extra[p], extra[r]] = [extra[r], extra[p]];
      det = -det;
    }
    const pv = a[r][c];
    det *= pv;
    for (let j = 0; j < cols; j++) a[r][j] /= pv;
    if (extra) for (let j = 0; j < extra[r].length; j++) extra[r][j] /= pv;
    for (let i = 0; i < rows; i++) {
      if (i === r || a[i][c] === 0) continue;
      const f = a[i][c];
      for (let j = 0; j < cols; j++) a[i][j] -= f * a[r][j];
      if (extra) for (let j = 0; j < extra[i].length; j++) extra[i][j] -= f * extra[r][j];
    }
    r++;
  }
  return { rank: r, det: r === rows && rows === cols ? det : 0 };
}

function combine(a: Args, e: Call, f: (p: number, q: number) => number): PMat {
  const m = mat(a[0], e);
  const o = a[1];
  if (o instanceof PMat) {
    if (rowsOf(o) !== rowsOf(m) || o.cols !== m.cols) fail(e.line, `${e.name}: the matrices must have the same size (${rowsOf(m)}x${m.cols} and ${rowsOf(o)}x${o.cols})`);
    return grid(rowsOf(m), m.cols, (i, j) => f(N(m.m[i][j]), N(o.m[i][j])), m.t);
  }
  const s = num(o, e.line);
  return grid(rowsOf(m), m.cols, (i, j) => f(N(m.m[i][j]), s), m.t);
}

function span(a: Args, k: number, m: PMat, e: Call): [number, number, number, number] {
  const r0 = a[k] === undefined ? 0 : at(a[k], rowsOf(m), e, "row", true);
  const r1 = a[k + 1] === undefined ? rowsOf(m) : at(a[k + 1], rowsOf(m), e, "row", true);
  const c0 = a[k + 2] === undefined ? 0 : at(a[k + 2], m.cols, e, "column", true);
  const c1 = a[k + 3] === undefined ? m.cols : at(a[k + 3], m.cols, e, "column", true);
  return [r0, r1, c0, c1];
}

const order = (desc: boolean) => (p: Value, q: Value) => {
  const r = typeof p === "string" && typeof q === "string" ? (p < q ? -1 : p > q ? 1 : 0) : N(p) - N(q);
  return desc ? -r : r;
};

export const MAT: Record<string, Builtin> = {
  "matrix.new": { p: "?rows ?columns ?initial_value", f: (a, _x, _s, e) => grid(whole(a[0], e, 0), whole(a[1], e, 0), () => a[2] ?? (e.targ === "bool" ? false : NaN), `matrix<${e.targ ?? "float"}>`) },
  "matrix.get": { p: "id row column", f: (a, _x, _s, e) => ((m) => m.m[at(a[1], rowsOf(m), e, "row")][at(a[2], m.cols, e, "column")])(mat(a[0], e)) },
  "matrix.set": {
    p: "id row column value",
    f: (a, _x, _s, e) => {
      const m = mat(a[0], e);
      m.m[at(a[1], rowsOf(m), e, "row")][at(a[2], m.cols, e, "column")] = a[3] ?? NaN;
      return NaN;
    },
  },
  "matrix.rows": { p: "id", int: true, f: (a, _x, _s, e) => rowsOf(mat(a[0], e)) },
  "matrix.columns": { p: "id", int: true, f: (a, _x, _s, e) => mat(a[0], e).cols },
  "matrix.elements_count": { p: "id", int: true, f: (a, _x, _s, e) => ((m) => rowsOf(m) * m.cols)(mat(a[0], e)) },
  "matrix.row": { p: "id row", f: (a, _x, _s, e) => ((m) => new PArr(m.m[at(a[1], rowsOf(m), e, "row")].slice(), elemOf(m)))(mat(a[0], e)) },
  "matrix.col": { p: "id column", f: (a, _x, _s, e) => ((m) => ((c) => new PArr(m.m.map((r) => r[c]), elemOf(m)))(at(a[1], m.cols, e, "column")))(mat(a[0], e)) },
  "matrix.add_row": {
    p: "id ?row ?array_id",
    f: (a, _x, _s, e) => {
      const m = mat(a[0], e);
      const r = a[1] === undefined ? rowsOf(m) : at(a[1], rowsOf(m), e, "row", true);
      const v = a[2];
      if (v instanceof PArr) {
        if (!rowsOf(m) && !m.cols) m.cols = v.v.length;
        if (v.v.length !== m.cols) fail(e.line, `${e.name}: the array has ${v.v.length} elements but the matrix has ${m.cols} columns`);
        m.m.splice(r, 0, v.v.slice());
      } else m.m.splice(r, 0, Array.from({ length: m.cols }, () => NaN));
      return NaN;
    },
  },
  "matrix.add_col": {
    p: "id ?column ?array_id",
    f: (a, _x, _s, e) => {
      const m = mat(a[0], e);
      const c = a[1] === undefined ? m.cols : at(a[1], m.cols, e, "column", true);
      const v = a[2];
      if (v instanceof PArr) {
        if (!rowsOf(m) && !m.cols) m.m = v.v.map(() => []);
        if (v.v.length !== rowsOf(m)) fail(e.line, `${e.name}: the array has ${v.v.length} elements but the matrix has ${rowsOf(m)} rows`);
        m.m.forEach((row, i) => row.splice(c, 0, v.v[i]));
      } else m.m.forEach((row) => row.splice(c, 0, NaN));
      m.cols++;
      return NaN;
    },
  },
  "matrix.remove_row": {
    p: "id ?row",
    f: (a, _x, _s, e) => {
      const m = mat(a[0], e);
      const r = a[1] === undefined ? rowsOf(m) - 1 : at(a[1], rowsOf(m), e, "row");
      if (r < 0) fail(e.line, `${e.name}: the matrix has no rows`);
      const out = new PArr(m.m.splice(r, 1)[0], elemOf(m));
      if (!rowsOf(m)) m.cols = 0;
      return out;
    },
  },
  "matrix.remove_col": {
    p: "id ?column",
    f: (a, _x, _s, e) => {
      const m = mat(a[0], e);
      const c = a[1] === undefined ? m.cols - 1 : at(a[1], m.cols, e, "column");
      if (c < 0) fail(e.line, `${e.name}: the matrix has no columns`);
      const out = new PArr(
        m.m.map((row) => row.splice(c, 1)[0]),
        elemOf(m),
      );
      if (!--m.cols) m.m = [];
      return out;
    },
  },
  "matrix.fill": {
    p: "id value ?from_row ?to_row ?from_column ?to_column",
    f: (a, _x, _s, e) => {
      const m = mat(a[0], e);
      const [r0, r1, c0, c1] = span(a, 2, m, e);
      for (let i = r0; i < r1; i++) for (let j = c0; j < c1; j++) m.m[i][j] = a[1] ?? NaN;
      return NaN;
    },
  },
  "matrix.copy": { p: "id", f: (a, _x, _s, e) => mat(a[0], e).copy() },
  "matrix.submatrix": {
    p: "id ?from_row ?to_row ?from_column ?to_column",
    f: (a, _x, _s, e) => {
      const m = mat(a[0], e);
      const [r0, r1, c0, c1] = span(a, 1, m, e);
      return grid(Math.max(0, r1 - r0), Math.max(0, c1 - c0), (i, j) => m.m[r0 + i][c0 + j], m.t);
    },
  },
  "matrix.reshape": {
    p: "id rows columns",
    f: (a, _x, _s, e) => {
      const m = mat(a[0], e);
      const r = whole(a[1], e, 0);
      const c = whole(a[2], e, 0);
      const flat = m.m.flat();
      if (r * c !== flat.length) fail(e.line, `${e.name}: a ${rowsOf(m)}x${m.cols} matrix cannot be reshaped to ${r}x${c}`);
      m.m = Array.from({ length: r }, (_, i) => flat.slice(i * c, i * c + c));
      m.cols = c;
      return NaN;
    },
  },
  "matrix.concat": {
    p: "id1 id2",
    f: (a, _x, _s, e) => {
      const m = mat(a[0], e);
      const o = mat(a[1], e);
      if (rowsOf(m) && rowsOf(o) && m.cols !== o.cols) fail(e.line, `${e.name}: the matrices must have the same number of columns (${m.cols} and ${o.cols})`);
      if (!rowsOf(m)) m.cols = o.cols;
      for (const r of o.m) m.m.push(r.slice());
      return m;
    },
  },
  "matrix.swap_rows": {
    p: "id row1 row2",
    f: (a, _x, _s, e) => {
      const m = mat(a[0], e);
      const p = at(a[1], rowsOf(m), e, "row");
      const q = at(a[2], rowsOf(m), e, "row");
      [m.m[p], m.m[q]] = [m.m[q], m.m[p]];
      return NaN;
    },
  },
  "matrix.swap_columns": {
    p: "id column1 column2",
    f: (a, _x, _s, e) => {
      const m = mat(a[0], e);
      const p = at(a[1], m.cols, e, "column");
      const q = at(a[2], m.cols, e, "column");
      for (const r of m.m) [r[p], r[q]] = [r[q], r[p]];
      return NaN;
    },
  },
  "matrix.reverse": {
    p: "id",
    f: (a, _x, _s, e) => {
      const m = mat(a[0], e);
      m.m.reverse();
      for (const r of m.m) r.reverse();
      return NaN;
    },
  },
  "matrix.sort": {
    p: "id ?column ?order",
    f: (a, _x, _s, e) => {
      const m = mat(a[0], e);
      const c = a[1] === undefined ? 0 : at(a[1], m.cols, e, "column");
      const cmp = order(a[2] === "descending");
      m.m.sort((p, q) => cmp(p[c], q[c]));
      return NaN;
    },
  },
  "matrix.transpose": { p: "id", f: (a, _x, _s, e) => ((m) => grid(m.cols, rowsOf(m), (i, j) => m.m[j][i], m.t))(mat(a[0], e)) },
  "matrix.sum": { p: "id1 id2", f: (a, _x, _s, e) => combine(a, e, (p, q) => p + q) },
  "matrix.diff": { p: "id1 id2", f: (a, _x, _s, e) => combine(a, e, (p, q) => p - q) },
  "matrix.mult": {
    p: "id1 id2",
    f: (a, _x, _s, e) => {
      const m = mat(a[0], e);
      const o = a[1];
      if (o instanceof PMat) return product(m, o, e);
      if (o instanceof PArr) {
        if (o.v.length !== m.cols) fail(e.line, `${e.name}: the array has ${o.v.length} elements but the matrix has ${m.cols} columns`);
        return new PArr(
          m.m.map((r) => r.reduce((s: number, v, k) => s + N(v) * N(o.v[k]), 0)),
          "float",
        );
      }
      return combine(a, e, (p, q) => p * q);
    },
  },
  "matrix.pow": {
    p: "id power",
    f: (a, _x, _s, e) => {
      const m = square(mat(a[0], e), e);
      const k = whole(a[1], e, 0);
      let out = grid(m.cols, m.cols, (i, j) => (i === j ? 1 : 0), m.t);
      for (let i = 0; i < k; i++) out = product(out, m, e);
      return out;
    },
  },
  "matrix.avg": stat((v) => v.reduce((s, y) => s + y, 0) / v.length),
  "matrix.min": stat((v) => Math.min(...v)),
  "matrix.max": stat((v) => Math.max(...v)),
  "matrix.median": stat((w) => {
    const s = w.slice().sort((p, q) => p - q);
    const h = s.length >> 1;
    return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
  }),
  "matrix.mode": stat(modeOf),
  "matrix.is_square": { p: "id", f: (a, _x, _s, e) => ((m) => rowsOf(m) === m.cols)(mat(a[0], e)) },
  "matrix.is_identity": test((m, n) => every(n, (i, j) => m[i][j] === (i === j ? 1 : 0))),
  "matrix.is_diagonal": test((m, n) => every(n, (i, j) => i === j || m[i][j] === 0)),
  "matrix.is_symmetric": test((m, n) => every(n, (i, j) => m[i][j] === m[j][i])),
  "matrix.is_antisymmetric": test((m, n) => every(n, (i, j) => m[i][j] === -m[j][i])),
  "matrix.is_triangular": test((m, n) => every(n, (i, j) => i >= j || m[i][j] === 0) || every(n, (i, j) => i <= j || m[i][j] === 0)),
  "matrix.is_zero": { p: "id", f: (a, _x, _s, e) => mat(a[0], e).m.every((r) => r.every((v) => v === 0)) },
  "matrix.is_binary": { p: "id", f: (a, _x, _s, e) => mat(a[0], e).m.every((r) => r.every((v) => v === 0 || v === 1)) },
  "matrix.trace": {
    p: "id",
    f: (a, _x, _s, e) => {
      const m = square(mat(a[0], e), e);
      let s = 0;
      for (let i = 0; i < m.cols; i++) s += N(m.m[i][i]);
      return s;
    },
  },
  "matrix.det": { p: "id", f: (a, _x, _s, e) => eliminate(numeric(square(mat(a[0], e), e)), null).det },
  "matrix.rank": { p: "id", int: true, f: (a, _x, _s, e) => eliminate(numeric(mat(a[0], e)), null).rank },
  "matrix.inv": {
    p: "id",
    f: (a, _x, _s, e) => {
      const m = square(mat(a[0], e), e);
      const n = m.cols;
      const out = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));
      return eliminate(numeric(m), out).rank === n ? new PMat(out, n, m.t) : NaN;
    },
  },
  "matrix.kron": {
    p: "id1 id2",
    f: (a, _x, _s, e) => {
      const p = mat(a[0], e);
      const q = mat(a[1], e);
      return grid(rowsOf(p) * rowsOf(q), p.cols * q.cols, (i, j) => N(p.m[Math.floor(i / rowsOf(q))][Math.floor(j / q.cols)]) * N(q.m[i % rowsOf(q)][j % q.cols]), p.t);
    },
  },
};

export const MAP: Record<string, Builtin> = {
  "map.new": { p: "", f: (_a, _x, _s, e) => new PMap(new Map(), `map<${e.targ ?? "string,float"}>`) },
  "map.put": {
    p: "id key value",
    f: (a, _x, _s, e) => {
      const m = map(a[0], e).m;
      const k = a[1] ?? NaN;
      const prev = m.get(k);
      m.set(k, a[2] ?? NaN);
      return prev ?? NaN;
    },
  },
  "map.get": { p: "id key", f: (a, _x, _s, e) => map(a[0], e).m.get(a[1] ?? NaN) ?? NaN },
  "map.contains": { p: "id key", f: (a, _x, _s, e) => map(a[0], e).m.has(a[1] ?? NaN) },
  "map.remove": {
    p: "id key",
    f: (a, _x, _s, e) => {
      const m = map(a[0], e).m;
      const k = a[1] ?? NaN;
      const prev = m.get(k);
      m.delete(k);
      return prev ?? NaN;
    },
  },
  "map.keys": { p: "id", f: (a, _x, _s, e) => ((m) => new PArr([...m.m.keys()], targs(m.t)[0]))(map(a[0], e)) },
  "map.values": { p: "id", f: (a, _x, _s, e) => ((m) => new PArr([...m.m.values()], targs(m.t)[1] ?? "float"))(map(a[0], e)) },
  "map.size": { p: "id", int: true, f: (a, _x, _s, e) => map(a[0], e).m.size },
  "map.clear": { p: "id", f: (a, _x, _s, e) => (map(a[0], e).m.clear(), NaN) },
  "map.copy": { p: "id", f: (a, _x, _s, e) => map(a[0], e).copy() },
  "map.put_all": {
    p: "id id2",
    f: (a, _x, _s, e) => {
      const m = map(a[0], e).m;
      for (const [k, v] of map(a[1], e).m) m.set(k, v);
      return NaN;
    },
  },
};
