import assert from 'node:assert/strict';
import { isSnapshotDirty } from './dirtyState.ts';

// 1. Untouched new voucher form: "" vs "0" vs "0.00" and auto-generated voucherNo -> NOT dirty
{
  const initial = {
    date: '2026-12-20',
    voucherNo: 'VCH-1234',
    status: 'ચૂકવેલ',
    revenue: '',
    cost: '0',
    expenses: '',
    paymentMode: 'રોકડ (Cash)',
    particulars: '',
    globalCustomValues: {},
    customFields: [],
  };
  const current = {
    date: '2026-12-20',
    voucherNo: 'VCH-9999', // regenerated auto voucher no must be ignored
    status: 'ચૂકવેલ',
    revenue: '0.00',
    cost: '',
    expenses: '0',
    paymentMode: 'રોકડ (Cash)',
    particulars: '   ', // whitespace only must normalize to ""
    globalCustomValues: { Brokerage: '' },
    customFields: [{ key: '  ', value: '' }],
  };
  assert.equal(
    isSnapshotDirty(initial, current, {
      ignoreKeys: ['voucherNo'],
      numericKeys: ['revenue', 'cost', 'expenses'],
    }),
    false,
    'Untouched/whitespace/zeroed form must NOT be dirty'
  );
}

// 2. Typing an amount then deleting back to empty -> NOT dirty
{
  const initial = {
    date: '2026-12-20',
    revenue: '',
    cost: '',
    expenses: '',
    particulars: '',
  };
  const edited = { ...initial, revenue: '2500' };
  assert.equal(
    isSnapshotDirty(initial, edited, { numericKeys: ['revenue', 'cost', 'expenses'] }),
    true,
    'Non-zero amount must be dirty'
  );

  const reverted = { ...edited, revenue: '' };
  assert.equal(
    isSnapshotDirty(initial, reverted, { numericKeys: ['revenue', 'cost', 'expenses'] }),
    false,
    'Clearing back to initial value must NOT stay dirty'
  );
}

// 3. Changing date or particulars -> dirty
{
  const initial = { date: '2026-12-20', particulars: 'Lot #1', amount: '1500' };
  assert.equal(
    isSnapshotDirty(initial, { ...initial, date: '2026-12-19' }, { numericKeys: ['amount'] }),
    true
  );
  assert.equal(
    isSnapshotDirty(initial, { ...initial, particulars: 'Lot #2' }, { numericKeys: ['amount'] }),
    true
  );
  assert.equal(
    isSnapshotDirty(initial, { ...initial, amount: '1500.00' }, { numericKeys: ['amount'] }),
    false,
    'Equivalent numeric string formatting 1500 == 1500.00 must NOT be dirty'
  );
}

console.log('ALL DIRTY-STATE TESTS PASSED');
