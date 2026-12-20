import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useIsMobile } from '../../hooks/useMediaQuery';
import {
  applyDateMask,
  formatDigitsLocale,
  getIstTodayIso,
  getIstYesterdayIso,
  isoToDisplayDDMMYYYY,
  parseDDMMYYYYToIso,
  toAsciiDigits,
} from '../../lib/dateInput';
import { Popover } from './Popover';
import { IconButton } from './Button';

const EN_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const GU_MONTHS = [
  'જાન્યુઆરી', 'ફેબ્રુઆરી', 'માર્ચ', 'એપ્રિલ', 'મે', 'જૂન',
  'જુલાઈ', 'ઓગસ્ટ', 'સપ્ટેમ્બર', 'ઓક્ટોબર', 'નવેમ્બર', 'ડિસેમ્બર',
];

const EN_DAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const GU_DAYS = ['ર', 'સો', 'મં', 'બુ', 'ગુ', 'શુ', 'શ'];

export interface DatePickerProps {
  label?: string;
  value: string; // ISO YYYY-MM-DD
  onChange: (isoDate: string) => void;
  minDate?: string;
  maxDate?: string;
  showPresets?: boolean;
  todayLabel?: string;
  yesterdayLabel?: string;
  required?: boolean;
  compact?: boolean;
}

export function DatePicker({
  label,
  value,
  onChange,
  minDate,
  maxDate,
  showPresets = false,
  todayLabel,
  yesterdayLabel,
  required,
  compact = false,
}: DatePickerProps) {
  const { language, t } = useLanguage();
  const isMobile = useIsMobile();
  const inputId = useId();
  const anchorRef = useRef<HTMLDivElement>(null);

  const [open, setOpen] = useState(false);
  const [text, setText] = useState(() => isoToDisplayDDMMYYYY(value, language));
  const [textError, setTextError] = useState<string | null>(null);

  // Keep synced when external value or language changes
  useEffect(() => {
    setText(isoToDisplayDDMMYYYY(value, language));
    setTextError(null);
  }, [value, language]);

  const initialParts = useMemo(() => {
    const clean = (value || '').split('T')[0];
    const m = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) return { year: Number(m[1]), month: Number(m[2]) - 1 };
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  }, [value]);

  const [viewYear, setViewYear] = useState(initialParts.year);
  const [viewMonth, setViewMonth] = useState(initialParts.month);

  useEffect(() => {
    if (open) {
      setViewYear(initialParts.year);
      setViewMonth(initialParts.month);
    }
  }, [open, initialParts.year, initialParts.month]);

  const todayIso = getIstTodayIso();
  const yestIso = getIstYesterdayIso();
  const resolvedToday = todayLabel || t('today');
  const resolvedYesterday = yesterdayLabel || t('yesterday');

  const monthNames = language === 'gu' ? GU_MONTHS : EN_MONTHS;
  const dayNames = language === 'gu' ? GU_DAYS : EN_DAYS;

  const calendarCells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1).getDay();
    const totalDays = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<{ day: number; iso: string } | null> = [];
    for (let i = 0; i < firstDay; i++) cells.push(null);
    for (let d = 1; d <= totalDays; d++) {
      const iso = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ day: d, iso });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const handleInputChange = (raw: string) => {
    const maskedAscii = applyDateMask(raw);
    const localized = formatDigitsLocale(maskedAscii, language);
    setText(localized);

    if (maskedAscii.length === 10) {
      const res = parseDDMMYYYYToIso(maskedAscii, minDate, maxDate);
      if (res.iso) {
        setTextError(null);
        if (res.iso !== value) onChange(res.iso);
      } else {
        setTextError(
          res.error === 'range'
            ? language === 'gu'
              ? 'તારીખ માન્ય મર્યાદાની બહાર છે.'
              : 'Date is outside allowed range.'
            : language === 'gu'
            ? 'માન્ય તારીખ લખો (dd/mm/yyyy).'
            : 'Enter a valid date (dd/mm/yyyy).'
        );
      }
    } else {
      setTextError(null);
    }
  };

  const handleInputBlur = () => {
    const ascii = toAsciiDigits(text).trim();
    if (!ascii) {
      if (required && value) {
        setText(isoToDisplayDDMMYYYY(value, language));
      }
      setTextError(null);
      return;
    }
    const res = parseDDMMYYYYToIso(ascii, minDate, maxDate);
    if (!res.iso) {
      setTextError(
        language === 'gu'
          ? 'માન્ય તારીખ લખો (dd/mm/yyyy).'
          : 'Enter a valid date (dd/mm/yyyy).'
      );
    }
  };

  const pickDate = (iso: string) => {
    if (minDate && iso < minDate) return;
    if (maxDate && iso > maxDate) return;
    if (iso !== value) onChange(iso);
    setTextError(null);
    setOpen(false);
  };

  const shiftMonth = (delta: number) => {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  };

  const yearOptions = useMemo(() => {
    const minY = minDate ? Number(minDate.slice(0, 4)) : 2020;
    const maxY = maxDate ? Number(maxDate.slice(0, 4)) : 2032;
    const arr: number[] = [];
    for (let y = minY; y <= maxY; y++) arr.push(y);
    return arr;
  }, [minDate, maxDate]);

  return (
    <div className="mh-field">
      {(label || showPresets) && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {label && (
            <label htmlFor={inputId} className="mh-label">
              {label}
            </label>
          )}
          {showPresets && (
            <div style={{ display: 'inline-flex', gap: 6 }}>
              <button
                type="button"
                className={`mh-preset-chip ${value === todayIso ? 'active' : ''}`}
                onClick={() => pickDate(todayIso)}
              >
                {resolvedToday}
              </button>
              <button
                type="button"
                className={`mh-preset-chip ${value === yestIso ? 'active' : ''}`}
                onClick={() => pickDate(yestIso)}
              >
                {resolvedYesterday}
              </button>
            </div>
          )}
        </div>
      )}

      <div ref={anchorRef} className="mh-input-wrap">
        <input
          id={inputId}
          type="text"
          inputMode="numeric"
          required={required}
          value={text}
          placeholder={language === 'gu' ? 'દિ/મા/વર્ષ' : 'dd/mm/yyyy'}
          onChange={(e) => handleInputChange(e.target.value)}
          onBlur={handleInputBlur}
          className={`mh-input ${compact ? '' : 'mh-input-lg'} tabular-nums ${textError ? 'mh-input-error' : ''}`}
          style={{ paddingRight: 46 }}
          aria-invalid={Boolean(textError)}
        />
        <IconButton
          variant="ghost"
          label={language === 'gu' ? 'કેલેન્ડર ખોલો' : 'Open calendar'}
          onClick={() => setOpen((o) => !o)}
          style={{
            position: 'absolute',
            right: 2,
            top: '50%',
            transform: 'translateY(-50%)',
            minWidth: 44,
            minHeight: 44,
          }}
        >
          <CalendarIcon size={17} strokeWidth={1.75} color="var(--primary)" />
        </IconButton>
      </div>

      {textError && <span className="mh-field-error">{textError}</span>}

      <Popover
        open={open}
        onClose={() => setOpen(false)}
        anchorRef={anchorRef}
        mobileTitle={label || (language === 'gu' ? 'તારીખ પસંદ કરો' : 'Select Date')}
        minWidth={304}
        maxWidth={340}
        maxHeight={420}
      >
        <div className="mh-calendar-root" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {/* Quick Presets inside picker */}
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className={`mh-preset-chip ${value === todayIso ? 'active' : ''}`}
              style={{ flex: 1, minHeight: 36, fontSize: '0.8rem' }}
              onClick={() => pickDate(todayIso)}
            >
              {resolvedToday}
            </button>
            <button
              type="button"
              className={`mh-preset-chip ${value === yestIso ? 'active' : ''}`}
              style={{ flex: 1, minHeight: 36, fontSize: '0.8rem' }}
              onClick={() => pickDate(yestIso)}
            >
              {resolvedYesterday}
            </button>
          </div>

          {/* Month & Year Navigation */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
            <IconButton
              label="Previous month"
              onClick={() => shiftMonth(-1)}
              style={{ minWidth: 44, minHeight: 44 }}
            >
              <ChevronLeft size={18} />
            </IconButton>

            <div style={{ display: 'flex', gap: 6, flex: 1, justifyContent: 'center' }}>
              <select
                aria-label="Month"
                value={viewMonth}
                onChange={(e) => setViewMonth(Number(e.target.value))}
                className="mh-calendar-jump"
              >
                {monthNames.map((m, idx) => (
                  <option key={m} value={idx}>
                    {m}
                  </option>
                ))}
              </select>
              <select
                aria-label="Year"
                value={viewYear}
                onChange={(e) => setViewYear(Number(e.target.value))}
                className="mh-calendar-jump"
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y}>
                    {formatDigitsLocale(String(y), language)}
                  </option>
                ))}
              </select>
            </div>

            <IconButton
              label="Next month"
              onClick={() => shiftMonth(1)}
              style={{ minWidth: 44, minHeight: 44 }}
            >
              <ChevronRight size={18} />
            </IconButton>
          </div>

          {/* Weekday Headings */}
          <div className="mh-calendar-grid">
            {dayNames.map((d) => (
              <div key={d} className="mh-calendar-weekday">
                {d}
              </div>
            ))}
          </div>

          {/* Days Grid */}
          <div className="mh-calendar-grid">
            {calendarCells.map((cell, idx) => {
              if (!cell) return <div key={`empty-${idx}`} />;
              const isSelected = cell.iso === value;
              const isToday = cell.iso === todayIso;
              const disabled =
                Boolean(minDate && cell.iso < minDate) || Boolean(maxDate && cell.iso > maxDate);

              return (
                <button
                  key={cell.iso}
                  type="button"
                  disabled={disabled}
                  onClick={() => pickDate(cell.iso)}
                  className={`mh-calendar-day ${isSelected ? 'selected' : ''} ${isToday ? 'today' : ''}`}
                  style={{ minHeight: isMobile ? 44 : 36 }}
                >
                  {formatDigitsLocale(String(cell.day), language)}
                </button>
              );
            })}
          </div>
        </div>
      </Popover>
    </div>
  );
}
