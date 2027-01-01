export function cleanStyles<T>(raw: unknown, clean: (v: unknown) => T | null, known: (kind: string) => boolean, isDefault: (s: T) => boolean): Record<string, T> {
  const out: Record<string, T> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    const s = clean(v);
    if (s && known(k) && !isDefault(s)) out[k] = s;
  }
  return out;
}

export function withStyle<T>(map: Record<string, T>, kind: string, style: T, isDefault: (s: T) => boolean): Record<string, T> {
  const { [kind]: _, ...rest } = map;
  return isDefault(style) ? rest : { ...rest, [kind]: style };
}

export const allStyles = <T extends object>(kinds: readonly string[], style: T, isDefault: (s: T) => boolean): Record<string, T> => (isDefault(style) ? {} : Object.fromEntries(kinds.map((k) => [k, { ...style }])));
