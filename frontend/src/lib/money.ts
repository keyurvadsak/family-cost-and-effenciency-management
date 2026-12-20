/**
 * Precision Monetary Engine (Integer Paise Math — Zero Floating-Point Drift)
 * All accounting calculations run in integer paise (1 INR = 100 paise)
 * and format via Intl.NumberFormat('en-IN').
 */

export type BalanceSide = 'Dr' | 'Cr';

const inrWhole = new Intl.NumberFormat('en-IN', {
  maximumFractionDigits: 0,
});

const inrDecimal = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

/**
 * Convert INR number or numeric string cleanly to integer paise.
 * Avoids binary float inaccuracies (e.g. 19.99 * 100 = 1998.9999999999998).
 */
export function toPaise(value: number | string | null | undefined): number {
  if (value === null || value === undefined || value === '') return 0;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return 0;
    return Math.round((value + Number.EPSILON * Math.sign(value)) * 100);
  }
  const cleaned = String(value).replace(/,/g, '').replace(/₹/g, '').trim();
  if (!cleaned) return 0;
  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed)) return 0;
  return Math.round((parsed + Number.EPSILON * Math.sign(parsed)) * 100);
}

export function fromPaise(paise: number): number {
  return Math.round(paise) / 100;
}

export function sumPaise(values: readonly number[]): number {
  let total = 0;
  for (let i = 0; i < values.length; i++) {
    total += Math.round(values[i] || 0);
  }
  return total;
}

/**
 * Format integer paise as Indian Rupees (hides ".00", no brackets).
 * Never inserts a line-break opportunity between sign and symbol.
 */
export function formatPaiseINR(
  paise: number,
  options?: { showSign?: boolean; hideDecimals?: boolean }
): string {
  const rounded = Math.round(paise || 0);
  const { showSign = false, hideDecimals = false } = options || {};
  const absPaise = Math.abs(rounded);
  const hasRemainder = absPaise % 100 !== 0;
  const inrVal = absPaise / 100;

  const formatted =
    !hasRemainder || hideDecimals
      ? inrWhole.format(Math.round(inrVal))
      : inrDecimal.format(inrVal);

  if (rounded < 0) return `-₹${formatted}`;
  if (showSign && rounded > 0) return `+₹${formatted}`;
  return `₹${formatted}`;
}

export function formatCompactPaiseINR(
  paise: number,
  options?: { showSign?: boolean }
): { compact: string; full: string } {
  const rounded = Math.round(paise || 0);
  const showSign = options?.showSign ?? false;
  const full = formatPaiseINR(rounded, { showSign });
  const absInr = Math.abs(rounded) / 100;
  const prefix = rounded < 0 ? '-₹' : showSign && rounded > 0 ? '+₹' : '₹';

  if (absInr >= 1_00_00_000) {
    const v = (absInr / 1_00_00_000).toFixed(2).replace(/\.?0+$/, '');
    return { compact: `${prefix}${v} Cr`, full };
  }
  if (absInr >= 1_00_000) {
    const v = (absInr / 1_00_000).toFixed(2).replace(/\.?0+$/, '');
    return { compact: `${prefix}${v} L`, full };
  }
  if (absInr >= 10_000) {
    const v = (absInr / 1_000).toFixed(1).replace(/\.0$/, '');
    return { compact: `${prefix}${v} K`, full };
  }
  return { compact: full, full };
}

/**
 * Determine whether an account root type is Debit-normal (Asset, Cash, Bank, Expense)
 * vs Credit-normal (Liability, Equity, Income).
 */
export function isDebitNormalAccount(rootType?: string): boolean {
  const upper = (rootType || 'ASSET').toUpperCase();
  return upper === 'ASSET' || upper === 'CASH' || upper === 'BANK' || upper === 'EXPENSE';
}

/**
 * Compute natural side ("Dr" | "Cr") and display string from a signed normal balance.
 * Positive `normalBalancePaise` means the account sits on its normal side.
 * Negative `normalBalancePaise` means it flipped to the opposite side.
 */
export function formatAccountBalance(
  normalBalancePaise: number,
  rootType?: string
): {
  side: BalanceSide;
  absPaise: number;
  isFlipped: boolean;
  formatted: string;
  compact: string;
} {
  const debitNormal = isDebitNormalAccount(rootType);
  const rounded = Math.round(normalBalancePaise || 0);
  const absPaise = Math.abs(rounded);

  let side: BalanceSide;
  if (debitNormal) {
    side = rounded >= 0 ? 'Dr' : 'Cr';
  } else {
    side = rounded >= 0 ? 'Cr' : 'Dr';
  }

  const isFlipped = rounded < 0;
  const formattedAmt = formatPaiseINR(absPaise);
  const { compact } = formatCompactPaiseINR(absPaise);

  return {
    side,
    absPaise,
    isFlipped,
    formatted: `${formattedAmt} ${side}`,
    compact: `${compact} ${side}`,
  };
}

export interface RawLedgerEntry {
  id: number;
  date: string; // YYYY-MM-DD
  description: string;
  notes?: string | null;
  transfer_account?: string;
  transfer_account_label?: string;
  debit?: number;
  credit?: number;
  inflow?: number;
  outflow?: number;
  split_amount?: number;
}

export interface ComputedLedgerRow<T extends RawLedgerEntry = RawLedgerEntry> {
  raw: T;
  debitPaise: number;
  creditPaise: number;
  runningNormalPaise: number;
  runningDisplay: string;
  runningSide: BalanceSide;
  monthKey: string; // YYYY-MM
}

export interface MonthLedgerGroup<T extends RawLedgerEntry = RawLedgerEntry> {
  monthKey: string;
  rows: ComputedLedgerRow<T>[];
  monthDebitPaise: number;
  monthCreditPaise: number;
  monthEndNormalPaise: number;
  monthEndDisplay: string;
  monthEndSide: BalanceSide;
}

export interface ComputedLedgerResult<T extends RawLedgerEntry = RawLedgerEntry> {
  rows: ComputedLedgerRow<T>[];
  monthGroups: MonthLedgerGroup<T>[];
  openingPaise: number;
  totalDebitPaise: number;
  totalCreditPaise: number;
  closingPaise: number;
  closingSide: BalanceSide;
  closingFormatted: string;
  reconciled: boolean;
}

/**
 * Resolve exact Debit/Credit paise for an entry across both new (`debit`/`credit`)
 * and legacy (`split_amount`/`inflow`/`outflow`) payloads.
 */
export function resolveEntryDebitCreditPaise(entry: RawLedgerEntry, rootType?: string): {
  debitPaise: number;
  creditPaise: number;
} {
  if (typeof entry.debit === 'number' || typeof entry.credit === 'number') {
    return {
      debitPaise: Math.max(0, toPaise(entry.debit || 0)),
      creditPaise: Math.max(0, toPaise(entry.credit || 0)),
    };
  }
  if (typeof entry.split_amount === 'number') {
    const sp = toPaise(entry.split_amount);
    return {
      debitPaise: sp > 0 ? sp : 0,
      creditPaise: sp < 0 ? Math.abs(sp) : 0,
    };
  }
  // Fallback from legacy inflow/outflow
  const debitNormal = isDebitNormalAccount(rootType);
  const inP = Math.max(0, toPaise(entry.inflow || 0));
  const outP = Math.max(0, toPaise(entry.outflow || 0));
  if ((rootType || '').toUpperCase() === 'EXPENSE') {
    return { debitPaise: outP, creditPaise: inP };
  }
  return debitNormal ? { debitPaise: inP, creditPaise: outP } : { debitPaise: outP, creditPaise: inP };
}

/**
 * Compute chronological running balances, month subtotals, and reconcile totals.
 * Guarantees last row running balance === closing balance.
 */
export function computeLedgerStatement<T extends RawLedgerEntry>(
  entries: T[],
  rootType?: string,
  openingPaise = 0
): ComputedLedgerResult<T> {
  const debitNormal = isDebitNormalAccount(rootType);

  // Sort chronologically (oldest first, stable tie-break by id ASC)
  const chronological = [...entries].sort((a, b) => {
    const dateCmp = (a.date || '').localeCompare(b.date || '');
    if (dateCmp !== 0) return dateCmp;
    return (a.id || 0) - (b.id || 0);
  });

  let running = Math.round(openingPaise);
  let totalDebitPaise = 0;
  let totalCreditPaise = 0;

  const rows: ComputedLedgerRow<T>[] = chronological.map((entry) => {
    const { debitPaise, creditPaise } = resolveEntryDebitCreditPaise(entry, rootType);
    totalDebitPaise += debitPaise;
    totalCreditPaise += creditPaise;

    running = debitNormal
      ? running + debitPaise - creditPaise
      : running + creditPaise - debitPaise;

    const balFmt = formatAccountBalance(running, rootType);
    const monthKey = (entry.date || '').slice(0, 7) || 'unknown';

    return {
      raw: entry,
      debitPaise,
      creditPaise,
      runningNormalPaise: running,
      runningDisplay: balFmt.formatted,
      runningSide: balFmt.side,
      monthKey,
    };
  });

  const groupMap = new Map<string, ComputedLedgerRow<T>[]>();
  rows.forEach((r) => {
    const arr = groupMap.get(r.monthKey);
    if (arr) arr.push(r);
    else groupMap.set(r.monthKey, [r]);
  });

  const monthGroups: MonthLedgerGroup<T>[] = Array.from(groupMap.entries()).map(
    ([monthKey, gRows]) => {
      const mDebit = sumPaise(gRows.map((x) => x.debitPaise));
      const mCredit = sumPaise(gRows.map((x) => x.creditPaise));
      const last = gRows[gRows.length - 1];
      const endBal = formatAccountBalance(last.runningNormalPaise, rootType);
      return {
        monthKey,
        rows: gRows,
        monthDebitPaise: mDebit,
        monthCreditPaise: mCredit,
        monthEndNormalPaise: last.runningNormalPaise,
        monthEndDisplay: endBal.formatted,
        monthEndSide: endBal.side,
      };
    }
  );

  const expectedClosing = debitNormal
    ? Math.round(openingPaise) + totalDebitPaise - totalCreditPaise
    : Math.round(openingPaise) + totalCreditPaise - totalDebitPaise;

  const lastRunning = rows.length > 0 ? rows[rows.length - 1].runningNormalPaise : Math.round(openingPaise);
  const reconciled = expectedClosing === lastRunning;
  const closingFmt = formatAccountBalance(expectedClosing, rootType);

  return {
    rows,
    monthGroups,
    openingPaise: Math.round(openingPaise),
    totalDebitPaise,
    totalCreditPaise,
    closingPaise: expectedClosing,
    closingSide: closingFmt.side,
    closingFormatted: closingFmt.formatted,
    reconciled,
  };
}

/**
 * Format YYYY-MM-DD cleanly in IST (Asia/Kolkata) with localized month names:
 * EN -> "03 Nov 2026"
 * GU -> "03 નવે 2026"
 */
export function formatLedgerDate(dateStr?: string | null, lang: 'gu' | 'en' = 'gu'): string {
  if (!dateStr) return '—';
  const isoDate = dateStr.includes('T') ? dateStr.split('T')[0] : dateStr.trim();
  const parsed = new Date(`${isoDate}T12:00:00+05:30`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  const locale = lang === 'gu' ? 'gu-IN-u-nu-latn' : 'en-GB';
  return new Intl.DateTimeFormat(locale, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  })
    .format(parsed)
    .replace(',', '');
}

export function formatMonthHeading(monthKey: string, lang: 'gu' | 'en' = 'gu'): string {
  if (!monthKey || monthKey === 'unknown' || !monthKey.includes('-')) return monthKey;
  const parsed = new Date(`${monthKey}-15T12:00:00+05:30`);
  if (Number.isNaN(parsed.getTime())) return monthKey;
  const locale = lang === 'gu' ? 'gu-IN-u-nu-latn' : 'en-GB';
  return new Intl.DateTimeFormat(locale, {
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  }).format(parsed);
}

export function sanitizeDecimalInput(raw: string): string {
  const cleaned = raw.replace(/[^0-9.]/g, '');
  const parts = cleaned.split('.');
  if (parts.length <= 1) return cleaned;
  return `${parts[0]}.${parts.slice(1).join('').slice(0, 2)}`;
}
