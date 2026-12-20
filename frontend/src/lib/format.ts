import {
  toPaise,
  formatPaiseINR,
  formatCompactPaiseINR,
  formatLedgerDate,
} from './money';

export * from './money';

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

export function formatRelativeTime(timestampMs: number | undefined, lang: 'gu' | 'en'): string {
  if (!timestampMs) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - timestampMs) / 1000));
  if (diffSec < 15) return lang === 'gu' ? 'હમણાં જ અપડેટ' : 'Updated just now';
  if (diffSec < 60) return lang === 'gu' ? `${diffSec} સે. પહેલાં` : `${diffSec}s ago`;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return lang === 'gu' ? `${mins} મિનિટ પહેલાં` : `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  return lang === 'gu' ? `${hrs} કલાક પહેલાં` : `${hrs}h ago`;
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
