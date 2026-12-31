import { formatINR, isSaveDataEnabled } from '../../lib/format';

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
  const saveData = isSaveDataEnabled();
  if (saveData || !data || data.length < 2) {
    return (
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true" data-save-data={saveData ? '1' : undefined}>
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
