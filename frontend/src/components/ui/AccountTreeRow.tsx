import { ChevronDown, ChevronRight, Folder, FolderOpen, FileText } from 'lucide-react';
import { formatINR } from '../../lib/format';
import { Badge, accountTypeTone } from './Badge';

interface AccountTreeRowProps {
  name: string;
  fullName: string;
  gujaratiName?: string;
  type: string;
  balance: number;
  depth: number;
  hasChildren: boolean;
  isExpanded: boolean;
  isMobile?: boolean;
  onToggle: () => void;
  onSelect: () => void;
  onHover?: () => void;
}

export function AccountTreeRow({
  name,
  fullName,
  gujaratiName,
  type,
  balance,
  depth,
  hasChildren,
  isExpanded,
  isMobile = false,
  onToggle,
  onSelect,
  onHover,
}: AccountTreeRowProps) {
  const indentPx = depth * (isMobile ? 14 : 22);
  const showGujHelper = Boolean(gujaratiName && gujaratiName !== name);

  return (
    <div
      className="acc-row"
      style={{
        paddingLeft: `${(isMobile ? 12 : 16) + indentPx}px`,
        background: hasChildren && depth === 0 ? 'var(--bg-subtle)' : undefined,
        cursor: 'pointer',
      }}
      onClick={onSelect}
      onMouseEnter={onHover}
      onFocus={onHover}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect();
        }
      }}
      title={`${fullName}${showGujHelper ? ` — ${gujaratiName}` : ''}`}
    >
      {/* Name & Tree Controls */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
        {hasChildren ? (
          <button
            type="button"
            aria-label={isExpanded ? 'Collapse' : 'Expand'}
            onClick={(e) => {
              e.stopPropagation();
              onToggle();
            }}
            style={{
              width: 24,
              height: 24,
              borderRadius: 'var(--radius-sm)',
              border: '1px solid var(--border)',
              background: 'var(--bg-surface)',
              color: 'var(--text-secondary)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </button>
        ) : (
          <span style={{ width: 24, flexShrink: 0, display: 'inline-flex', justifyContent: 'center', color: 'var(--text-muted)' }}>
            <FileText size={13} strokeWidth={1.75} />
          </span>
        )}

        {hasChildren && (
          <span style={{ color: isExpanded ? 'var(--gold)' : 'var(--text-muted)', display: 'inline-flex', flexShrink: 0 }}>
            {isExpanded ? <FolderOpen size={15} strokeWidth={1.75} /> : <Folder size={15} strokeWidth={1.75} />}
          </span>
        )}

        <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          <span
            style={{
              fontWeight: hasChildren ? 700 : 500,
              fontSize: isMobile ? '0.88rem' : '0.92rem',
              color: 'var(--text-primary)',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {showGujHelper ? gujaratiName : name}
          </span>
          {showGujHelper && (
            <span
              className="type-caption"
              style={{
                fontSize: '0.72rem',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {name}
            </span>
          )}
        </div>
      </div>

      {/* Type Badge */}
      <Badge tone={accountTypeTone(type)}>{type}</Badge>

      {/* Right-aligned Tabular Balance */}
      <div
        className="tabular-nums"
        style={{
          fontWeight: hasChildren ? 700 : 600,
          fontSize: isMobile ? '0.88rem' : '0.94rem',
          textAlign: 'right',
          minWidth: isMobile ? 84 : 120,
          color: balance < 0 ? 'var(--expense)' : 'var(--text-primary)',
        }}
      >
        {formatINR(balance)}
      </div>
    </div>
  );
}
