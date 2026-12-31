import { ChevronDown, ChevronRight } from 'lucide-react';
import type { AccountTreeNode } from '../../api';
import { formatINR } from '../../lib/format';
import { accountTypeTone, Badge } from '../ui/Badge';

interface AccountSheetProps {
  nodes: AccountTreeNode[];
  expandedFullNames: Set<string>;
  onToggleExpand: (fullName: string) => void;
  onSelectAccount: (node: AccountTreeNode) => void;
}

function renderNodes(
  nodes: AccountTreeNode[],
  depth: number,
  expandedFullNames: Set<string>,
  onToggleExpand: (fullName: string) => void,
  onSelectAccount: (node: AccountTreeNode) => void
): React.ReactNode {
  return nodes.map((node) => {
    const hasChildren = Boolean(node.children && node.children.length > 0);
    const expanded = expandedFullNames.has(node.full_name);
    const bal = Number(node.balance || 0);

    return (
      <div key={node.full_name}>
        <div
          className="mobile-entry-row"
          style={{
            minHeight: 46,
            paddingTop: 8,
            paddingBottom: 8,
            paddingLeft: 12 + depth * 12,
            paddingRight: 12,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, flex: 1 }}>
            {hasChildren ? (
              <button
                type="button"
                aria-label={expanded ? 'Collapse' : 'Expand'}
                onClick={() => onToggleExpand(node.full_name)}
                style={{
                  width: 32,
                  height: 32,
                  marginLeft: -6,
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--text-secondary)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                {expanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
              </button>
            ) : (
              <span style={{ width: 12, flexShrink: 0 }} />
            )}

            <button
              type="button"
              onClick={() => onSelectAccount(node)}
              style={{
                border: 'none',
                background: 'transparent',
                padding: 0,
                textAlign: 'left',
                minWidth: 0,
                flex: 1,
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                gap: 2,
              }}
            >
              <span
                style={{
                  fontWeight: hasChildren ? 700 : 600,
                  fontSize: '0.875rem',
                  color: 'var(--text-primary)',
                  lineHeight: 1.35,
                  overflowWrap: 'anywhere',
                }}
              >
                {node.gujarati_name || node.name}
              </span>
              {node.type && (
                <Badge
                  tone={accountTypeTone(node.type)}
                  style={{ alignSelf: 'flex-start', fontSize: '0.68rem', padding: '1px 6px' }}
                >
                  {node.type}
                </Badge>
              )}
            </button>
          </div>

          <button
            type="button"
            onClick={() => onSelectAccount(node)}
            className="tabular-nums"
            style={{
              border: 'none',
              background: 'transparent',
              padding: 0,
              fontWeight: 700,
              fontSize: '0.875rem',
              color: bal < 0 ? 'var(--expense)' : 'var(--text-primary)',
              whiteSpace: 'nowrap',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            {formatINR(bal)}
          </button>
        </div>
        {hasChildren &&
          expanded &&
          renderNodes(node.children, depth + 1, expandedFullNames, onToggleExpand, onSelectAccount)}
      </div>
    );
  });
}

export function AccountSheet({
  nodes,
  expandedFullNames,
  onToggleExpand,
  onSelectAccount,
}: AccountSheetProps) {
  return (
    <div className="mobile-list-surface">
      {renderNodes(nodes, 0, expandedFullNames, onToggleExpand, onSelectAccount)}
    </div>
  );
}
