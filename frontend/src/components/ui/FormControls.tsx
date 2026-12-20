import React, { useId, useMemo, useRef, useState } from 'react';
import { ChevronDown, Check, Search } from 'lucide-react';
import { sanitizeDecimalInput, toPaise } from '../../lib/money';
import { DatePicker } from './DatePicker';
import { Popover } from './Popover';
import { useIsMobile } from '../../hooks/useMediaQuery';

export { DatePicker };

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  leftIcon?: React.ReactNode;
  rightSlot?: React.ReactNode;
  large?: boolean;
}

export function Input({
  label,
  error,
  leftIcon,
  rightSlot,
  large = false,
  id,
  className = '',
  ...rest
}: InputProps) {
  const genId = useId();
  const inputId = id || (label ? `inp-${genId}` : undefined);
  return (
    <div className="mh-field">
      {label && (
        <label className="mh-label" htmlFor={inputId}>
          {label}
        </label>
      )}
      <div className="mh-input-wrap">
        {leftIcon && <span className="mh-input-icon">{leftIcon}</span>}
        <input
          id={inputId}
          className={`mh-input ${large ? 'mh-input-lg' : ''} ${leftIcon ? 'mh-input-with-icon' : ''} ${error ? 'mh-input-error' : ''} ${className}`}
          style={rightSlot ? { paddingRight: 40 } : undefined}
          {...rest}
        />
        {rightSlot && (
          <div style={{ position: 'absolute', right: 8, display: 'flex', alignItems: 'center' }}>
            {rightSlot}
          </div>
        )}
      </div>
      {error && <span className="mh-field-error">{error}</span>}
    </div>
  );
}

/**
 * Large 48px Rupee Amount Field:
 * - Strictly rejects non-numeric characters
 * - Mobile numeric decimal keypad (`inputMode="decimal"`)
 * - Shows live Indian-grouped formatting (`₹1,25,000`) when blurred
 */
export function AmountInput({
  label,
  value,
  onChangeValue,
  error,
  placeholder = '0',
  required,
}: {
  label: string;
  value: string;
  onChangeValue: (val: string) => void;
  error?: string;
  placeholder?: string;
  required?: boolean;
}) {
  const [focused, setFocused] = useState(false);

  const formattedDisplay = useMemo(() => {
    if (!value) return '';
    if (focused) return value;
    const p = toPaise(value);
    if (p === 0 && !value.includes('0')) return value;
    const inr = p / 100;
    return new Intl.NumberFormat('en-IN', {
      minimumFractionDigits: p % 100 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(inr);
  }, [value, focused]);

  return (
    <div className="mh-field">
      <label className="mh-label">{label}</label>
      <div className="mh-input-wrap">
        <span
          className="mh-input-icon tabular-nums"
          style={{ fontWeight: 700, fontSize: '1.05rem', color: 'var(--text-primary)' }}
        >
          ₹
        </span>
        <input
          type="text"
          inputMode="decimal"
          autoComplete="off"
          required={required}
          placeholder={placeholder}
          value={formattedDisplay}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onChange={(e) => onChangeValue(sanitizeDecimalInput(e.target.value))}
          className={`mh-input mh-input-lg mh-input-with-icon tabular-nums ${error ? 'mh-input-error' : ''}`}
          style={{ fontWeight: 700, fontSize: '1.1rem' }}
        />
      </div>
      {error && <span className="mh-field-error">{error}</span>}
    </div>
  );
}

/**
 * Custom Date Picker with dd/mm/yyyy mask, Gujarati numerals,
 * Today / Yesterday quick chips, desktop Popover & mobile BottomSheet.
 */
export function DatePickerWithPresets({
  label,
  value,
  onChange,
  todayLabel,
  yesterdayLabel,
  minDate,
  maxDate,
  required,
}: {
  label: string;
  value: string;
  onChange: (val: string) => void;
  todayLabel?: string;
  yesterdayLabel?: string;
  minDate?: string;
  maxDate?: string;
  required?: boolean;
}) {
  return (
    <DatePicker
      label={label}
      value={value}
      onChange={onChange}
      minDate={minDate}
      maxDate={maxDate}
      showPresets
      todayLabel={todayLabel}
      yesterdayLabel={yesterdayLabel}
      required={required}
    />
  );
}

/**
 * Searchable Combobox:
 * - Desktop: collision-aware portaled Popover
 * - Mobile (< 768px): BottomSheet with sticky search input & 48px option rows
 */
export function SearchableCombobox({
  label,
  value,
  onChange,
  options,
  placeholder,
  required,
}: {
  label: string;
  value: string;
  onChange: (val: string) => void;
  options: string[];
  placeholder?: string;
  required?: boolean;
}) {
  const isMobile = useIsMobile();
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState('');
  const anchorRef = useRef<HTMLButtonElement>(null);

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => o.toLowerCase().includes(q));
  }, [options, filter]);

  const handleOpen = () => {
    setFilter('');
    setOpen(true);
  };

  return (
    <div className="mh-field">
      <label className="mh-label">{label}</label>
      <button
        ref={anchorRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-required={required}
        onClick={handleOpen}
        className="mh-input mh-input-lg mh-select-trigger"
      >
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: value ? 'var(--text-primary)' : 'var(--text-muted)' }}>
          {value || placeholder || '—'}
        </span>
        <ChevronDown size={16} color="var(--text-muted)" style={{ flexShrink: 0 }} />
      </button>

      <Popover
        open={open}
        onClose={() => setOpen(false)}
        anchorRef={anchorRef}
        mobileTitle={label}
        minWidth={260}
        maxWidth={380}
        maxHeight={320}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div className="mh-input-wrap">
            <span className="mh-input-icon">
              <Search size={15} />
            </span>
            <input
              type="text"
              autoFocus
              className="mh-input mh-input-lg mh-input-with-icon"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder={placeholder || label}
            />
          </div>

          <div
            role="listbox"
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 2,
              maxHeight: isMobile ? undefined : 220,
              overflowY: isMobile ? undefined : 'auto',
            }}
          >
            {filter.trim() && !options.some((o) => o.toLowerCase() === filter.trim().toLowerCase()) && (
              <button
                type="button"
                className="mh-menu-item mh-option-row"
                onClick={() => {
                  onChange(filter.trim());
                  setOpen(false);
                }}
              >
                <span>+ "{filter.trim()}"</span>
              </button>
            )}
            {filtered.map((opt) => (
              <button
                key={opt}
                type="button"
                role="option"
                aria-selected={opt === value}
                className={`mh-menu-item mh-option-row ${opt === value ? 'active' : ''}`}
                onClick={() => {
                  onChange(opt);
                  setOpen(false);
                }}
              >
                <span>{opt}</span>
                {opt === value && <Check size={15} color="var(--primary)" />}
              </button>
            ))}
          </div>
        </div>
      </Popover>
    </div>
  );
}

/**
 * Clickable Payment Mode / Option Chips
 */
export function ChipSelector({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: string; label: string }[];
  value: string;
  onChange: (val: string) => void;
}) {
  return (
    <div className="mh-field">
      <label className="mh-label">{label}</label>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {options.map((opt) => {
          const active = opt.value === value;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => onChange(opt.value)}
              className={`mh-preset-chip ${active ? 'active' : ''}`}
              style={{ padding: '8px 13px', minHeight: 38, fontSize: '0.82rem' }}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export interface SelectOptionItem {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps {
  label?: string;
  error?: string;
  large?: boolean;
  id?: string;
  className?: string;
  value?: string | number;
  disabled?: boolean;
  onChange?: (e: { target: { value: string } }) => void;
  options?: SelectOptionItem[];
  children?: React.ReactNode;
}

/**
 * Custom Accessible Select:
 * - Desktop: portaled collision-aware Popover
 * - Mobile (< 768px): BottomSheet option list with 48px touch rows
 * Supports <option> children cleanly as a drop-in replacement for HTML <select>.
 */
export function Select({
  label,
  error,
  large = false,
  id,
  className = '',
  value,
  disabled = false,
  onChange,
  options,
  children,
}: SelectProps) {
  const genId = useId();
  const selectId = id || `sel-${genId}`;
  const anchorRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);

  const parsedOptions = useMemo<SelectOptionItem[]>(() => {
    if (options && options.length > 0) return options;
    const list: SelectOptionItem[] = [];
    React.Children.forEach(children, (child) => {
      if (React.isValidElement<{ value?: string | number; disabled?: boolean; children?: React.ReactNode }>(child)) {
        const val = child.props.value !== undefined ? String(child.props.value) : String(child.props.children ?? '');
        const lbl = typeof child.props.children === 'string' || typeof child.props.children === 'number'
          ? String(child.props.children)
          : val;
        list.push({ value: val, label: lbl, disabled: child.props.disabled });
      }
    });
    return list;
  }, [options, children]);

  const strValue = value !== undefined && value !== null ? String(value) : '';
  const selectedItem = parsedOptions.find((o) => o.value === strValue) || parsedOptions[0];

  return (
    <div className="mh-field">
      {label && (
        <label className="mh-label" htmlFor={selectId}>
          {label}
        </label>
      )}
      <button
        ref={anchorRef}
        id={selectId}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => !disabled && setOpen((o) => !o)}
        className={`mh-select mh-select-trigger ${large ? 'mh-select-lg' : ''} ${error ? 'mh-input-error' : ''} ${className}`}
      >
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {selectedItem?.label || '—'}
        </span>
        <ChevronDown size={16} color="var(--text-muted)" style={{ flexShrink: 0 }} />
      </button>
      {error && <span className="mh-field-error">{error}</span>}

      <Popover
        open={open}
        onClose={() => setOpen(false)}
        anchorRef={anchorRef}
        mobileTitle={label || selectedItem?.label || 'Select'}
        minWidth={210}
        maxWidth={340}
        maxHeight={320}
      >
        <div role="listbox" style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {parsedOptions.map((opt) => {
            const active = opt.value === strValue;
            return (
              <button
                key={`${opt.value}-${opt.label}`}
                type="button"
                role="option"
                disabled={opt.disabled}
                aria-selected={active}
                className={`mh-menu-item mh-option-row ${active ? 'active' : ''}`}
                onClick={() => {
                  onChange?.({ target: { value: opt.value } });
                  setOpen(false);
                }}
              >
                <span>{opt.label}</span>
                {active && <Check size={15} color="var(--primary)" />}
              </button>
            );
          })}
        </div>
      </Popover>
    </div>
  );
}

export interface DateRangeProps {
  startDate: string;
  endDate: string;
  onStartChange: (val: string) => void;
  onEndChange: (val: string) => void;
  fromLabel?: string;
  toLabel?: string;
}

export function DateRange({
  startDate,
  endDate,
  onStartChange,
  onEndChange,
  fromLabel = 'From',
  toLabel = 'To',
}: DateRangeProps) {
  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
      <div style={{ minWidth: 158 }}>
        <DatePicker value={startDate} maxDate={endDate || undefined} onChange={onStartChange} compact />
      </div>
      <span aria-label={`${fromLabel} to ${toLabel}`} style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>—</span>
      <div style={{ minWidth: 158 }}>
        <DatePicker value={endDate} minDate={startDate || undefined} onChange={onEndChange} compact />
      </div>
    </div>
  );
}
