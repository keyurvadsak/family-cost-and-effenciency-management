import {
  toPaise,
  formatPaiseINR,
  formatCompactPaiseINR,
  formatLedgerDate,
} from './money';

export * from './money';
export * from './timestamp';

export function formatINR(
  amount: number | undefined | null,
  options?: { showSign?: boolean; hideDecimals?: boolean }
): string {
  return formatPaiseINR(toPaise(amount ?? 0), options);
}

export function formatCompactINR(
  amount: number | undefined | null,
  options?: { showSign?: boolean }
): { compact: string; full: string } {
  return formatCompactPaiseINR(toPaise(amount ?? 0), options);
}

export function formatDisplayDate(dateStr?: string | null, locale: 'gu' | 'en' = 'gu'): string {
  return formatLedgerDate(dateStr, locale);
}

export function formatMonthHeader(ym: string, locale: 'gu' | 'en' = 'gu'): string {
  const parts = ym.split('-');
  if (parts.length < 2) return ym;
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  if (!year || !month) return ym;
  const d = new Date(Date.UTC(year, month - 1, 15, 12, 0, 0));
  return new Intl.DateTimeFormat(locale === 'gu' ? 'gu-IN' : 'en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  }).format(d);
}

/**
 * Normalizes display typo ("DY 25-26" -> "FY 25-26") without mutating database records.
 */
export function formatFyLabel(label?: string | null): string {
  if (!label) return '';
  return label.trim().replace(/^dy\b/i, 'FY');
}

export function isSaveDataEnabled(): boolean {
  if (typeof navigator === 'undefined') return false;
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return Boolean(conn?.saveData);
}

export function exportToCSV(filename: string, headers: string[], rows: (string | number)[][]) {
  const escape = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
