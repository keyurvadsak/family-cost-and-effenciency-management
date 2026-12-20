import React, { useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { ArrowUpDown, Columns, Download, Rows3 } from 'lucide-react';
import { useIsMobile } from '../../hooks/useMediaQuery';
import { Button } from './Button';
import { Popover } from './Popover';

export interface ColumnDef<T> {
  key: string;
  header: string;
  align?: 'left' | 'right' | 'center';
  sortValue?: (row: T) => string | number;
  render: (row: T) => React.ReactNode;
  footerRender?: (rows: T[]) => React.ReactNode;
  defaultHidden?: boolean;
  width?: string | number;
}

interface DataTableProps<T> {
  rows: T[];
  columns: ColumnDef<T>[];
  getRowKey: (row: T) => string | number;
  onRowClick?: (row: T) => void;
  showToolbar?: boolean;
  onExport?: () => void;
  exportLabel?: string;
  columnsLabel?: string;
  emptyState?: React.ReactNode;
  virtualizeThreshold?: number;
  maxHeight?: number;
  footerLabel?: string;
}

export function DataTable<T>({
  rows,
  columns,
  getRowKey,
  onRowClick,
  showToolbar = false,
  onExport,
  exportLabel = 'CSV',
  columnsLabel = 'Columns',
  emptyState,
  virtualizeThreshold = 80,
  maxHeight = 520,
}: DataTableProps<T>) {
  const isMobile = useIsMobile();
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [compact, setCompact] = useState(false);
  const [colMenuOpen, setColMenuOpen] = useState(false);
  const colBtnWrapRef = useRef<HTMLDivElement>(null);
  const [hiddenCols, setHiddenCols] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    columns.forEach((c) => {
      if (c.defaultHidden) init[c.key] = true;
    });
    return init;
  });

  const visibleColumns = useMemo(
    () => columns.filter((c) => !hiddenCols[c.key]),
    [columns, hiddenCols]
  );

  const sortedRows = useMemo(() => {
    if (!sortKey) return rows;
    const col = columns.find((c) => c.key === sortKey);
    if (!col?.sortValue) return rows;
    return [...rows].sort((a, b) => {
      const av = col.sortValue!(a);
      const bv = col.sortValue!(b);
      if (typeof av === 'number' && typeof bv === 'number') {
        return sortDir === 'asc' ? av - bv : bv - av;
      }
      return sortDir === 'asc'
        ? String(av).localeCompare(String(bv))
        : String(bv).localeCompare(String(av));
    });
  }, [rows, columns, sortKey, sortDir]);

  const scrollRef = useRef<HTMLDivElement>(null);
  const shouldVirtualize = sortedRows.length >= virtualizeThreshold;

  const rowVirtualizer = useVirtualizer({
    count: shouldVirtualize ? sortedRows.length : 0,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => (compact ? 40 : 48),
    overscan: 8,
  });

  const handleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  const hasFooter = visibleColumns.some((c) => Boolean(c.footerRender));

  if (rows.length === 0 && emptyState) {
    return <div className="mh-table-shell">{emptyState}</div>;
  }

  return (
    <div className="mh-table-shell">
      {showToolbar && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'flex-end',
            alignItems: 'center',
            gap: 8,
            padding: '10px 14px',
            borderBottom: '1px solid var(--border)',
            background: 'var(--bg-surface)',
          }}
        >
          <Button
            variant="ghost"
            size="sm"
            leftIcon={<Rows3 size={15} strokeWidth={1.75} />}
            onClick={() => setCompact((c) => !c)}
            title="Toggle density"
          >
            {compact ? 'Dense' : 'Comfort'}
          </Button>

          <div className="mh-menu-wrap" ref={colBtnWrapRef}>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Columns size={15} strokeWidth={1.75} />}
              onClick={() => setColMenuOpen((o) => !o)}
            >
              {!isMobile ? columnsLabel : null}
            </Button>
            <Popover
              open={colMenuOpen}
              onClose={() => setColMenuOpen(false)}
              anchorRef={colBtnWrapRef}
              mobileTitle={columnsLabel}
              align="right"
              minWidth={210}
              maxWidth={280}
              maxHeight={320}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {columns.map((c) => (
                  <label
                    key={c.key}
                    className="mh-menu-item mh-option-row"
                    style={{ cursor: 'pointer', gap: 10, justifyContent: 'flex-start' }}
                  >
                    <input
                      type="checkbox"
                      checked={!hiddenCols[c.key]}
                      onChange={() =>
                        setHiddenCols((prev) => ({ ...prev, [c.key]: !prev[c.key] }))
                      }
                    />
                    <span>{c.header}</span>
                  </label>
                ))}
              </div>
            </Popover>
          </div>

          {onExport && (
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Download size={15} strokeWidth={1.75} />}
              onClick={onExport}
            >
              {exportLabel}
            </Button>
          )}
        </div>
      )}

      <div
        ref={scrollRef}
        className="mh-table-scroll"
        style={shouldVirtualize ? { maxHeight, overflowY: 'auto' } : undefined}
      >
        <table className={`mh-table ${compact ? 'compact' : ''}`}>
          <thead>
            <tr>
              {visibleColumns.map((col) => (
                <th
                  key={col.key}
                  style={{
                    textAlign: col.align || 'left',
                    width: col.width,
                  }}
                >
                  {col.sortValue ? (
                    <button
                      type="button"
                      className="mh-th-sort"
                      onClick={() => handleSort(col.key)}
                    >
                      <span>{col.header}</span>
                      <ArrowUpDown size={12} strokeWidth={1.75} opacity={sortKey === col.key ? 1 : 0.45} />
                    </button>
                  ) : (
                    col.header
                  )}
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {shouldVirtualize ? (
              <>
                {rowVirtualizer.getVirtualItems().length > 0 && (
                  <tr style={{ height: rowVirtualizer.getVirtualItems()[0].start }}>
                    <td colSpan={visibleColumns.length} style={{ padding: 0, border: 'none' }} />
                  </tr>
                )}
                {rowVirtualizer.getVirtualItems().map((vRow) => {
                  const row = sortedRows[vRow.index];
                  return (
                    <tr
                      key={getRowKey(row)}
                      onClick={onRowClick ? () => onRowClick(row) : undefined}
                      style={onRowClick ? { cursor: 'pointer' } : undefined}
                    >
                      {visibleColumns.map((col) => (
                        <td
                          key={col.key}
                          style={{ textAlign: col.align || 'left' }}
                        >
                          {col.render(row)}
                        </td>
                      ))}
                    </tr>
                  );
                })}
                {rowVirtualizer.getVirtualItems().length > 0 && (
                  <tr
                    style={{
                      height:
                        rowVirtualizer.getTotalSize() -
                        rowVirtualizer.getVirtualItems()[rowVirtualizer.getVirtualItems().length - 1]
                          .end,
                    }}
                  >
                    <td colSpan={visibleColumns.length} style={{ padding: 0, border: 'none' }} />
                  </tr>
                )}
              </>
            ) : (
              sortedRows.map((row) => (
                <tr
                  key={getRowKey(row)}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  style={onRowClick ? { cursor: 'pointer' } : undefined}
                >
                  {visibleColumns.map((col) => (
                    <td key={col.key} style={{ textAlign: col.align || 'left' }}>
                      {col.render(row)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>

          {hasFooter && (
            <tfoot>
              <tr>
                {visibleColumns.map((col) => (
                  <td key={col.key} style={{ textAlign: col.align || 'left' }}>
                    {col.footerRender ? col.footerRender(sortedRows) : ''}
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}
