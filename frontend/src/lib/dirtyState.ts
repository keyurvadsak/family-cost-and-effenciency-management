import { toPaise } from './money.ts';

export interface DirtyCompareOptions {
  /** Keys ignored even when present in snapshot (e.g. auto-generated voucherNo) */
  ignoreKeys?: string[];
  /** Keys whose empty string / "0" / 0 / "0.00" values should all normalize to integer paise 0 */
  numericKeys?: string[];
}

function normalizeValue(val: unknown, isNumeric = false): unknown {
  if (val === null || val === undefined) {
    return isNumeric ? 0 : '';
  }
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') {
    return isNumeric ? Math.round(val * 100) : val;
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (isNumeric) {
      if (!trimmed) return 0;
      return toPaise(trimmed);
    }
    return trimmed;
  }
  if (Array.isArray(val)) {
    return val
      .map((item) => normalizeValue(item, false))
      .filter((item) => {
        if (item && typeof item === 'object' && !Array.isArray(item)) {
          const entries = Object.values(item as Record<string, unknown>);
          return entries.some((v) => v !== '' && v !== 0 && v !== null && v !== undefined);
        }
        return item !== '';
      });
  }
  if (typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    const normalized: Record<string, unknown> = {};
    for (const k of Object.keys(obj).sort()) {
      const v = normalizeValue(obj[k], false);
      if (v !== '' && v !== undefined && v !== null) {
        normalized[k] = v;
      }
    }
    return normalized;
  }
  return val;
}

/**
 * Deep normalized dirty check for entry forms.
 * Ignores whitespace differences, "0" vs "" on numeric fields,
 * and auto-generated fields (e.g. voucherNo).
 */
export function isSnapshotDirty<T extends Record<string, unknown>>(
  initial: T | null,
  current: T | null,
  options?: DirtyCompareOptions
): boolean {
  if (!initial || !current) return false;
  const ignored = new Set(options?.ignoreKeys ?? []);
  const numeric = new Set(options?.numericKeys ?? []);

  const keys = new Set([...Object.keys(initial), ...Object.keys(current)]);
  for (const key of keys) {
    if (ignored.has(key)) continue;
    const isNum = numeric.has(key);
    const a = normalizeValue(initial[key], isNum);
    const b = normalizeValue(current[key], isNum);
    if (JSON.stringify(a) !== JSON.stringify(b)) {
      return true;
    }
  }
  return false;
}
