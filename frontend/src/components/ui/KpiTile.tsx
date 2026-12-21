import { useEffect, useState } from 'react';
import { formatCompactINR, formatINR } from '../../lib/format';
import { Sparkline } from './Charts';

function useCountUp(target: number, durationMs = 240) {
  const [val, setVal] = useState(target);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setVal(target);
      return;
    }

    const start = val;
    const diff = target - start;
    if (Math.abs(diff) < 1) {
      setVal(target);
      return;
    }

    let rafId = 0;
    const startTime = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      setVal(start + diff * eased);
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [target]);

  return val;
}

export interface KpiTileProps {
  label: string;
  value: number;
  isCurrency?: boolean;
  showSign?: boolean;
  compact?: boolean;
  deltaLabel?: string;
  deltaTone?: 'income' | 'expense' | 'neutral' | 'asset' | 'liability';
  subtext?: string;
  sparkline?: number[];
  valueColor?: string;
  displayOverride?: string;
  onClick?: () => void;
}

export function KpiTile({
  label,
  value,
  isCurrency = true,
  showSign = false,
  compact = true,
  deltaLabel,
  deltaTone = 'neutral',
  subtext,
  sparkline,
  valueColor,
  displayOverride,
  onClick,
}: KpiTileProps) {
  const animated = useCountUp(value);
  const { compact: compactText } = formatCompactINR(animated, { showSign });
  const display = displayOverride !== undefined
    ? displayOverride
    : !isCurrency
    ? new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(animated)
    : compact
      ? compactText
      : formatINR(animated, { showSign });

  const exactTooltip =
    displayOverride !== undefined
      ? displayOverride
      : isCurrency
      ? formatINR(value, { showSign, hideDecimals: false })
      : new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(value);

  const badgeClass =
    deltaTone === 'income'
      ? 'mh-badge-income'
      : deltaTone === 'expense'
        ? 'mh-badge-expense'
        : deltaTone === 'asset'
          ? 'mh-badge-asset'
          : deltaTone === 'liability'
            ? 'mh-badge-liability'
            : 'mh-badge-neutral';

  const sparkColor =
    deltaTone === 'expense'
      ? 'var(--expense)'
      : deltaTone === 'asset'
        ? 'var(--asset)'
        : deltaTone === 'liability'
          ? 'var(--liability)'
          : 'var(--income)';

  return (
    <div
      className={`mh-kpi-tile ${onClick ? 'mh-card-interactive' : ''}`}
      onClick={onClick}
      title={isCurrency ? exactTooltip : undefined}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
    >
      <div className="mh-kpi-top">
        <span className="mh-kpi-label">{label}</span>
        {deltaLabel && <span className={`mh-badge ${badgeClass}`}>{deltaLabel}</span>}
      </div>

      <div
        className="mh-kpi-value tabular-nums"
        style={valueColor ? { color: valueColor } : undefined}
        aria-label={`${label}: ${exactTooltip}`}
      >
        {display}
      </div>

      {(subtext || sparkline) && (
        <div className="mh-kpi-foot">
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {subtext || exactTooltip}
          </span>
          {sparkline && <Sparkline data={sparkline} color={sparkColor} width={62} height={22} />}
        </div>
      )}
    </div>
  );
}
