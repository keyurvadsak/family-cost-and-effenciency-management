import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FinancialYear } from '../../api';
import { getIstTodayIso } from '../../lib/dateInput';
import {
  getDefaultCurrentFinancialYear,
  getLatestFourFinancialYears,
  resolvePeriodDateBounds,
  type PeriodSelection,
} from '../../lib/dateFilters';
import { DateRange, Select } from './FormControls';

export function usePeriodFilterState(financialYears?: FinancialYear[]) {
  const latestFourFys = useMemo(
    () => getLatestFourFinancialYears(financialYears),
    [financialYears]
  );
  const currentFy = useMemo(
    () => getDefaultCurrentFinancialYear(financialYears),
    [financialYears]
  );

  const [selection, setSelectionState] = useState<PeriodSelection>(() =>
    currentFy ? (`fy:${currentFy.id}` as PeriodSelection) : 'all'
  );
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const userChangedRef = useRef(false);

  useEffect(() => {
    if (!userChangedRef.current && currentFy) {
      setSelectionState(`fy:${currentFy.id}` as PeriodSelection);
    }
  }, [currentFy?.id]);

  const setSelection = useCallback((next: PeriodSelection) => {
    userChangedRef.current = true;
    setSelectionState(next);
  }, []);

  const bounds = useMemo(
    () => resolvePeriodDateBounds(selection, customStart, customEnd, latestFourFys),
    [selection, customStart, customEnd, latestFourFys]
  );

  return {
    selection,
    setSelection,
    customStart,
    setCustomStart,
    customEnd,
    setCustomEnd,
    latestFourFys,
    currentFy,
    bounds,
  };
}

export interface PeriodFilterControlProps {
  selection: PeriodSelection;
  customStart: string;
  customEnd: string;
  onSelectionChange: (sel: PeriodSelection) => void;
  onCustomStartChange: (iso: string) => void;
  onCustomEndChange: (iso: string) => void;
  financialYears?: FinancialYear[];
  label?: string;
  allLabel: string;
  byDateLabel: string;
  fromLabel?: string;
  toLabel?: string;
}

/**
 * Shared dynamic period filter:
 *  - Latest 4 Admin-configured Financial Years (Current FY selected by default)
 *  - All Time
 *  - By Date (reveals Start / End DatePicker range when selected)
 */
export function PeriodFilterControl({
  selection,
  customStart,
  customEnd,
  onSelectionChange,
  onCustomStartChange,
  onCustomEndChange,
  financialYears,
  label,
  allLabel,
  byDateLabel,
  fromLabel,
  toLabel,
}: PeriodFilterControlProps) {
  const latestFour = useMemo(
    () => getLatestFourFinancialYears(financialYears),
    [financialYears]
  );

  const handleSelectChange = (next: string) => {
    const typed = next as PeriodSelection;
    if (typed === 'by_date' && !customStart && !customEnd) {
      const today = getIstTodayIso();
      const firstOfMonth = `${today.slice(0, 8)}01`;
      onCustomStartChange(firstOfMonth);
      onCustomEndChange(today);
    }
    onSelectionChange(typed);
  };

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
      {label && (
        <span className="type-overline" style={{ color: 'var(--text-secondary)' }}>
          {label}:
        </span>
      )}
      <div style={{ minWidth: 190 }}>
        <Select value={selection} onChange={(e) => handleSelectChange(e.target.value)}>
          {latestFour.map((fy) => (
            <option key={fy.id} value={`fy:${fy.id}`}>
              {fy.label}
            </option>
          ))}
          <option value="all">{allLabel}</option>
          <option value="by_date">{byDateLabel}</option>
        </Select>
      </div>

      {selection === 'by_date' && (
        <DateRange
          startDate={customStart}
          endDate={customEnd}
          onStartChange={onCustomStartChange}
          onEndChange={onCustomEndChange}
          fromLabel={fromLabel}
          toLabel={toLabel}
        />
      )}
    </div>
  );
}
