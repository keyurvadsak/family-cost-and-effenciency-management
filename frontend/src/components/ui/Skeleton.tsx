import React from 'react';

export function Skeleton({
  width = '100%',
  height = 16,
  style,
}: {
  width?: string | number;
  height?: string | number;
  style?: React.CSSProperties;
}) {
  return <div className="skeleton-block" style={{ width, height, ...style }} aria-hidden="true" />;
}

export function PageSkeleton({ cards = 4, rows = 6 }: { cards?: number; rows?: number }) {
  return (
    <div className="page-stack" aria-busy="true" aria-label="Loading content">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flex: 1 }}>
          <Skeleton width={220} height={28} />
          <Skeleton width={320} height={16} />
        </div>
        <Skeleton width={120} height={38} />
      </div>

      <div className="kpi-grid-4">
        {Array.from({ length: cards }).map((_, i) => (
          <div key={i} className="mh-kpi-tile">
            <Skeleton width="55%" height={14} />
            <Skeleton width="80%" height={28} />
            <Skeleton width="65%" height={12} />
          </div>
        ))}
      </div>

      <div className="mh-card" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <Skeleton width="100%" height={36} />
        {Array.from({ length: rows }).map((_, i) => (
          <Skeleton key={i} width="100%" height={42} />
        ))}
      </div>
    </div>
  );
}
