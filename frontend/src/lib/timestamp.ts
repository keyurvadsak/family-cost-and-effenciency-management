const istIsoDateFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const istClockFmt = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  hour: '2-digit',
  minute: '2-digit',
  hour12: true,
});

const guLedgerDateFmt = new Intl.DateTimeFormat('gu-IN-u-nu-latn', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  timeZone: 'Asia/Kolkata',
});

const enLedgerDateFmt = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  timeZone: 'Asia/Kolkata',
});

/**
 * Parse API timestamps cleanly in UTC when timezone offset is absent.
 * Prevents naive UTC ISO strings ("2026-12-31T07:53:00") from being
 * misread as local IST time (+05:30 shift).
 */
export function parseTimestampMs(input?: number | string | Date | null): number {
  if (input === null || input === undefined || input === '') return NaN;
  if (typeof input === 'number') return Number.isFinite(input) ? input : NaN;
  if (input instanceof Date) return input.getTime();

  const raw = String(input).trim();
  if (!raw) return NaN;

  // Date-only ISO string (YYYY-MM-DD) -> noon IST so it never shifts day boundaries
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return Date.parse(`${raw}T12:00:00+05:30`);
  }

  // Normalize SQL space separator ("YYYY-MM-DD HH:MM:SS...") to ISO "T"
  let normalized = raw.replace(/^(\d{4}-\d{2}-\d{2})\s+/, '$1T');

  // If ISO datetime lacks timezone info (no trailing Z, +HH:MM, -HH:MM, +HHMM, -HHMM), treat as UTC
  if (
    /^\d{4}-\d{2}-\d{2}T/.test(normalized) &&
    !/(?:Z|[+-]\d{2}:?\d{2})$/i.test(normalized)
  ) {
    normalized = `${normalized}Z`;
  }

  return Date.parse(normalized);
}

/**
 * Convert any UTC/ISO timestamp into YYYY-MM-DD in IST (Asia/Kolkata).
 */
export function getIstDateIsoFromTimestamp(input?: number | string | Date | null): string {
  const ms = parseTimestampMs(input);
  if (Number.isNaN(ms)) return '';
  return istIsoDateFmt.format(new Date(ms));
}

export function formatIstDate(
  input?: number | string | Date | null,
  lang: 'gu' | 'en' = 'gu'
): string {
  const ms = parseTimestampMs(input);
  if (Number.isNaN(ms)) return '—';
  const fmt = lang === 'gu' ? guLedgerDateFmt : enLedgerDateFmt;
  return fmt.format(new Date(ms)).replace(',', '');
}

export function formatIstTime(input?: number | string | Date | null): string {
  const ms = parseTimestampMs(input);
  if (Number.isNaN(ms)) return '';
  return istClockFmt.format(new Date(ms)).toUpperCase();
}

export function formatIstDateTime(
  input?: number | string | Date | null,
  lang: 'gu' | 'en' = 'gu'
): string {
  const ms = parseTimestampMs(input);
  if (Number.isNaN(ms)) return '—';
  const datePart = formatIstDate(ms, lang);
  const timePart = formatIstTime(ms);
  return timePart ? `${datePart}, ${timePart}` : datePart;
}

export function formatRelativeTime(
  input?: number | string | Date | null,
  lang: 'gu' | 'en' = 'gu',
  options?: { mode?: 'event' | 'updated'; nowMs?: number }
): string {
  const ms = parseTimestampMs(input);
  if (Number.isNaN(ms)) return '';
  const nowMs = options?.nowMs ?? Date.now();
  const mode = options?.mode ?? 'event';
  const diffSec = Math.max(0, Math.floor((nowMs - ms) / 1000));

  if (diffSec < 60) {
    if (mode === 'updated') {
      if (diffSec < 15) return lang === 'gu' ? 'હમણાં જ અપડેટ' : 'Updated just now';
      return lang === 'gu' ? `${diffSec} સે. પહેલાં` : `${diffSec}s ago`;
    }
    return lang === 'gu' ? 'હમણાં જ' : 'Just now';
  }

  const mins = Math.floor(diffSec / 60);
  if (mins < 60) {
    return lang === 'gu' ? `${mins} મિનિટ પહેલાં` : `${mins}m ago`;
  }

  const hrs = Math.floor(mins / 60);
  if (hrs < 24) {
    return lang === 'gu' ? `${hrs} કલાક પહેલાં` : `${hrs}h ago`;
  }

  const days = Math.floor(hrs / 24);
  if (days < 30) {
    return lang === 'gu' ? `${days} દિવસ પહેલાં` : `${days}d ago`;
  }

  const months = Math.floor(days / 30);
  if (months < 12) {
    return lang === 'gu' ? `${months} મહિના પહેલાં` : `${months}mo ago`;
  }

  const years = Math.floor(days / 365);
  return lang === 'gu' ? `${years} વર્ષ પહેલાં` : `${years}y ago`;
}
