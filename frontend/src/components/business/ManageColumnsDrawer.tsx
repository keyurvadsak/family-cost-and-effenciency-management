import React, { useMemo, useState } from 'react';
import { Calculator, Edit3, Plus, Trash2, Check, X } from 'lucide-react';
import type { Business } from '../../api';
import { businessApi, formatApiError } from '../../api';
import { queryClient, queryKeys } from '../../lib/queryClient';
import { useLanguage } from '../../context/LanguageContext';
import { useToast } from '../../context/ToastContext';
import {
  buildUniqueDataKey,
  evaluateCustomColumn,
  formatCustomColumnValue,
  formatFormulaExpression,
  wouldCreateCycle,
  type CalcOperator,
  type ColumnFieldType,
  type ColumnInputKind,
  type CustomColumnConfig,
  type FormulaFormat,
  type FormulaStep,
  type LedgerEvalContext,
} from '../../lib/customColumns';
import { Drawer } from '../ui/Drawer';
import { Button, IconButton } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { Input, Select } from '../ui/FormControls';
import { SegmentedTabs } from '../ui/SegmentedTabs';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { InlineBanner } from '../ui/Banner';

interface ManageColumnsDrawerProps {
  open: boolean;
  onClose: () => void;
  business: Business;
  columns: CustomColumnConfig[];
  sampleRow?: LedgerEvalContext | null;
}

const makeStepId = () => `st_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

const defaultSteps = (): FormulaStep[] => [
  { id: makeStepId(), op: '+', operand: 'revenue' },
  { id: makeStepId(), op: '-', operand: 'cost' },
];

export function ManageColumnsDrawer({
  open,
  onClose,
  business,
  columns,
  sampleRow,
}: ManageColumnsDrawerProps) {
  const { t } = useLanguage();
  const { showToast } = useToast();

  // Form state
  const [editingColId, setEditingColId] = useState<string | null>(null);
  const [colName, setColName] = useState('');
  const [fieldType, setFieldType] = useState<ColumnFieldType>('input');
  const [inputKind, setInputKind] = useState<ColumnInputKind>('number');
  const [isRequired, setIsRequired] = useState<boolean>(false);
  const [formulaSteps, setFormulaSteps] = useState<FormulaStep[]>(defaultSteps);
  const [resultFormat, setResultFormat] = useState<FormulaFormat>('currency');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Confirm deletion
  const [confirmDeleteCol, setConfirmDeleteCol] = useState<CustomColumnConfig | null>(null);
  const [deleting, setDeleting] = useState(false);

  const editingCol = useMemo(
    () => (editingColId ? columns.find((c) => c.id === editingColId) || null : null),
    [columns, editingColId]
  );

  const resetBuilder = () => {
    setEditingColId(null);
    setColName('');
    setFieldType('input');
    setInputKind('number');
    setIsRequired(false);
    setFormulaSteps(defaultSteps());
    setResultFormat('currency');
    setFormError(null);
  };

  const handleClose = () => {
    resetBuilder();
    onClose();
  };

  const loadForEdit = (col: CustomColumnConfig) => {
    setEditingColId(col.id);
    setColName(col.name);
    setFieldType(col.fieldType);
    setInputKind(col.inputKind || 'number');
    setIsRequired(col.required);
    setFormulaSteps(
      col.formulaSteps && col.formulaSteps.length > 0
        ? col.formulaSteps.map((s) => ({ ...s }))
        : defaultSteps()
    );
    setResultFormat(col.resultFormat || 'currency');
    setFormError(null);
  };

  // Label resolver for built-in metrics & custom columns
  const builtinOptions = useMemo(
    () => [
      { key: 'revenue', label: t('colSales') },
      { key: 'cost', label: t('colPurchase') },
      { key: 'expenses', label: t('colExpense') },
      { key: 'production', label: t('colProduction') },
      { key: 'grossProfit', label: t('grossProfit') },
      { key: 'profit', label: t('colNetProfit') },
      { key: 'profitPerProduction', label: t('colProfitPerProduction') },
    ],
    [t]
  );

  const numericCustomOptions = useMemo(
    () =>
      columns.filter((c) => {
        if (c.fieldType === 'input' && c.inputKind === 'text') return false;
        if (editingCol && wouldCreateCycle(editingCol.dataKey, c.dataKey, columns)) return false;
        return true;
      }),
    [columns, editingCol]
  );

  const resolveOperandLabel = (operand: string): string => {
    const b = builtinOptions.find((x) => x.key === operand);
    if (b) return b.label;
    const c = columns.find((x) => x.dataKey === operand || x.name === operand);
    if (c) return c.name;
    return operand;
  };

  // Live preview of formula
  const previewResult = useMemo(() => {
    if (fieldType !== 'calculated' || !sampleRow) return null;
    const tempCol: CustomColumnConfig = {
      id: editingCol?.id || '__preview__',
      name: colName.trim() || 'Preview',
      dataKey: editingCol?.dataKey || '__preview__',
      fieldType: 'calculated',
      required: false,
      formulaSteps,
      resultFormat,
    };
    const val = evaluateCustomColumn(tempCol, sampleRow, columns);
    return formatCustomColumnValue(val, tempCol);
  }, [fieldType, sampleRow, editingCol, colName, formulaSteps, resultFormat, columns]);

  const updateStep = (idx: number, patch: Partial<FormulaStep>) => {
    setFormulaSteps((prev) => prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  };

  const addStep = () => {
    setFormulaSteps((prev) => [...prev, { id: makeStepId(), op: '+', operand: 'revenue' }]);
  };

  const removeStep = (idx: number) => {
    if (formulaSteps.length <= 2) return;
    setFormulaSteps((prev) => prev.filter((_, i) => i !== idx));
  };

  const persistColumns = async (nextCols: CustomColumnConfig[]) => {
    const updatedBiz = await businessApi.updateColumns(business.id, nextCols);
    queryClient.setQueryData<Business[]>(queryKeys.businesses, (old) =>
      (old || []).map((b) => (b.id === updatedBiz.id ? updatedBiz : b))
    );
    return updatedBiz;
  };

  const handleSaveColumn = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = colName.trim();
    if (!trimmed) {
      setFormError(t('requiredField'));
      return;
    }

    const duplicateName = columns.some(
      (c) => c.id !== editingColId && c.name.toLowerCase() === trimmed.toLowerCase()
    );
    if (duplicateName) {
      setFormError(`${trimmed} already exists.`);
      return;
    }

    if (fieldType === 'calculated' && formulaSteps.length < 2) {
      setFormError(t('requiredField'));
      return;
    }

    setFormError(null);
    setSaving(true);
    try {
      const nextCol: CustomColumnConfig = {
        id: editingCol?.id || `col_${Date.now()}`,
        name: trimmed,
        dataKey: editingCol?.dataKey || buildUniqueDataKey(trimmed, columns),
        fieldType,
        inputKind: fieldType === 'input' ? inputKind : undefined,
        required: fieldType === 'input' ? isRequired : false,
        formulaSteps: fieldType === 'calculated' ? formulaSteps : undefined,
        resultFormat: fieldType === 'calculated' ? resultFormat : undefined,
      };

      const nextList = editingCol
        ? columns.map((c) => (c.id === editingCol.id ? nextCol : c))
        : [...columns, nextCol];

      await persistColumns(nextList);
      showToast(`${trimmed} ✓`);
      resetBuilder();
    } catch (err: any) {
      setFormError(formatApiError(err, t));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteColumn = async () => {
    if (!confirmDeleteCol) return;
    setDeleting(true);
    try {
      const nextList = columns.filter((c) => c.id !== confirmDeleteCol.id);
      await persistColumns(nextList);
      if (editingColId === confirmDeleteCol.id) resetBuilder();
      showToast(`${confirmDeleteCol.name} — ${t('delete')}`);
      setConfirmDeleteCol(null);
    } catch (err: any) {
      showToast(formatApiError(err, t), 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <Drawer
        open={open}
        onClose={handleClose}
        title={t('manageColumnsTitle')}
        subtitle={business.name}
        maxWidth={680}
        footer={
          <Button variant="secondary" onClick={handleClose}>
            {t('close')}
          </Button>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {/* Add / Edit Column Builder Form */}
          <form
            onSubmit={handleSaveColumn}
            className="mh-card"
            style={{
              padding: 16,
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
              background: 'var(--bg-subtle)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <span className="type-overline">
                {editingCol ? `${t('edit')} · ${editingCol.name}` : t('newColumn')}
              </span>
              {editingCol && (
                <Button size="sm" variant="ghost" leftIcon={<X size={13} />} onClick={resetBuilder}>
                  {t('cancel')}
                </Button>
              )}
            </div>

            {formError && <InlineBanner tone="error" message={formError} />}

            <Input
              large
              label={t('columnNameLabel')}
              value={colName}
              onChange={(e) => setColName(e.target.value)}
              placeholder="e.g. Gross Profit / Meter, Commission..."
              required
            />

            {/* Field Type Selector: Input vs Dynamic Calculation */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <label className="mh-label">{t('columnTypeLabel')}</label>
              <SegmentedTabs
                value={fieldType}
                onChange={(v) => setFieldType(v)}
                options={[
                  { value: 'input', label: t('typeInputField') },
                  { value: 'calculated', label: t('typeCalculatedField'), icon: <Calculator size={14} /> },
                ]}
              />
            </div>

            {fieldType === 'input' ? (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                  gap: 12,
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <label className="mh-label">{t('inputKindLabel')}</label>
                  <SegmentedTabs
                    value={inputKind}
                    onChange={(v) => setInputKind(v)}
                    options={[
                      { value: 'number', label: t('inputKindNumber') },
                      { value: 'text', label: t('inputKindText') },
                    ]}
                  />
                </div>

                {/* Ask explicitly: Is this field required? */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <label className="mh-label">{t('requiredQuestionLabel')}</label>
                  <SegmentedTabs
                    value={isRequired ? 'yes' : 'no'}
                    onChange={(v) => setIsRequired(v === 'yes')}
                    options={[
                      { value: 'no', label: t('requiredNo') },
                      { value: 'yes', label: t('requiredYes') },
                    ]}
                  />
                </div>
              </div>
            ) : (
              /* Multi-Step Dynamic Formula Builder */
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <label className="mh-label" style={{ margin: 0 }}>{t('formulaStepsLabel')}</label>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    leftIcon={<Plus size={14} />}
                    onClick={addStep}
                  >
                    {t('addCalcStep')}
                  </Button>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {formulaSteps.map((step, idx) => {
                    const isBase = idx === 0;
                    return (
                      <div
                        key={step.id}
                        className="mh-card"
                        style={{
                          padding: '10px 12px',
                          background: 'var(--bg-surface)',
                          display: 'flex',
                          flexWrap: 'wrap',
                          alignItems: 'center',
                          gap: 8,
                        }}
                      >
                        <Badge tone="neutral">{idx + 1}</Badge>

                        {!isBase ? (
                          <div style={{ width: 92 }}>
                            <Select
                              value={step.op}
                              onChange={(e) => updateStep(idx, { op: e.target.value as CalcOperator })}
                            >
                              <option value="+">+ (Add)</option>
                              <option value="-">− (Sub)</option>
                              <option value="*">× (Mul)</option>
                              <option value="/">÷ (Div)</option>
                            </Select>
                          </div>
                        ) : (
                          <span className="type-caption" style={{ minWidth: 92, fontWeight: 600 }}>
                            {t('baseValueLabel')}
                          </span>
                        )}

                        <div style={{ flex: '1 1 180px', minWidth: 160 }}>
                          <Select
                            value={step.operand}
                            onChange={(e) => updateStep(idx, { operand: e.target.value })}
                          >
                            {builtinOptions.map((opt) => (
                              <option key={opt.key} value={opt.key}>
                                {opt.label}
                              </option>
                            ))}
                            {numericCustomOptions.map((c) => (
                              <option key={c.dataKey} value={c.dataKey}>
                                {c.name}
                              </option>
                            ))}
                            <option value="__const__">{t('fixedNumberOption')}</option>
                          </Select>
                        </div>

                        {step.operand === '__const__' && (
                          <div style={{ width: 110 }}>
                            <Input
                              type="number"
                              step="any"
                              value={step.constantValue ?? ''}
                              onChange={(e) =>
                                updateStep(idx, { constantValue: parseFloat(e.target.value) || 0 })
                              }
                              placeholder="0"
                            />
                          </div>
                        )}

                        {formulaSteps.length > 2 && !isBase && (
                          <IconButton
                            variant="ghost"
                            label={t('delete')}
                            onClick={() => removeStep(idx)}
                          >
                            <Trash2 size={14} />
                          </IconButton>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Output Format */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <label className="mh-label">{t('resultFormatLabel')}</label>
                  <SegmentedTabs
                    value={resultFormat}
                    onChange={(v) => setResultFormat(v)}
                    options={[
                      { value: 'currency', label: t('formatCurrency') },
                      { value: 'number', label: t('formatNumber') },
                      { value: 'percent', label: t('formatPercent') },
                    ]}
                  />
                </div>

                {/* Live Formula & Sample Preview */}
                <div
                  className="mh-card"
                  style={{
                    padding: '10px 14px',
                    background: 'var(--gold-tint)',
                    borderColor: 'var(--gold-border)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                  }}
                >
                  <span className="type-caption" style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
                    {t('formulaPreviewLabel')}
                  </span>
                  <div style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                    {formatFormulaExpression(formulaSteps, resolveOperandLabel)}
                  </div>
                  {sampleRow && (
                    <div className="type-caption tabular-nums" style={{ fontSize: '0.78rem' }}>
                      Sample ({sampleRow.revenue.toLocaleString('en-IN')} / {sampleRow.production || 0}):{' '}
                      <strong style={{ color: 'var(--income)' }}>{previewResult}</strong>
                    </div>
                  )}
                </div>
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <Button
                type="submit"
                variant="primary"
                loading={saving}
                leftIcon={editingCol ? <Check size={15} /> : <Plus size={15} />}
              >
                {editingCol ? t('updateColumnBtn') : t('addColumnBtn')}
              </Button>
            </div>
          </form>

          {/* Existing Added Columns List with Edit & Delete for EVERY Column */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <span className="type-overline">
              {t('addedColumnsTitle')} ({columns.length})
            </span>

            {columns.length === 0 ? (
              <div className="mh-card" style={{ padding: 16 }}>
                <span className="type-caption">{t('noCustomColumnsYet')}</span>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {columns.map((col) => {
                  const isEditing = editingColId === col.id;
                  const formulaStr =
                    col.fieldType === 'calculated'
                      ? formatFormulaExpression(col.formulaSteps, resolveOperandLabel)
                      : null;

                  return (
                    <div
                      key={col.id}
                      className="mh-card"
                      style={{
                        padding: '12px 14px',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 12,
                        borderColor: isEditing ? 'var(--gold-border)' : 'var(--border)',
                        background: isEditing ? 'var(--gold-tint)' : 'var(--bg-surface)',
                      }}
                    >
                      <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <span style={{ fontWeight: 700, fontSize: '0.92rem' }}>{col.name}</span>
                          {col.fieldType === 'calculated' ? (
                            <Badge tone="asset">
                              <Calculator size={11} /> {t('typeCalculatedField')}
                            </Badge>
                          ) : (
                            <Badge tone="neutral">
                              {col.inputKind === 'text' ? t('inputKindText') : t('inputKindNumber')}
                            </Badge>
                          )}
                          {col.fieldType === 'input' && (
                            <Badge tone={col.required ? 'gold' : 'neutral'}>
                              {col.required ? t('requiredYes') : t('requiredNo')}
                            </Badge>
                          )}
                        </div>
                        {formulaStr && (
                          <span className="type-caption" style={{ fontSize: '0.78rem' }}>
                            {formulaStr}
                          </span>
                        )}
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                        <IconButton
                          label={`${t('edit')} ${col.name}`}
                          onClick={() => loadForEdit(col)}
                        >
                          <Edit3 size={15} />
                        </IconButton>
                        <IconButton
                          label={`${t('delete')} ${col.name}`}
                          onClick={() => setConfirmDeleteCol(col)}
                        >
                          <Trash2 size={15} color="var(--expense)" />
                        </IconButton>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </Drawer>

      <ConfirmDialog
        open={Boolean(confirmDeleteCol)}
        onClose={() => setConfirmDeleteCol(null)}
        onConfirm={handleDeleteColumn}
        title={t('deleteColumnTitle')}
        description={
          confirmDeleteCol
            ? `${t('deleteEntryDescPrefix')} "${confirmDeleteCol.name}"? ${t('deleteIrreversibleNote')}`
            : t('deleteIrreversibleNote')
        }
        confirmLabel={t('delete')}
        cancelLabel={t('cancel')}
        loading={deleting}
      />
    </>
  );
}
