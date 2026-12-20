import assert from 'node:assert/strict';
import {
  applyDateMask,
  formatDigitsLocale,
  isoToDisplayDDMMYYYY,
  parseDDMMYYYYToIso,
  toAsciiDigits,
} from './dateInput.ts';

assert.equal(isoToDisplayDDMMYYYY('2026-12-20', 'en'), '20/12/2026');
assert.equal(isoToDisplayDDMMYYYY('2026-12-20', 'gu'), '૨૦/૧૨/૨૦૨૬');
assert.equal(toAsciiDigits('૨૦/૧૨/૨૦૨૬'), '20/12/2026');
assert.equal(formatDigitsLocale('01/10/2026', 'gu'), '૦૧/૧૦/૨૦૨૬');
assert.equal(applyDateMask('20122026'), '20/12/2026');

// Leap year vs non-leap year validation
assert.deepEqual(parseDDMMYYYYToIso('29/02/2024'), { iso: '2024-02-29' });
assert.deepEqual(parseDDMMYYYYToIso('29/02/2025'), { iso: null, error: 'format' });
assert.deepEqual(parseDDMMYYYYToIso('૩૧/૦૪/૨૦૨૬'), { iso: null, error: 'format' });

// Min/Max bounds
assert.deepEqual(
  parseDDMMYYYYToIso('01/04/2026', '2026-04-02', '2026-12-31'),
  { iso: null, error: 'range' }
);
assert.deepEqual(
  parseDDMMYYYYToIso('૦૫/૦૪/૨૦૨૬', '2026-04-01', '2026-12-31'),
  { iso: '2026-04-05' }
);

console.log('ALL DATE INPUT TESTS PASSED');
