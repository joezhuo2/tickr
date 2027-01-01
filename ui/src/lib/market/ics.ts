import { untimed, type WatchEntry } from "./calendar";
import type { MarketEvent } from "../types";

export interface IcsEvent {
  uid: string;
  title: string;
  start: number | string;
  description?: string;
}

const CRLF = "\r\n";
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

export function icsText(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r\n|\r|\n/g, "\\n");
}

const octets = (cp: number) => (cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4);

export function foldLine(line: string): string {
  const parts: string[] = [];
  let cur = "";
  let used = 0;
  let room = 75;
  for (const ch of line) {
    const n = octets(ch.codePointAt(0)!);
    if (used + n > room) {
      parts.push(cur);
      cur = "";
      used = 0;
      room = 74;
    }
    cur += ch;
    used += n;
  }
  parts.push(cur);
  return parts.join(`${CRLF} `);
}

function utcStamp(t: number): string {
  return new Date(Math.floor(t) * 1000).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

function validDay(d: string): boolean {
  return DAY.test(d) && new Date(`${d}T00:00:00Z`).toISOString().startsWith(d);
}

export function buildIcs(events: IcsEvent[], now: number): string {
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//tickr//Events//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH"];
  const stamp = utcStamp(now);
  for (const e of events) {
    let start: string;
    if (typeof e.start === "number") {
      if (!Number.isFinite(e.start)) continue;
      start = `DTSTART:${utcStamp(e.start)}`;
    } else {
      if (!validDay(e.start)) continue;
      start = `DTSTART;VALUE=DATE:${e.start.replace(/-/g, "")}`;
    }
    lines.push("BEGIN:VEVENT", `UID:${icsText(e.uid)}`, `DTSTAMP:${stamp}`, start, `SUMMARY:${icsText(e.title)}`);
    if (e.description) lines.push(`DESCRIPTION:${icsText(e.description)}`);
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(foldLine).join(CRLF) + CRLF;
}

export function macroIcs(e: MarketEvent): IcsEvent {
  const figures = [e.period && `For ${e.period}`, e.actual && `Actual ${e.actual}`, e.expected && `Expected ${e.expected}`, e.prior && `Prior ${e.prior}`].filter(Boolean).join("\n");
  return { uid: `${e.id}@economic.tickr`, title: e.country ? `${e.country} ${e.name}` : e.name, start: untimed(e.at) ? new Date(e.at * 1000).toISOString().slice(0, 10) : e.at, description: figures || undefined };
}

export function watchIcs(e: WatchEntry): IcsEvent {
  const m = DAY.exec(e.date);
  const when = !m ? e.date : e.kind === "earnings" ? `${m[1]}Q${Math.ceil(Number(m[2]) / 3)}` : `${m[1]}-${m[2]}`;
  const notes = [e.estimated && "Estimated date", e.eps != null && `EPS estimate ${e.eps.toFixed(2)}`].filter(Boolean).join("\n");
  return { uid: `${e.symbol}-${e.kind}-${when}@watchlist.tickr`, title: `${e.symbol} ${e.kind === "earnings" ? "earnings" : "ex-dividend"}`, start: e.date, description: notes || undefined };
}
