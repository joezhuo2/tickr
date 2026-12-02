const DAY = 86_400;

function dayOf(y: number, m: number, d: number): number {
  return Date.UTC(y, m - 1, d) / 1000 / DAY;
}

function dow(day: number): number {
  return (((day + 4) % 7) + 7) % 7;
}

function nthWeekday(y: number, m: number, weekday: number, n: number): number {
  const first = dayOf(y, m, 1);
  return first + ((weekday - dow(first) + 7) % 7) + (n - 1) * 7;
}

function lastWeekday(y: number, m: number, weekday: number): number {
  const last = dayOf(y, m + 1, 0);
  return last - ((dow(last) - weekday + 7) % 7);
}

function easter(y: number): number {
  const a = y % 19;
  const b = Math.floor(y / 100);
  const c = y % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  return dayOf(y, month, ((h + l - 7 * m + 114) % 31) + 1);
}

function observed(day: number): number {
  const w = dow(day);
  return w === 6 ? day - 1 : w === 0 ? day + 1 : day;
}

const cache = new Map<number, Set<number>>();

function holidays(y: number): Set<number> {
  let set = cache.get(y);
  if (set) return set;
  const newYear = dayOf(y, 1, 1);
  set = new Set([
    nthWeekday(y, 1, 1, 3),
    nthWeekday(y, 2, 1, 3),
    easter(y) - 2,
    lastWeekday(y, 5, 1),
    observed(dayOf(y, 7, 4)),
    nthWeekday(y, 9, 1, 1),
    nthWeekday(y, 11, 4, 4),
    observed(dayOf(y, 12, 25)),
  ]);
  // NYSE does not close on Friday Dec 31 for a New Year's Day that falls on Saturday
  if (dow(newYear) !== 6) set.add(observed(newYear));
  if (y >= 2022) set.add(observed(dayOf(y, 6, 19)));
  cache.set(y, set);
  return set;
}

function yearOf(day: number): number {
  return new Date(day * DAY * 1000).getUTCFullYear();
}

export function isMarketHoliday(day: number): boolean {
  return holidays(yearOf(day)).has(day);
}

export function isEarlyClose(day: number): boolean {
  const y = yearOf(day);
  const w = dow(day);
  if (day === nthWeekday(y, 11, 4, 4) + 1) return true;
  return (day === dayOf(y, 7, 3) || day === dayOf(y, 12, 24)) && w >= 1 && w <= 4;
}

export function isTradingDay(day: number): boolean {
  const w = dow(day);
  return w !== 0 && w !== 6 && !isMarketHoliday(day);
}
