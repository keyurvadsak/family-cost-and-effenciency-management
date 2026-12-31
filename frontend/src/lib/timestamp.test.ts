import assert from 'node:assert/strict';
import {
  formatIstDate,
  formatIstDateTime,
  formatIstTime,
  formatRelativeTime,
  getIstDateIsoFromTimestamp,
  parseTimestampMs,
} from './timestamp.ts';

// Naive UTC timestamp from SQLite/Postgres without 'Z' must parse identically to 'Z'
const naiveUtc = '2026-12-31T07:53:00';
const zUtc = '2026-12-31T07:53:00Z';
const spaceUtc = '2026-12-31 07:53:00';

assert.equal(parseTimestampMs(naiveUtc), parseTimestampMs(zUtc));
assert.equal(parseTimestampMs(spaceUtc), parseTimestampMs(zUtc));

// Midnight UTC crossing into IST next day (19:30 UTC Dec 30 == 01:00 AM IST Dec 31)
const midnightUtc = '2026-12-30T19:30:00';
assert.equal(getIstDateIsoFromTimestamp(midnightUtc), '2026-12-31');
assert.equal(formatIstDate(midnightUtc, 'en'), '31 Dec 2026');
assert.equal(formatIstDate(midnightUtc, 'gu'), '31 ડિસે 2026');
assert.equal(formatIstTime('2026-12-31T07:53:00'), '01:23 PM');
assert.equal(formatIstDateTime('2026-12-31T07:53:00', 'en'), '31 Dec 2026, 01:23 PM');

// Relative time units (never 238 hours ago!)
const now = parseTimestampMs('2026-12-31T07:53:30Z');
assert.equal(formatRelativeTime('2026-12-31T07:53:00', 'gu', { nowMs: now }), 'હમણાં જ');
assert.equal(formatRelativeTime('2026-12-31T07:53:20Z', 'en', { mode: 'updated', nowMs: now }), 'Updated just now');
assert.equal(formatRelativeTime('2026-12-31T07:48:30Z', 'gu', { nowMs: now }), '5 મિનિટ પહેલાં');
assert.equal(formatRelativeTime('2026-12-31T02:53:30Z', 'gu', { nowMs: now }), '5 કલાક પહેલાં');
assert.equal(formatRelativeTime('2026-12-21T07:53:30Z', 'gu', { nowMs: now }), '10 દિવસ પહેલાં');
assert.equal(formatRelativeTime('2026-12-21T07:53:30Z', 'en', { nowMs: now }), '10d ago');
assert.equal(formatRelativeTime('2026-10-15T07:53:30Z', 'en', { nowMs: now }), '2mo ago');
assert.equal(formatRelativeTime(null, 'gu'), '');

console.log('ALL TIMESTAMP & IST TESTS PASSED');
