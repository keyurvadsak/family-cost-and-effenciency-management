/**
 * Pure Date & Financial Year Filtering Utilities.
 * Always keeps at most the latest 4 Financial Years (sorted newest start_date first)
 * for filter dropdown options so older archived years are never shown in dropdowns.
 */
import type { FinancialYear } from '../api';
import { getIstTodayIso } from './dateInput.ts';

export type PeriodSelection = 'all' | 'by_date' | `fy:${number}`;

export function sortFinancialYearsNewestFirst(years: FinancialYear[] | undefined | null): FinancialYear[] {
  if (!Array.isArray(years)) return [];
  return [...years].sort((a, b) => {
    const startCmp = b.start_date.localeCompare(a.start_date);
    if (startCmp !== 0) return startCmp;
    const endCmp = b.end_date.localeCompare(a.end_date);
    if (endCmp !== 0) return endCmp;
    return b.id - a.id;
  });
}

/**
 * Extract strictly the latest 4 Financial Years for user filter dropdowns.
 * Older previous years beyond index 3 are excluded.
 */
export function getLatestFourFinancialYears(years: FinancialYear[] | undefined | null): FinancialYear[] {
  return sortFinancialYearsNewestFirst(years).slice(0, 4);
}

/**
 * Pick the default Current Financial Year from the latest 4 years:
 *  1. The year whose [start_date, end_date] contains today's IST date
 *  2. Otherwise, any year flagged is_default
 *  3. Otherwise, the newest configured financial year
 */
export function getDefaultCurrentFinancialYear(
  years: FinancialYear[] | undefined | null,
  todayIso: string = getIstTodayIso()
): FinancialYear | null {
  const top4 = getLatestFourFinancialYears(years);
  if (top4.length === 0) return null;
  const active = top4.find((fy) => fy.start_date <= todayIso && fy.end_date >= todayIso);
  if (active) return active;
  const flagged = top4.find((fy) => fy.is_default);
  if (flagged) return flagged;
  return top4[0];
}

/** Resolve active [startDate, endDate] bounds for a PeriodSelection value. */
export function resolvePeriodDateBounds(
  selection: PeriodSelection,
  customStart: string,
  customEnd: string,
  latestYears: FinancialYear[]
): { startDate: string; endDate: string } | null {
  if (selection === 'all') return null;

  if (selection === 'by_date') {
    if (!customStart && !customEnd) return null;
    return {
      startDate: customStart || '',
      endDate: customEnd || '',
    };
  }

  if (selection.startsWith('fy:')) {
    const id = parseInt(selection.slice(3), 10);
    const fy = latestYears.find((y) => y.id === id);
    if (!fy) return null;
    return {
      startDate: fy.start_date,
      endDate: fy.end_date,
    };
  }

  return null;
}

/** Test whether an ISO date string (YYYY-MM-DD or ISO timestamp) falls within [startDate, endDate] inclusive. */
export function isDateWithinBounds(
  rawDate: string | null | undefined,
  bounds: { startDate: string; endDate: string } | null
): boolean {
  if (!bounds) return true;
  const iso = (rawDate || '').split('T')[0].trim();
  if (!iso) return false;
  if (bounds.startDate && iso < bounds.startDate) return false;
  if (bounds.endDate && iso > bounds.endDate) return false;
  return true;
}
