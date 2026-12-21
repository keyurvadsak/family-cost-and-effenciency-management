/**
 * Dynamic Custom Columns & Multi-Step Formula Engine for Business Ledgers.
 * Supports:
 *  - Legacy string columns (auto-normalized to optional numeric input columns)
 *  - Dynamic Input columns (Number or Text, Required or Optional validation)
 *  - Dynamic Multi-Step Calculated columns (+, -, *, /) referencing built-in fields,
 *    other custom input/calculated columns, or numeric constants, with cycle detection
 *    and accurate totals-footer aggregation.
 */
import { formatPaiseINR, toPaise } from './money.ts';

export type ColumnFieldType = 'input' | 'calculated';
export type ColumnInputKind = 'number' | 'text';
export type CalcOperator = '+' | '-' | '*' | '/';
export type FormulaFormat = 'currency' | 'number' | 'percent';

export interface FormulaStep {
  id: string;
  op: CalcOperator; // Ignored on step[0]; applied sequentially for steps[1..n]
  operand: string; // Built-in field key, another column's dataKey/name, or '__const__'
  constantValue?: number;
}

export interface CustomColumnConfig {
  id: string;
  name: string;
  dataKey: string;
  fieldType: ColumnFieldType;
  inputKind?: ColumnInputKind;
  required: boolean;
  formulaSteps?: FormulaStep[];
  resultFormat?: FormulaFormat;
}

export type RawCustomColumn = string | Partial<CustomColumnConfig>;

export const BUILTIN_FORMULA_KEYS = [
  'revenue',
  'cost',
  'expenses',
  'production',
  'grossProfit',
  'profit',
  'profitPerProduction',
] as const;

export const RESERVED_COLUMN_KEYS = new Set([
  'voucher_no',
  'particulars',
  'payment_mode',
  'status',
  'production',
  'Production',
]);

export interface LedgerEvalContext {
  revenue: number;
  cost: number;
  expenses: number;
  production: number;
  custom_data?: Record<string, unknown>;
}

const qtyFormatter = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });

/** Normalize mixed legacy strings and structured CustomColumnConfig objects. */
export function normalizeCustomColumns(
  rawList: RawCustomColumn[] | null | undefined
): CustomColumnConfig[] {
  if (!Array.isArray(rawList)) return [];
  const result: CustomColumnConfig[] = [];
  const seenKeys = new Set<string>();

  rawList.forEach((item, idx) => {
    if (typeof item === 'string') {
      const clean = item.trim();
      if (!clean || RESERVED_COLUMN_KEYS.has(clean) || seenKeys.has(clean)) return;
      seenKeys.add(clean);
      result.push({
        id: `legacy_${idx}_${clean}`,
        name: clean,
        dataKey: clean,
        fieldType: 'input',
        inputKind: 'number',
        required: false,
      });
      return;
    }

    if (item && typeof item === 'object') {
      const name = String(item.name || '').trim();
      if (!name) return;
      const dataKey = String(item.dataKey || name).trim();
      if (!dataKey || RESERVED_COLUMN_KEYS.has(dataKey) || seenKeys.has(dataKey)) return;
      seenKeys.add(dataKey);

      const fieldType: ColumnFieldType = item.fieldType === 'calculated' ? 'calculated' : 'input';
      const inputKind: ColumnInputKind = item.inputKind === 'text' ? 'text' : 'number';
      const resultFormat: FormulaFormat =
        item.resultFormat === 'percent' || item.resultFormat === 'number'
          ? item.resultFormat
          : 'currency';

      const steps: FormulaStep[] = Array.isArray(item.formulaSteps)
        ? item.formulaSteps
            .filter((s) => s && typeof s === 'object' && typeof s.operand === 'string')
            .map((s, sIdx) => ({
              id: String(s.id || `s_${sIdx}`),
              op: s.op === '+' || s.op === '-' || s.op === '*' || s.op === '/' ? s.op : '+',
              operand: String(s.operand),
              constantValue:
                typeof s.constantValue === 'number' && Number.isFinite(s.constantValue)
                  ? s.constantValue
                  : parseFloat(String(s.constantValue ?? '0')) || 0,
            }))
        : [];

      result.push({
        id: String(item.id || `col_${idx}_${dataKey}`),
        name,
        dataKey,
        fieldType,
        inputKind: fieldType === 'input' ? inputKind : undefined,
        required: fieldType === 'input' ? Boolean(item.required) : false,
        formulaSteps: fieldType === 'calculated' ? steps : undefined,
        resultFormat: fieldType === 'calculated' ? resultFormat : undefined,
      });
    }
  });

  return result;
}

/** Generate a unique stable dataKey from a column display name. */
export function buildUniqueDataKey(name: string, existing: CustomColumnConfig[]): string {
  const used = new Set<string>([
    ...Array.from(RESERVED_COLUMN_KEYS),
    ...BUILTIN_FORMULA_KEYS,
    ...existing.map((c) => c.dataKey),
  ]);
  const base = name.trim() || 'custom_col';
  if (!used.has(base)) return base;
  let counter = 2;
  while (used.has(`${base}_${counter}`)) counter++;
  return `${base}_${counter}`;
}

function getBuiltinNumericValue(key: string, row: LedgerEvalContext): number | null {
  const rev = row.revenue || 0;
  const cost = row.cost || 0;
  const exp = row.expenses || 0;
  const prod = row.production || 0;
  const profit = rev - (cost + exp);

  switch (key) {
    case 'revenue':
      return rev;
    case 'cost':
      return cost;
    case 'expenses':
      return exp;
    case 'production':
      return prod;
    case 'grossProfit':
      return rev - cost;
    case 'profit':
      return profit;
    case 'profitPerProduction':
      return prod > 0 ? profit / prod : null;
    default:
      return null;
  }
}

function resolveOperandNumeric(
  step: FormulaStep,
  row: LedgerEvalContext,
  allCols: CustomColumnConfig[],
  visited: Set<string>
): number | null {
  if (step.operand === '__const__') {
    return typeof step.constantValue === 'number' && Number.isFinite(step.constantValue)
      ? step.constantValue
      : 0;
  }

  if ((BUILTIN_FORMULA_KEYS as readonly string[]).includes(step.operand)) {
    return getBuiltinNumericValue(step.operand, row);
  }

  const refCol = allCols.find((c) => c.dataKey === step.operand || c.name === step.operand);
  if (!refCol) {
    const raw = row.custom_data?.[step.operand];
    const parsed = typeof raw === 'number' ? raw : parseFloat(String(raw ?? ''));
    return Number.isFinite(parsed) ? parsed : 0;
  }

  if (visited.has(refCol.dataKey)) return null; // Cycle guard
  const val = evaluateCustomColumn(refCol, row, allCols, visited);
  if (val === null) return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  const parsed = parseFloat(String(val));
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Evaluate any custom column (input or calculated) for a ledger row.
 * Returns null if division by zero occurs or an input field is empty.
 */
export function evaluateCustomColumn(
  col: CustomColumnConfig,
  row: LedgerEvalContext,
  allCols: CustomColumnConfig[],
  visited: Set<string> = new Set()
): number | string | null {
  if (col.fieldType === 'input') {
    const raw = row.custom_data?.[col.dataKey] ?? row.custom_data?.[col.name];
    if (raw === undefined || raw === null || String(raw).trim() === '') return null;
    if (col.inputKind === 'text') return String(raw);
    const num = typeof raw === 'number' ? raw : parseFloat(String(raw).replace(/,/g, '').trim());
    return Number.isFinite(num) ? num : String(raw);
  }

  const steps = col.formulaSteps || [];
  if (steps.length === 0) return null;

  const nextVisited = new Set(visited);
  nextVisited.add(col.dataKey);

  let acc = resolveOperandNumeric(steps[0], row, allCols, nextVisited);
  if (acc === null) return null;

  for (let i = 1; i < steps.length; i++) {
    const step = steps[i];
    const rhs = resolveOperandNumeric(step, row, allCols, nextVisited);
    if (rhs === null) return null;

    switch (step.op) {
      case '+':
        acc += rhs;
        break;
      case '-':
        acc -= rhs;
        break;
      case '*':
        acc *= rhs;
        break;
      case '/':
        if (rhs === 0) return null;
        acc /= rhs;
        break;
    }
    if (!Number.isFinite(acc)) return null;
  }

  return acc;
}

/** Compute the Totals footer value for a custom column across rows. */
export function evaluateCustomColumnFooter(
  col: CustomColumnConfig,
  rows: LedgerEvalContext[],
  allCols: CustomColumnConfig[]
): number | null {
  if (rows.length === 0) return null;
  if (col.fieldType === 'input') {
    if (col.inputKind === 'text') return null;
    let sum = 0;
    let hasAny = false;
    for (const r of rows) {
      const val = evaluateCustomColumn(col, r, allCols);
      if (typeof val === 'number' && Number.isFinite(val)) {
        sum += val;
        hasAny = true;
      }
    }
    return hasAny ? sum : null;
  }

  const steps = col.formulaSteps || [];
  const hasDivision = steps.slice(1).some((s) => s.op === '/');

  if (hasDivision) {
    // Weighted ratio across totals (e.g. Total Gross Profit / Total Production)
    const totalsCustomData: Record<string, number> = {};
    allCols.forEach((other) => {
      if (other.fieldType === 'input' && other.inputKind !== 'text') {
        let s = 0;
        rows.forEach((r) => {
          const v = evaluateCustomColumn(other, r, allCols);
          if (typeof v === 'number' && Number.isFinite(v)) s += v;
        });
        totalsCustomData[other.dataKey] = s;
      }
    });

    const totalsCtx: LedgerEvalContext = {
      revenue: rows.reduce((s, r) => s + (r.revenue || 0), 0),
      cost: rows.reduce((s, r) => s + (r.cost || 0), 0),
      expenses: rows.reduce((s, r) => s + (r.expenses || 0), 0),
      production: rows.reduce((s, r) => s + (r.production || 0), 0),
      custom_data: totalsCustomData,
    };

    const res = evaluateCustomColumn(col, totalsCtx, allCols);
    return typeof res === 'number' && Number.isFinite(res) ? res : null;
  }

  let sum = 0;
  let hasAny = false;
  for (const r of rows) {
    const val = evaluateCustomColumn(col, r, allCols);
    if (typeof val === 'number' && Number.isFinite(val)) {
      sum += val;
      hasAny = true;
    }
  }
  return hasAny ? sum : null;
}

/** Format a formula expression clearly with sequential parentheses when chained. */
export function formatFormulaExpression(
  steps: FormulaStep[] | undefined,
  getLabel: (operand: string) => string
): string {
  if (!steps || steps.length === 0) return '';
  const termText = (s: FormulaStep) =>
    s.operand === '__const__' ? String(s.constantValue ?? 0) : getLabel(s.operand);

  const opGlyph = (op: CalcOperator) => {
    if (op === '*') return '×';
    if (op === '/') return '÷';
    if (op === '-') return '−';
    return '+';
  };

  let expr = termText(steps[0]);
  for (let i = 1; i < steps.length; i++) {
    const right = termText(steps[i]);
    if (i > 1 && steps.length > 2) {
      expr = `(${expr}) ${opGlyph(steps[i].op)} ${right}`;
    } else {
      expr = `${expr} ${opGlyph(steps[i].op)} ${right}`;
    }
  }
  return expr;
}

/** Format an evaluated custom column value for display. */
export function formatCustomColumnValue(
  val: number | string | null,
  col: CustomColumnConfig
): string {
  if (val === null || val === undefined || String(val).trim() === '') return '–';
  if (typeof val === 'string') return val;

  if (col.fieldType === 'calculated') {
    if (col.resultFormat === 'percent') {
      return `${val.toFixed(1)}%`;
    }
    if (col.resultFormat === 'number') {
      return qtyFormatter.format(val);
    }
    // currency
    return formatPaiseINR(toPaise(val), { showSign: val < 0 });
  }

  // Numeric input column
  return qtyFormatter.format(val);
}

/** Prevent circular references when selecting an operand for targetDataKey. */
export function wouldCreateCycle(
  targetDataKey: string | null,
  candidateOperand: string,
  allCols: CustomColumnConfig[]
): boolean {
  if (!targetDataKey) return false;
  if (candidateOperand === targetDataKey) return true;

  const visit = new Set<string>();
  const stack = [candidateOperand];
  while (stack.length > 0) {
    const curr = stack.pop()!;
    if (curr === targetDataKey) return true;
    if (visit.has(curr)) continue;
    visit.add(curr);
    const col = allCols.find((c) => c.dataKey === curr || c.name === curr);
    if (col?.fieldType === 'calculated' && col.formulaSteps) {
      for (const s of col.formulaSteps) {
        if (s.operand !== '__const__') stack.push(s.operand);
      }
    }
  }
  return false;
}
