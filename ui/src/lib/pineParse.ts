import { fail } from "./pineBase";

export type Lit = number | boolean | string;
export type Call = { k: "call"; name: string; args: Node[]; named: Record<string, Node>; line: number; recv?: Node; targ?: string };
export type Node =
  | { k: "lit"; v: Lit; int: boolean; line: number; pos: number; len: number }
  | { k: "id"; name: string; line: number }
  | Call
  | { k: "un"; op: string; a: Node; line: number }
  | { k: "bin"; op: string; a: Node; b: Node; line: number }
  | { k: "tern"; c: Node; a: Node; b: Node; line: number }
  | { k: "idx"; a: Node; n: Node; line: number }
  | { k: "fld"; a: Node; name: string; line: number }
  | { k: "tup"; items: Node[]; line: number }
  | { k: "if"; cond: Node; then: Stmt[]; else: Stmt[]; line: number }
  | { k: "switch"; subj: Node | null; arms: { c: Node | null; body: Stmt[] }[]; line: number }
  | { k: "for"; v: string; from: Node; to: Node; by: Node | null; body: Stmt[]; line: number }
  | { k: "forin"; i: string | null; v: string; arr: Node; body: Stmt[]; line: number }
  | { k: "while"; cond: Node; body: Stmt[]; line: number };
export type FnParam = { name: string; def: Node | null; type: string | null };
export type Field = { name: string; type: string; def: Node | null; line: number };
export type Stmt =
  | { k: "decl"; names: string[]; tuple: boolean; init: Node; persist: boolean; type: string | null; line: number }
  | { k: "set"; name: string; op: string; value: Node; line: number; obj?: Node }
  | { k: "expr"; e: Node; line: number }
  | { k: "fn"; name: string; params: FnParam[]; body: Stmt[]; line: number; method?: boolean }
  | { k: "type"; name: string; fields: Field[]; line: number }
  | { k: "enum"; name: string; fields: { name: string; title: Node | null; line: number }[]; line: number }
  | { k: "import"; name: string; alias: string; line: number }
  | { k: "break" | "continue"; line: number };

type Tok = { t: "num" | "str" | "id" | "op" | "nl" | "in" | "de" | "end"; v: string; line: number; pos: number };

const TOKEN = /[ \t\r]+|\/\/.*|(\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|#[0-9a-fA-F]{6,8}\b)|([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*)|(:=|==|!=|<=|>=|=>|[-+*/%]=|[-+*/%<>=?:,()[\].])/y;
export const KEYWORDS = new Set(["if", "else", "for", "while", "switch", "var", "varip", "import", "export", "type", "method", "enum", "and", "or", "not", "break", "continue"]);
const BLOCKS = new Set(["if", "switch", "for", "while"]);
const QUALIFIERS = new Set(["series", "simple", "const"]);
export const TYPE_WORDS = new Set(["int", "float", "bool", "string", "color", "line", "label", "box", "table", "linefill", "polyline", "array", "matrix", "map"]);
const SET = /^(:|[-+*/%])=$/;
const PREC = new Map(Object.entries({ or: 1, and: 2, "==": 3, "!=": 3, "<": 4, "<=": 4, ">": 4, ">=": 4, "+": 5, "-": 5, "*": 6, "/": 6, "%": 6 }));

function lex(src: string): Tok[] {
  const out: Tok[] = [];
  const levels = [0];
  let depth = 0;
  let pos = 0;
  let line = 0;
  for (const text of src.split("\n")) {
    line++;
    const toks: Tok[] = [];
    let at = 0;
    while (at < text.length) {
      TOKEN.lastIndex = at;
      const m = TOKEN.exec(text);
      if (!m) return fail(line, `unexpected character '${text[at]}'`);
      at = TOKEN.lastIndex;
      const t = m[1] != null ? "num" : m[2] != null ? "str" : m[3] != null ? "id" : m[4] != null ? "op" : null;
      if (t) toks.push({ t, v: m[0], line, pos: pos + m.index });
    }
    pos += text.length + 1;
    if (!toks.length) continue;
    const indent = /^[ \t]*/.exec(text)![0].replace(/\t/g, "    ").length;
    if (depth === 0 && (indent % 4 === 0 || !out.length)) {
      if (out.length) out.push({ t: "nl", v: "", line: out[out.length - 1].line, pos });
      if (indent > levels[levels.length - 1]) {
        levels.push(indent);
        out.push({ t: "in", v: "", line, pos });
      }
      while (indent < levels[levels.length - 1]) {
        levels.pop();
        out.push({ t: "de", v: "", line, pos });
      }
      if (indent !== levels[levels.length - 1]) fail(line, "inconsistent indentation");
    }
    for (const tok of toks) {
      if (tok.t === "op" && (tok.v === "(" || tok.v === "[")) depth++;
      if (tok.t === "op" && (tok.v === ")" || tok.v === "]")) depth = Math.max(0, depth - 1);
      out.push(tok);
    }
  }
  line = out.length ? out[out.length - 1].line : 1;
  out.push({ t: "nl", v: "", line, pos });
  for (let k = 1; k < levels.length; k++) out.push({ t: "de", v: "", line, pos });
  out.push({ t: "end", v: "", line, pos });
  return out;
}

const unescape = (s: string) => s.replace(/\\(.)/g, (_, c: string) => (c === "n" ? "\n" : c === "t" ? "\t" : c));

export function parse(src: string): Stmt[] {
  const toks = lex(src);
  let p = 0;
  const is = (v: string, t: Tok["t"] = "op") => toks[p].t === t && toks[p].v === v;
  const eat = (v: string, t: Tok["t"] = "op") => is(v, t) && !!++p;
  const show = (tok: Tok) => (tok.t === "nl" ? "the end of the line" : tok.t === "end" || tok.t === "de" ? "the end of the block" : tok.t === "in" ? "indentation" : `'${tok.v}'`);
  const want = (v: string, t: Tok["t"] = "op") => eat(v, t) || fail(toks[p].line, `expected '${v}' but found ${show(toks[p])}`);
  const name = (): string => (toks[p].t === "id" && !KEYWORDS.has(toks[p].v) && !toks[p].v.includes(".") ? toks[p++].v : fail(toks[p].line, `expected a name but found ${show(toks[p])}`));
  const opens = () => toks[p].t === "nl" && toks[p + 1].t === "in";
  const utypes = new Set<string>();

  function generic(line: number): string {
    const parts: string[] = [];
    let d = 1;
    for (;;) {
      const t = toks[p];
      if (t.t !== "id" && t.t !== "op") fail(line, `expected '>' but found ${show(t)}`);
      p++;
      if (t.v === "<") d++;
      else if (t.v === ">" && --d === 0) return parts.join("");
      parts.push(t.v);
    }
  }

  function expr(): Node {
    const tok = toks[p];
    if (tok.t === "id" && BLOCKS.has(tok.v)) return block();
    const c = binary(1);
    if (!eat("?")) return c;
    const a = expr();
    want(":");
    return { k: "tern", c, a, b: expr(), line: c.line };
  }

  function binary(min: number): Node {
    let a = unary();
    for (;;) {
      const tok = toks[p];
      const prec = tok.t === "op" || tok.t === "id" ? PREC.get(tok.v) : undefined;
      if (prec == null || prec < min) return a;
      p++;
      a = { k: "bin", op: tok.v, a, b: binary(prec + 1), line: tok.line };
    }
  }

  function unary(): Node {
    const tok = toks[p];
    if (eat("-") || eat("+") || eat("not", "id")) return { k: "un", op: tok.v, a: unary(), line: tok.line };
    let a = primary();
    for (;;) {
      if (eat("[")) {
        const n = expr();
        want("]");
        a = { k: "idx", a, n, line: a.line };
      } else if (eat(".")) {
        const m = toks[p];
        if (m.t !== "id" || KEYWORDS.has(m.v)) name();
        p++;
        const segs = m.v.split(".");
        const id = segs.pop()!;
        for (const f of segs) a = { k: "fld", a, name: f, line: m.line };
        a = eat("(") ? { ...args(id, m.line), recv: a } : { k: "fld", a, name: id, line: m.line };
      } else return a;
    }
  }

  function args(fn: string, line: number): Call {
    const list: Node[] = [];
    const named: Record<string, Node> = {};
    while (!is(")")) {
      if (toks[p].t === "id" && toks[p + 1].t === "op" && toks[p + 1].v === "=") {
        const key = toks[p].v;
        p += 2;
        named[key] = expr();
      } else if (Object.keys(named).length) fail(toks[p].line, "a positional argument cannot follow a named one");
      else list.push(expr());
      if (!eat(",")) break;
    }
    want(")");
    return { k: "call", name: fn, args: list, named, line };
  }

  function primary(): Node {
    const tok = toks[p++];
    const lit = (v: Lit, int = false): Node => ({ k: "lit", v, int, line: tok.line, pos: tok.pos, len: tok.v.length });
    if (tok.t === "num") return lit(Number(tok.v), /^\d+$/.test(tok.v));
    if (tok.t === "str") return lit(tok.v[0] === "#" ? tok.v : unescape(tok.v.slice(1, -1)));
    if (tok.t === "op" && tok.v === "(") {
      const e = expr();
      want(")");
      return e;
    }
    if (tok.t === "op" && tok.v === "[") {
      const items: Node[] = [];
      if (!is("]")) do items.push(expr());
      while (eat(","));
      want("]");
      return { k: "tup", items, line: tok.line };
    }
    if (tok.t !== "id") return fail(tok.line, `unexpected ${show(tok)}`);
    if (tok.v === "true" || tok.v === "false") return lit(tok.v === "true");
    if (KEYWORDS.has(tok.v)) return fail(tok.line, `'${tok.v}' is not supported here`);
    let targ: string | undefined;
    if (/\.new$/.test(tok.v) && is("<")) {
      p++;
      targ = generic(tok.line);
    }
    if (!eat("(")) return targ ? fail(tok.line, `expected '(' but found ${show(toks[p])}`) : { k: "id", name: tok.v, line: tok.line };
    return { ...args(tok.v, tok.line), targ };
  }

  function block(): Node {
    const tok = toks[p++];
    const line = tok.line;
    if (tok.v === "if") {
      const cond = expr();
      const then = body();
      let other: Stmt[] = [];
      if (eat("else", "id")) {
        const at = toks[p].line;
        other = is("if", "id") ? [{ k: "expr", e: block(), line: at }] : body();
      }
      return { k: "if", cond, then, else: other, line };
    }
    if (tok.v === "switch") {
      const subj = toks[p].t === "nl" ? null : expr();
      if (!opens()) fail(toks[p].line, `expected an indented block but found ${show(toks[p])}`);
      p += 2;
      const arms: { c: Node | null; body: Stmt[] }[] = [];
      while (toks[p].t !== "de") {
        if (toks[p].t === "nl") {
          p++;
          continue;
        }
        let c: Node | null = null;
        if (!eat("=>")) {
          c = expr();
          want("=>");
        }
        arms.push({ c, body: opens() ? body() : statement() });
      }
      p++;
      return { k: "switch", subj, arms, line };
    }
    if (tok.v === "for") {
      if (eat("[")) {
        const i = name();
        want(",");
        const v = name();
        want("]");
        want("in", "id");
        const arr = expr();
        return { k: "forin", i, v, arr, body: body(), line };
      }
      const v = name();
      if (eat("in", "id")) {
        const arr = expr();
        return { k: "forin", i: null, v, arr, body: body(), line };
      }
      want("=");
      const from = expr();
      want("to", "id");
      const to = expr();
      const by = eat("by", "id") ? expr() : null;
      return { k: "for", v, from, to, by, body: body(), line };
    }
    const cond = expr();
    return { k: "while", cond, body: body(), line };
  }

  function body(): Stmt[] {
    if (!opens()) fail(toks[p].line, `expected an indented block but found ${show(toks[p])}`);
    p += 2;
    const out: Stmt[] = [];
    while (toks[p].t !== "de") {
      if (toks[p].t === "nl") p++;
      else out.push(...statement());
    }
    p++;
    return out;
  }

  function end(comma = false) {
    if (toks[p - 1].t === "de") return;
    if (toks[p].t !== "nl" && !(comma && is(","))) fail(toks[p].line, `unexpected ${show(toks[p])}`);
    p++;
  }

  function arrowAfter(i: number): boolean {
    let d = 0;
    for (let j = i; j < toks.length; j++) {
      const t = toks[j];
      if (t.t === "nl" || t.t === "end") return false;
      if (t.t !== "op") continue;
      if (t.v === "(" || t.v === "[") d++;
      if ((t.v === ")" || t.v === "]") && --d === 0) return toks[j + 1].t === "op" && toks[j + 1].v === "=>";
    }
    return false;
  }

  function fn(method = false): Stmt {
    const line = toks[p].line;
    const id = toks[p].v;
    if (id.includes(".") || KEYWORDS.has(id)) fail(line, `'${id}' cannot be a function name`);
    p += 2;
    const params: FnParam[] = [];
    while (!is(")")) {
      const words: string[] = [];
      while (toks[p].t === "id") {
        let w = toks[p++].v;
        if (eat("<")) w = `${w}<${generic(line)}>`;
        if (is("[") && toks[p + 1].t === "op" && toks[p + 1].v === "]") {
          p += 2;
          w = `array<${w}>`;
        }
        words.push(w);
      }
      if (!words.length) fail(toks[p].line, `expected a parameter name but found ${show(toks[p])}`);
      const type = words.slice(0, -1).filter((w) => !QUALIFIERS.has(w)).pop() ?? null;
      params.push({ name: words[words.length - 1], def: eat("=") ? expr() : null, type });
      if (!eat(",")) break;
    }
    want(")");
    want("=>");
    return { k: "fn", name: id, params, body: opens() ? body() : statement(), line, method };
  }

  function typeDecl(): Stmt {
    const line = toks[p++].line;
    const id = name();
    utypes.add(id);
    if (!opens()) fail(toks[p].line, `expected an indented list of fields but found ${show(toks[p])}`);
    p += 2;
    const fields: Field[] = [];
    while (toks[p].t !== "de") {
      if (toks[p].t === "nl") {
        p++;
        continue;
      }
      const at = toks[p].line;
      eat("varip", "id");
      if (toks[p].t !== "id") fail(at, `expected a field type but found ${show(toks[p])}`);
      const type = typeName(at);
      const nm = name();
      fields.push({ name: nm, type, def: eat("=") ? expr() : null, line: at });
      end();
    }
    p++;
    return { k: "type", name: id, fields, line };
  }

  function tupleDecl(): boolean {
    let d = 0;
    for (let j = p; j < toks.length; j++) {
      const t = toks[j];
      if (t.t === "nl" || t.t === "end") return false;
      if (t.t !== "op") continue;
      if (t.v === "[" || t.v === "(") d++;
      if ((t.v === "]" || t.v === ")") && --d === 0) return toks[j + 1].t === "op" && toks[j + 1].v === "=";
    }
    return false;
  }

  function isType(): boolean {
    const t = toks[p];
    const n = toks[p + 1];
    if (t.t !== "id" || !(TYPE_WORDS.has(t.v) || utypes.has(t.v) || (t.v.includes(".") && n.t === "id" && !KEYWORDS.has(n.v)))) return false;
    return n.t === "id" || (n.t === "op" && (n.v === "<" || (n.v === "[" && toks[p + 2].v === "]")));
  }

  function enumDecl(): Stmt {
    const line = toks[p++].line;
    const id = name();
    utypes.add(id);
    if (!opens()) fail(toks[p].line, `expected an indented list of fields but found ${show(toks[p])}`);
    p += 2;
    const fields: { name: string; title: Node | null; line: number }[] = [];
    while (toks[p].t !== "de") {
      if (toks[p].t === "nl") {
        p++;
        continue;
      }
      const at = toks[p].line;
      fields.push({ name: name(), title: eat("=") ? expr() : null, line: at });
      end();
    }
    p++;
    return { k: "enum", name: id, fields, line };
  }

  function importDecl(): Stmt {
    const line = toks[p++].line;
    const parts: string[] = [];
    while (toks[p].t !== "nl" && toks[p].t !== "end" && !is("as", "id")) parts.push(toks[p++].v);
    const segs = parts.join("").split("/").filter(Boolean);
    if (segs.length > 1 && /^\d+$/.test(segs[segs.length - 1])) segs.pop();
    const lib = segs[segs.length - 1] ?? fail(line, "expected a library name after 'import'");
    const alias = eat("as", "id") ? name() : lib;
    end();
    return { k: "import", name: lib, alias, line };
  }

  function typeName(line: number): string {
    const t = toks[p++].v;
    if (eat("<")) return `${t}<${generic(line)}>`;
    if (eat("[")) {
      want("]");
      return `array<${t}>`;
    }
    return t;
  }

  function statement(): Stmt[] {
    const out = single();
    while (toks[p - 1].t === "op" && toks[p - 1].v === ",") out.push(...single());
    return out;
  }

  function single(): Stmt[] {
    const first = toks[p];
    const line = first.line;
    if (first.t === "in") fail(line, "unexpected indentation");
    if (first.t === "id") {
      const next = toks[p + 1];
      if (first.v === "break" || first.v === "continue") {
        p++;
        end(true);
        return [{ k: first.v, line }];
      }
      if (first.v === "export" && next.t === "id") {
        p++;
        return single();
      }
      if (first.v === "method" && next.t === "id") {
        if (!(toks[p + 2].t === "op" && toks[p + 2].v === "(")) fail(line, `expected '(' but found ${show(toks[p + 2])}`);
        p++;
        return [fn(true)];
      }
      if (first.v === "type" && next.t === "id") return [typeDecl()];
      if (first.v === "enum" && next.t === "id") return [enumDecl()];
      if (first.v === "import") return [importDecl()];
      if (first.v === "export") fail(line, "expected a declaration after 'export'");
      if (next.t === "op" && next.v === "(" && arrowAfter(p + 1)) return [fn()];
    }
    if (is("[") && tupleDecl()) {
      p++;
      const names: string[] = [];
      do names.push(name());
      while (eat(","));
      want("]");
      want("=");
      const init = expr();
      end(true);
      return [{ k: "decl", names, tuple: true, init, persist: false, type: null, line }];
    }
    const persist = eat("var", "id") || eat("varip", "id");
    while (toks[p].t === "id" && QUALIFIERS.has(toks[p].v) && toks[p + 1].t === "id") p++;
    const type = isType() ? typeName(line) : null;
    const nm = toks[p];
    const op = toks[p + 1].t === "op" ? toks[p + 1].v : "";
    const dot = nm.v.lastIndexOf(".");
    if (nm.t === "id" && (op === "=" || (!persist && !type && SET.test(op)))) {
      if (KEYWORDS.has(nm.v) || (dot >= 0 && op === "=")) fail(line, `cannot assign to '${nm.v}'`);
      p += 2;
      const value = expr();
      end(true);
      if (dot >= 0) return [{ k: "set", name: nm.v.slice(dot + 1), op, value, line, obj: { k: "id", name: nm.v.slice(0, dot), line } }];
      return [op === "=" ? { k: "decl", names: [nm.v], tuple: false, init: value, persist, type, line } : { k: "set", name: nm.v, op, value, line }];
    }
    if (persist || type) fail(line, `expected a declaration but found ${show(nm)}`);
    const e = expr();
    if (e.k === "fld" && toks[p].t === "op" && SET.test(toks[p].v)) {
      const op = toks[p++].v;
      const value = expr();
      end(true);
      return [{ k: "set", name: e.name, op, value, line, obj: e.a }];
    }
    end(true);
    return [{ k: "expr", e, line }];
  }

  const out: Stmt[] = [];
  while (toks[p].t !== "end") {
    if (toks[p].t === "nl" || toks[p].t === "de") p++;
    else out.push(...statement());
  }
  return out;
}

function locals(o: any, out: Set<string>): Set<string> {
  if (o && typeof o === "object") {
    if (o.k === "decl") for (const n of o.names) out.add(n);
    if (o.k === "for" || o.k === "forin") {
      out.add(o.v);
      if (o.i) out.add(o.i);
    }
    for (const key in o) locals(o[key], out);
  }
  return out;
}

export function prefixed(stmts: Stmt[], prefix: string): Stmt[] {
  const top = new Set<string>();
  for (const s of stmts) {
    if ((s.k === "fn" && !s.method) || s.k === "type" || s.k === "enum") top.add(s.name);
    else if (s.k === "decl") s.names.forEach((n) => top.add(n));
    else if (s.k === "import") top.add(s.alias);
  }
  const rename = (heads: Set<string>, n: string) => (heads.has(n.split(".")[0]) ? prefix + n : n);
  const retype = (heads: Set<string>, t: string | null) => t && t.replace(/[A-Za-z_][\w.]*/g, (w) => rename(heads, w));
  const visit = (o: any, heads: Set<string>): void => {
    if (!o || typeof o !== "object") return;
    if (Array.isArray(o)) {
      for (const v of o) visit(v, heads);
      return;
    }
    switch (o.k) {
      case "id":
        o.name = rename(heads, o.name);
        return;
      case "call":
        if (!o.recv) o.name = rename(heads, o.name);
        if (o.targ) o.targ = retype(heads, o.targ);
        break;
      case "decl":
        o.names = o.names.map((n: string) => rename(heads, n));
        o.type = retype(heads, o.type);
        break;
      case "set":
        if (!o.obj) o.name = rename(heads, o.name);
        break;
      case "type":
        o.name = rename(heads, o.name);
        for (const f of o.fields) f.type = retype(heads, f.type);
        break;
      case "enum":
        o.name = rename(heads, o.name);
        break;
      case "import":
        o.alias = prefix + o.alias;
        return;
      case "fn": {
        if (!o.method) o.name = rename(heads, o.name);
        const shadow = locals(o.body, new Set(o.params.map((q: FnParam) => q.name)));
        for (const q of o.params) {
          q.type = retype(heads, q.type);
          visit(q.def, heads);
        }
        visit(
          o.body,
          new Set([...heads].filter((h) => !shadow.has(h))),
        );
        return;
      }
    }
    for (const key in o) visit(o[key], heads);
  };
  visit(stmts, top);
  return stmts;
}
