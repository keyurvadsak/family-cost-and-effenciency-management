import React, { useEffect, useState } from 'react';
import { AlertCircle, BookOpen, Eye, X } from 'lucide-react';
import { adminApi, type KeywordPreviewResult } from '../../api';
import { useLanguage } from '../../context/LanguageContext';
import { formatDisplayDate } from '../../lib/format';
import { formatPaiseINR, toPaise } from '../../lib/money';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Drawer } from '../ui/Drawer';

interface MentionWordsTokenInputProps {
  label: string;
  keywords: string[];
  onChange: (next: string[]) => void;
  memberId?: number;
}

function normalizeAndAppend(current: string[], rawChunk: string): string[] {
  const parts = rawChunk
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length === 0) return current;
  const seen = new Set(current.map((k) => k.toLowerCase()));
  const next = [...current];
  parts.forEach((p) => {
    const low = p.toLowerCase();
    if (!seen.has(low)) {
      seen.add(low);
      next.push(p);
    }
  });
  return next;
}

function HighlightMatch({ text, keyword }: { text: string; keyword: string }) {
  if (!keyword || !text) return <>{text}</>;
  const esc = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pieces = text.split(new RegExp(`(${esc})`, 'gi'));
  return (
    <>
      {pieces.map((p, idx) =>
        p.toLowerCase() === keyword.toLowerCase() ? (
          <mark
            key={idx}
            style={{
              background: 'var(--gold-tint)',
              color: 'var(--text-primary)',
              borderRadius: 4,
              padding: '0 3px',
              fontWeight: 700,
            }}
          >
            {p}
          </mark>
        ) : (
          <React.Fragment key={idx}>{p}</React.Fragment>
        )
      )}
    </>
  );
}

export function MentionWordsTokenInput({
  label,
  keywords,
  onChange,
  memberId,
}: MentionWordsTokenInputProps) {
  const { t, language } = useLanguage();
  const [draftInput, setDraftInput] = useState('');
  const [preview, setPreview] = useState<KeywordPreviewResult | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [showPreviewDrawer, setShowPreviewDrawer] = useState(false);

  // Debounced live match & conflict preview
  useEffect(() => {
    if (keywords.length === 0) {
      setPreview(null);
      return;
    }
    const timer = window.setTimeout(() => {
      setLoadingPreview(true);
      adminApi
        .previewKeywords(keywords, memberId)
        .then((res) => setPreview(res))
        .catch(() => {})
        .finally(() => setLoadingPreview(false));
    }, 280);
    return () => window.clearTimeout(timer);
  }, [keywords, memberId]);

  const commitDraft = () => {
    if (!draftInput.trim()) return;
    onChange(normalizeAndAppend(keywords, draftInput));
    setDraftInput('');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      commitDraft();
    } else if (e.key === 'Backspace' && draftInput === '' && keywords.length > 0) {
      e.preventDefault();
      onChange(keywords.slice(0, -1));
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text');
    if (pasted.includes(',') || pasted.includes('\n')) {
      e.preventDefault();
      onChange(normalizeAndAppend(keywords, pasted.replace(/\n/g, ',')));
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <label className="mh-label">{label}</label>

      <div className="admin-token-box">
        {keywords.map((kw) => (
          <span key={kw} className="admin-token-chip">
            <span>{kw}</span>
            <button
              type="button"
              aria-label={`Remove ${kw}`}
              onClick={() => onChange(keywords.filter((k) => k !== kw))}
              style={{
                border: 'none',
                background: 'transparent',
                color: 'var(--text-muted)',
                cursor: 'pointer',
                display: 'inline-flex',
                padding: 2,
              }}
            >
              <X size={13} />
            </button>
          </span>
        ))}
        <input
          type="text"
          className="admin-token-input"
          value={draftInput}
          onChange={(e) => {
            const val = e.target.value;
            if (val.includes(',')) {
              onChange(normalizeAndAppend(keywords, val));
              setDraftInput('');
            } else {
              setDraftInput(val);
            }
          }}
          onKeyDown={handleKeyDown}
          onBlur={commitDraft}
          onPaste={handlePaste}
          placeholder={keywords.length === 0 ? 'h.t, hardik (Enter)' : '+'}
        />
      </div>

      <span className="type-caption">{t('adminWholeWordsHint')}</span>

      {/* Live Preview Bar */}
      {keywords.length > 0 && (
        <div
          className="admin-card"
          style={{
            padding: '10px 12px',
            background: 'var(--bg-subtle)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            flexWrap: 'wrap',
          }}
        >
          <span className="type-caption tabular-nums" style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
            {loadingPreview
              ? '...'
              : preview
              ? `${preview.match_count} ${t('entries')} · ${formatPaiseINR(toPaise(preview.total_amount))}`
              : '—'}
          </span>
          {preview && preview.match_count > 0 && (
            <Button
              size="sm"
              variant="ghost"
              leftIcon={<Eye size={14} />}
              onClick={() => setShowPreviewDrawer(true)}
            >
              {t('adminPreviewMatches')}
            </Button>
          )}
        </div>
      )}

      {/* Warnings & Cross-Member Conflicts */}
      {preview &&
        (preview.conflicts.length > 0 || preview.warnings.length > 0) && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {preview.conflicts.map((c, idx) => (
              <div
                key={`conf-${idx}`}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: '0.78rem',
                  color: 'var(--warning)',
                }}
              >
                <AlertCircle size={14} style={{ flexShrink: 0 }} />
                <span>
                  “{c.keyword}” → {c.member_name}
                </span>
              </div>
            ))}
            {preview.warnings.map((w, idx) => (
              <div
                key={`warn-${idx}`}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: '0.78rem',
                  color: 'var(--warning)',
                }}
              >
                <AlertCircle size={14} style={{ flexShrink: 0 }} />
                <span>{w}</span>
              </div>
            ))}
          </div>
        )}

      {/* Preview Matches Drawer */}
      <Drawer
        open={showPreviewDrawer}
        onClose={() => setShowPreviewDrawer(false)}
        title={t('adminPreviewMatches')}
        subtitle={`${preview?.match_count || 0} ${t('entries')}`}
        maxWidth={560}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {(preview?.matches || []).map((m) => (
            <div key={m.tx_id} className="admin-card" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <span style={{ fontWeight: 700, fontSize: '0.84rem' }}>
                  {formatDisplayDate(m.date, language)}
                </span>
                <span className="amt-cell text-debit" style={{ fontWeight: 700 }}>
                  {formatPaiseINR(toPaise(m.amount))}
                </span>
              </div>
              <div style={{ fontSize: '0.88rem', color: 'var(--text-primary)' }}>
                <HighlightMatch text={m.description} keyword={m.matched_keyword} />
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <Badge tone="asset">
                  <BookOpen size={11} /> {m.account_gujarati_name}
                </Badge>
                <Badge tone="gold">{m.matched_keyword}</Badge>
              </div>
            </div>
          ))}
        </div>
      </Drawer>
    </div>
  );
}
