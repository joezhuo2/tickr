export function fitCount(widths: number[], available: number, more: number, gap: number): number {
  const total = widths.reduce((sum, w, i) => sum + w + (i ? gap : 0), 0);
  if (total <= available) return widths.length;
  let used = more;
  for (let i = 0; i < widths.length; i++) {
    used += widths[i] + gap;
    if (used > available) return i;
  }
  return widths.length;
}
