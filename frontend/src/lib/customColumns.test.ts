import assert from 'node:assert/strict';
import {
  buildUniqueDataKey,
  evaluateCustomColumn,
  evaluateCustomColumnFooter,
  formatCustomColumnValue,
  formatFormulaExpression,
  normalizeCustomColumns,
  wouldCreateCycle,
  type CustomColumnConfig,
} from './customColumns.ts';

// 1. Legacy string columns normalize gracefully to optional number inputs
const normalized = normalizeCustomColumns([
  'Rate',
  {
    id: 'c_gross',
    name: 'Gross Rate',
    dataKey: 'gross_rate',
    fieldType: 'calculated',
    required: false,
    resultFormat: 'currency',
    formulaSteps: [
      { id: 's1', op: '+', operand: 'revenue' },
      { id: 's2', op: '-', operand: 'cost' },
      { id: 's3', op: '/', operand: 'production' },
    ],
  },
]);
assert.equal(normalized.length, 2);
assert.equal(normalized[0].fieldType, 'input');
assert.equal(normalized[0].required, false);
assert.equal(normalized[1].fieldType, 'calculated');

// 2. Multi-step sequential calculation: (100000 - 40000) / 500 = 120
const rows = [
  {
    revenue: 100000,
    cost: 40000,
    expenses: 10000,
    production: 500,
    custom_data: { Rate: 250 },
  },
  {
    revenue: 200000,
    cost: 50000,
    expenses: 20000,
    production: 1000,
    custom_data: { Rate: 300 },
  },
];

assert.equal(evaluateCustomColumn(normalized[1], rows[0], normalized), 120);
assert.equal(evaluateCustomColumn(normalized[1], rows[1], normalized), 150);
assert.equal(formatCustomColumnValue(120, normalized[1]), '₹120');

// 3. Weighted division footer: (300000 - 90000) / 1500 = 140
assert.equal(evaluateCustomColumnFooter(normalized[1], rows, normalized), 140);
// Sum input footer: 250 + 300 = 550
assert.equal(evaluateCustomColumnFooter(normalized[0], rows, normalized), 550);

// 4. Division by zero returns null safely (never NaN/Infinity)
const zeroProdRow = { revenue: 10000, cost: 2000, expenses: 0, production: 0, custom_data: {} };
assert.equal(evaluateCustomColumn(normalized[1], zeroProdRow, normalized), null);
assert.equal(formatCustomColumnValue(null, normalized[1]), '–');

// 5. Chained custom column + constant formula: Rate * Production + 500
const commissionCol: CustomColumnConfig = {
  id: 'c_comm',
  name: 'Payout',
  dataKey: 'payout',
  fieldType: 'calculated',
  required: false,
  resultFormat: 'currency',
  formulaSteps: [
    { id: '1', op: '*', operand: 'Rate' },
    { id: '2', op: '*', operand: 'production' },
    { id: '3', op: '+', operand: '__const__', constantValue: 500 },
  ],
};
const allCols = [...normalized, commissionCol];
assert.equal(evaluateCustomColumn(commissionCol, rows[0], allCols), 250 * 500 + 500);
assert.equal(evaluateCustomColumnFooter(commissionCol, rows, allCols), 125500 + 300500);

// 6. Cycle detection and unique dataKey generation
assert.equal(wouldCreateCycle('Rate', 'payout', allCols), true);
assert.equal(wouldCreateCycle('Rate', 'revenue', allCols), false);
assert.equal(buildUniqueDataKey('Rate', allCols), 'Rate_2');

const expr = formatFormulaExpression(normalized[1].formulaSteps, (k) => k.toUpperCase());
assert.equal(expr, '(REVENUE − COST) ÷ PRODUCTION');

console.log('ALL CUSTOM COLUMNS & FORMULA TESTS PASSED');
