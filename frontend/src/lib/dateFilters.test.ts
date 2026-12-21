import assert from 'node:assert/strict';
import {
  getDefaultCurrentFinancialYear,
  getLatestFourFinancialYears,
  isDateWithinBounds,
  resolvePeriodDateBounds,
  sortFinancialYearsNewestFirst,
} from './dateFilters.ts';
import type { FinancialYear } from '../api.ts';

const sampleYears: FinancialYear[] = [
  { id: 1, label: 'FY 2021-22', start_date: '2021-04-01', end_date: '2022-03-31', created_at: '' },
  { id: 2, label: 'FY 2024-25', start_date: '2024-04-01', end_date: '2025-03-31', created_at: '' },
  { id: 3, label: 'FY 2022-23', start_date: '2022-04-01', end_date: '2023-03-31', created_at: '' },
  { id: 4, label: 'FY 2026-27', start_date: '2026-04-01', end_date: '2027-03-31', created_at: '' },
  { id: 5, label: 'FY 2025-26', start_date: '2025-04-01', end_date: '2026-03-31', created_at: '' },
  { id: 6, label: 'FY 2023-24', start_date: '2023-04-01', end_date: '2024-03-31', created_at: '' },
];

// 1. Sort newest first & keep strictly top 4 (older 2022-23 and 2021-22 excluded)
const sorted = sortFinancialYearsNewestFirst(sampleYears);
assert.equal(sorted.length, 6);
assert.equal(sorted[0].label, 'FY 2026-27');

const top4 = getLatestFourFinancialYears(sampleYears);
assert.deepEqual(
  top4.map((y) => y.label),
  ['FY 2026-27', 'FY 2025-26', 'FY 2024-25', 'FY 2023-24']
);

// 1b. Default Current Financial Year selection
assert.equal(getDefaultCurrentFinancialYear(sampleYears, '2026-12-21')?.label, 'FY 2026-27');
assert.equal(getDefaultCurrentFinancialYear(sampleYears, '2025-11-15')?.label, 'FY 2025-26');
assert.equal(getDefaultCurrentFinancialYear([], '2026-12-21'), null);

// 2. Resolve bounds for 'all', 'by_date', and 'fy:<id>'
assert.equal(resolvePeriodDateBounds('all', '', '', top4), null);

const byDateBounds = resolvePeriodDateBounds('by_date', '2026-05-01', '2026-05-31', top4);
assert.deepEqual(byDateBounds, { startDate: '2026-05-01', endDate: '2026-05-31' });
assert.equal(isDateWithinBounds('2026-05-15', byDateBounds), true);
assert.equal(isDateWithinBounds('2026-05-01T10:30:00Z', byDateBounds), true);
assert.equal(isDateWithinBounds('2026-06-01', byDateBounds), false);

const fy25Bounds = resolvePeriodDateBounds('fy:5', '', '', top4);
assert.deepEqual(fy25Bounds, { startDate: '2025-04-01', endDate: '2026-03-31' });
assert.equal(isDateWithinBounds('2025-11-10', fy25Bounds), true);
assert.equal(isDateWithinBounds('2026-04-01', fy25Bounds), false);

// 3. Archived 5th/6th FYs not in top4 resolve to null (not exposed in dropdowns)
assert.equal(resolvePeriodDateBounds('fy:1', '', '', top4), null);

console.log('ALL DATE & FINANCIAL YEAR FILTER TESTS PASSED');
