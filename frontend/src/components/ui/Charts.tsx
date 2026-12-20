import { useState } from 'react';
import { formatINR } from '../../lib/format';

interface SparklineProps {
  data: number[];
  color?: string;
  height?: number;
  width?: number;
}

export function Sparkline({
  data,
  color = 'var(--income)',
  height = 28,
  width = 76,
}: SparklineProps) {
  if (!data || data.length < 2) {
    return (
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
        <line
          x1="2"
          y1={height / 2}
          x2={width - 2}
          y2={height / 2}
          stroke={color}
          strokeOpacity="0.35"
          strokeWidth="1.75"
          strokeDasharray="3 3"
        />
      </svg>
    );
  }

  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;
  const pad = 3;

  const pts = data.map((v, i) => {
    const x = pad + (i / (data.length - 1)) * (width - pad * 2);
    const y = height - pad - ((v - min) / range) * (height - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const lastPt = pts[pts.length - 1].split(',');

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={pts.join(' ')}
      />
      <circle cx={lastPt[0]} cy={lastPt[1]} r="2.5" fill={color} />
    </svg>
  );
}

export interface DonutSlice {
  label: string;
  value: number;
  color: string;
}

export function DonutChart({
  slices,
  centerLabel,
  centerValue,
  size = 180,
}: {
  slices: DonutSlice[];
  centerLabel?: string;
  centerValue?: string;
  size?: number;
}) {
  const [hovered, setHovered] = useState<number | null>(null);
  const total = slices.reduce((s, x) => s + Math.max(0, x.value), 0);
  const radius = 64;
  const circumference = 2 * Math.PI * radius;
  let cumulative = 0;

  if (total <= 0) {
    return (
      <div
        style={{
          width: size,
          height: size,
          borderRadius: '50%',
          border: '14px solid var(--bg-subtle)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: 'var(--text-muted)',
          fontSize: '0.8rem',
        }}
      >
        ₹0
      </div>
    );
  }

  return (
    <div style={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} viewBox="0 0 180 180">
        <circle cx="90" cy="90" r={radius} fill="none" stroke="var(--bg-subtle)" strokeWidth="22" />
        {slices.map((s, idx) => {
          const pct = Math.max(0, s.value) / total;
          const dash = pct * circumference;
          const offset = -cumulative * circumference;
          cumulative += pct;
          return (
            <circle
              key={s.label}
              cx="90"
              cy="90"
              r={radius}
              fill="none"
              stroke={s.color}
              strokeWidth={hovered === idx ? 26 : 22}
              strokeDasharray={`${dash} ${circumference}`}
              strokeDashoffset={offset}
              transform="rotate(-90 90 90)"
              style={{ transition: 'stroke-width 150ms ease', cursor: 'pointer' }}
              onMouseEnter={() => setHovered(idx)}
              onMouseLeave={() => setHovered(null)}
            >
              <title>{`${s.label}: ${formatINR(s.value)} (${(pct * 100).toFixed(1)}%)`}</title>
            </circle>
          );
        })}
      </svg>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          textAlign: 'center',
          pointerEvents: 'none',
          padding: 34,
        }}
      >
        <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 600, maxWidth: 100, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {hovered !== null ? slices[hovered].label : centerLabel}
        </span>
        <span
          className="tabular-nums"
          style={{
            fontSize:
              (hovered !== null ? formatINR(slices[hovered].value) : centerValue || '').length > 10
                ? '0.78rem'
                : '1.02rem',
            fontWeight: 700,
            color: 'var(--text-primary)',
            lineHeight: 1.2,
            maxWidth: 104,
            wordBreak: 'break-word',
          }}
        >
          {hovered !== null ? formatINR(slices[hovered].value) : centerValue}
        </span>
      </div>
    </div>
  );
}

export interface BarDatum {
  label: string;
  income: number;
  expense: number;
}

export function BarComparisonChart({ data, height = 210 }: { data: BarDatum[]; height?: number }) {
  if (!data || data.length === 0) return null;
  const maxVal = Math.max(1, ...data.flatMap((d) => [d.income, d.expense]));

  return (
    <div style={{ width: '100%', overflowX: 'auto' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-end',
          gap: 14,
          minHeight: height,
          padding: '16px 8px 8px',
          minWidth: Math.max(320, data.length * 58),
        }}
      >
        {data.map((d) => {
          const incH = Math.max(4, Math.round((d.income / maxVal) * (height - 54)));
          const expH = Math.max(4, Math.round((d.expense / maxVal) * (height - 54)));
          return (
            <div
              key={d.label}
              style={{
                flex: 1,
                minWidth: 44,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 5, height: height - 48 }}>
                <div
                  title={`Income: ${formatINR(d.income)}`}
                  style={{
                    width: 14,
                    height: incH,
                    borderRadius: '6px 6px 2px 2px',
                    background: 'var(--income)',
                    transition: 'height 220ms ease',
                  }}
                />
                <div
                  title={`Cost & Expense: ${formatINR(d.expense)}`}
                  style={{
                    width: 14,
                    height: expH,
                    borderRadius: '6px 6px 2px 2px',
                    background: 'var(--expense)',
                    opacity: 0.85,
                    transition: 'height 220ms ease',
                  }}
                />
              </div>
              <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                {d.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export interface WaterfallStep {
  label: string;
  value: number;
  tone: 'income' | 'expense' | 'neutral';
}

export function WaterfallChart({ steps }: { steps: WaterfallStep[] }) {
  const maxAbs = Math.max(1, ...steps.map((s) => Math.abs(s.value)));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {steps.map((step) => {
        const pct = Math.min(100, Math.max(4, (Math.abs(step.value) / maxAbs) * 100));
        const color =
          step.tone === 'income'
            ? 'var(--income)'
            : step.tone === 'expense'
            ? 'var(--expense)'
            : step.value >= 0
            ? 'var(--asset)'
            : 'var(--expense)';
        return (
          <div key={step.label} style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem' }}>
              <span style={{ color: 'var(--text-secondary)', fontWeight: 500 }}>{step.label}</span>
              <span className="tabular-nums" style={{ fontWeight: 700, color }}>
                {formatINR(step.value, { showSign: step.tone === 'neutral' })}
              </span>
            </div>
            <div
              style={{
                width: '100%',
                height: 8,
                borderRadius: 'var(--radius-full)',
                background: 'var(--bg-subtle)',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: `${pct}%`,
                  height: '100%',
                  borderRadius: 'var(--radius-full)',
                  background: color,
                  transition: 'width 240ms ease',
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
