import assert from 'node:assert/strict';
import {
  toPaise,
  fromPaise,
  formatPaiseINR,
  formatCompactPaiseINR,
  computeLedgerStatement,
  formatLedgerDate,
  sanitizeDecimalInput,
} from './money.ts';

// 1. Float drift prevention (paise integer math)
assert.equal(toPaise(0.1) + toPaise(0.2), 30);
assert.equal(fromPaise(toPaise('999999999.99')), 999999999.99);
assert.equal(formatPaiseINR(toPaise(100000)), '₹1,00,000');
assert.equal(formatPaiseINR(toPaise(999999999)), '₹99,99,99,999');
assert.equal(formatCompactPaiseINR(toPaise(3848530)).compact, '₹38.49 L');
assert.equal(formatCompactPaiseINR(toPaise(15200000)).compact, '₹1.52 Cr');

// 2. Fixture: Master Cashbook Expense Account ("EXPENSES:BHEGA:BIG" - Debit-normal)
const bhegaBigFixture = [
  {
    id: 30,
    date: '2026-11-03',
    description: 'DIWALI VAPARVA LIDHELA (50MT+25JT+25HT)',
    transfer_account: 'Cashbook',
    transfer_account_label: 'રોકડ સિલક',
    split_amount: 100000,
  },
  {
    id: 10,
    date: '2026-10-27',
    description: 'diwali ghre vaprava 15000x(jt 5+ ht 6+ mt 5)',
    transfer_account: 'Cashbook',
    transfer_account_label: 'રોકડ સિલક',
    split_amount: 240000,
  },
  {
    id: 20,
    date: '2026-11-02',
    description: 'Manthan Rupiya Shreefal na',
    transfer_account: 'Cashbook',
    transfer_account_label: 'રોકડ સિલક',
    split_amount: 896200,
  },
];

const expStmt = computeLedgerStatement(bhegaBigFixture, 'EXPENSE', 0);
assert.equal(expStmt.totalDebitPaise, toPaise(1236200));
assert.equal(expStmt.totalCreditPaise, 0);
assert.equal(expStmt.closingPaise, toPaise(1236200));
assert.equal(expStmt.closingSide, 'Dr');
assert.equal(expStmt.reconciled, true);
// Chronological sorting verified
assert.equal(expStmt.rows[0].raw.date, '2026-10-27');
assert.equal(expStmt.rows[1].raw.date, '2026-11-02');
assert.equal(expStmt.rows[2].raw.date, '2026-11-03');
// Running balance progression equals closing on last row
assert.equal(expStmt.rows[0].runningNormalPaise, toPaise(240000));
assert.equal(expStmt.rows[1].runningNormalPaise, toPaise(1136200));
assert.equal(expStmt.rows[2].runningNormalPaise, expStmt.closingPaise);
assert.equal(expStmt.monthGroups.length, 2); // Oct 2026 & Nov 2026

// 3. Fixture: Asset Account ("ASSETS:EMBRO-AKASH/MAYANK-INVEST PF" - Debit-normal with Debit & Credit)
const assetFixture = [
  { id: 1, date: '2025-04-22', description: '22-4-25 invest mayankbhai', split_amount: 2500000 },
  { id: 2, date: '2025-05-22', description: '22-5-25 invest mayankbhai', split_amount: 1500000 },
  { id: 3, date: '2026-06-30', description: '30-6-26 invest mayankbhai withdrawal', split_amount: -1881927 },
];
const assetStmt = computeLedgerStatement(assetFixture, 'ASSET', 0);
assert.equal(assetStmt.totalDebitPaise, toPaise(4000000));
assert.equal(assetStmt.totalCreditPaise, toPaise(1881927));
assert.equal(assetStmt.closingPaise, toPaise(2118073));
assert.equal(assetStmt.closingSide, 'Dr');
assert.equal(assetStmt.rows[2].runningDisplay, '₹21,18,073 Dr');
assert.equal(assetStmt.reconciled, true);

// 4. Fixture: Credit-normal Liability Account flipping to Dr when over-repaid
const liabFixture = [
  { id: 1, date: '2026-01-10', description: 'Loan taken', split_amount: -50000 },
  { id: 2, date: '2026-02-10', description: 'Loan over-repaid', split_amount: 60000 },
];
const liabStmt = computeLedgerStatement(liabFixture, 'LIABILITY', 0);
assert.equal(liabStmt.closingSide, 'Dr');
assert.equal(liabStmt.closingFormatted, '₹10,000 Dr');

// 5. IST Date formatting & Input sanitizer
assert.equal(formatLedgerDate('2026-11-03', 'en'), '03 Nov 2026');
assert.equal(formatLedgerDate('2026-11-03', 'gu'), '03 નવે 2026');
assert.equal(sanitizeDecimalInput('abc1,234.567xyz'), '1234.56');

console.log('ALL FRONTEND MONEY & LEDGER TESTS PASSED');
