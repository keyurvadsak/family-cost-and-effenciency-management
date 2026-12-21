import React, { useState } from 'react';
import { Edit3, RefreshCw, Save, Upload } from 'lucide-react';
import {
  consolidatedApi,
  formatApiError,
  type ConsolidatedUploadResponse,
} from '../../api';
import {
  useConsolidatedAccountsListQuery,
  useInvalidateConsolidated,
  useUpdateConsolidatedAccountMutation,
} from '../../hooks/useLedgerQueries';
import { queryClient, queryKeys } from '../../lib/queryClient';
import { formatPaiseINR, toPaise } from '../../lib/money';
import { useLanguage } from '../../context/LanguageContext';
import { useToast } from '../../context/ToastContext';
import { Badge, accountTypeTone } from '../ui/Badge';
import { Button, IconButton } from '../ui/Button';
import { Drawer } from '../ui/Drawer';
import { Input } from '../ui/FormControls';
import { LoadingOverlay } from '../ui/LoadingOverlay';
import { Skeleton } from '../ui/Skeleton';

interface CsvPreviewState {
  rowCount: number;
  txCount: number;
  debitPaise: number;
  creditPaise: number;
  balanced: boolean;
  sampleRows: Array<{ date: string; account: string; desc: string; amount: number }>;
}

export function CashbookCsvUploadDrawer({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useLanguage();
  const { showToast } = useToast();
  const invalidateConsolidated = useInvalidateConsolidated();

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [selectedTypeFile, setSelectedTypeFile] = useState<File | null>(null);
  const [uploadLoading, setUploadLoading] = useState(false);
  const [uploadResult, setUploadResult] = useState<ConsolidatedUploadResponse | null>(null);
  const [csvPreview, setCsvPreview] = useState<CsvPreviewState | null>(null);

  const parseCsvPreview = async (file: File | null) => {
    setSelectedFile(file);
    setUploadResult(null);
    if (!file) {
      setCsvPreview(null);
      return;
    }
    try {
      const text = await file.text();
      const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
      if (lines.length < 2) {
        setCsvPreview(null);
        return;
      }
      const parseLine = (line: string) => {
        const cols: string[] = [];
        let cur = '';
        let inQuotes = false;
        for (let i = 0; i < line.length; i++) {
          const ch = line[i];
          if (ch === '"') inQuotes = !inQuotes;
          else if (ch === ',' && !inQuotes) {
            cols.push(cur.trim());
            cur = '';
          } else cur += ch;
        }
        cols.push(cur.trim());
        return cols;
      };
      const headers = parseLine(lines[0]).map((h) => h.replace(/^\uFEFF/, '').toLowerCase());
      const idxDate = headers.findIndex((h) => h === 'date');
      const idxTx = headers.findIndex((h) => h === 'transaction id');
      const idxDesc = headers.findIndex((h) => h === 'description');
      const idxAcc = headers.findIndex((h) => h === 'full account name');
      const idxAmt = headers.findIndex((h) => h === 'amount num.');

      const txIds = new Set<string>();
      let debitPaise = 0;
      let creditPaise = 0;
      const sampleRows: CsvPreviewState['sampleRows'] = [];

      for (let i = 1; i < lines.length; i++) {
        const cols = parseLine(lines[i]);
        const txId = idxTx >= 0 ? cols[idxTx] : String(i);
        if (txId) txIds.add(txId);
        const amtNum = idxAmt >= 0 ? parseFloat((cols[idxAmt] || '0').replace(/,/g, '')) || 0 : 0;
        const p = toPaise(amtNum);
        if (p > 0) debitPaise += p;
        else if (p < 0) creditPaise += Math.abs(p);

        if (sampleRows.length < 5) {
          sampleRows.push({
            date: idxDate >= 0 ? cols[idxDate] || '' : '',
            account: idxAcc >= 0 ? cols[idxAcc] || '' : '',
            desc: idxDesc >= 0 ? cols[idxDesc] || '' : '',
            amount: amtNum,
          });
        }
      }

      setCsvPreview({
        rowCount: lines.length - 1,
        txCount: txIds.size,
        debitPaise,
        creditPaise,
        balanced: debitPaise === creditPaise,
        sampleRows,
      });
    } catch {
      setCsvPreview(null);
    }
  };

  const handleCsvUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) return;
    setUploadLoading(true);
    setUploadResult(null);
    try {
      const res = await consolidatedApi.upload(selectedFile, selectedTypeFile);
      setUploadResult(res);
      invalidateConsolidated();
      void queryClient.invalidateQueries({ queryKey: queryKeys.consolidatedBatches });
      void queryClient.invalidateQueries({ queryKey: queryKeys.consolidatedAccounts });
      void queryClient.invalidateQueries({ queryKey: queryKeys.adminOverview });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'auditLogs'] });
      showToast(res.message);
    } catch (err: any) {
      showToast(formatApiError(err, t), 'error', {
        retryLabel: t('retry'),
        onRetry: () => void handleCsvUpload(e),
      });
    } finally {
      setUploadLoading(false);
    }
  };

  return (
    <>
      <Drawer
        open={open}
        onClose={onClose}
        title={t('uploadCsv')}
        subtitle="type.csv + 1711.csv"
        maxWidth={560}
        footer={
          <>
            <Button variant="secondary" onClick={onClose}>
              {t('close')}
            </Button>
            <Button
              type="submit"
              form="admin-csv-upload-form"
              variant="primary"
              leftIcon={<Upload size={15} />}
              loading={uploadLoading}
              disabled={!selectedFile}
            >
              {t('uploadCsv')}
            </Button>
          </>
        }
      >
        <form
          id="admin-csv-upload-form"
          onSubmit={handleCsvUpload}
          style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
        >
          <div className="mh-field">
            <label className="mh-label">Account Types CSV (type.csv)</label>
            <input
              type="file"
              accept=".csv"
              className="mh-input mh-input-lg"
              onChange={(e) => setSelectedTypeFile(e.target.files?.[0] || null)}
            />
          </div>

          <div className="mh-field">
            <label className="mh-label">Transactions CSV (1711.csv) *</label>
            <input
              type="file"
              accept=".csv"
              className="mh-input mh-input-lg"
              onChange={(e) => void parseCsvPreview(e.target.files?.[0] || null)}
              required
            />
          </div>

          {csvPreview && (
            <div className="mh-card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <span style={{ fontWeight: 700, fontSize: '0.9rem' }}>{t('csvPreviewTitle')}</span>
                <Badge tone={csvPreview.balanced ? 'income' : 'liability'}>
                  {csvPreview.balanced ? t('balanced') : t('unbalanced')}
                </Badge>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
                <div>
                  <div className="type-caption">{t('csvTransactionsDetected')}</div>
                  <div className="tabular-nums" style={{ fontWeight: 700 }}>{csvPreview.txCount}</div>
                </div>
                <div>
                  <div className="type-caption">{t('debit')}</div>
                  <div className="tabular-nums" style={{ fontWeight: 700 }}>{formatPaiseINR(csvPreview.debitPaise)}</div>
                </div>
                <div>
                  <div className="type-caption">{t('credit')}</div>
                  <div className="tabular-nums" style={{ fontWeight: 700 }}>{formatPaiseINR(csvPreview.creditPaise)}</div>
                </div>
              </div>
              <div style={{ borderTop: '1px solid var(--border)', paddingTop: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
                {csvPreview.sampleRows.map((row, idx) => (
                  <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: '0.78rem' }}>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--text-secondary)' }}>
                      {row.date} · {row.account} · {row.desc}
                    </span>
                    <span className="amt-cell" style={{ fontWeight: 600 }}>{formatPaiseINR(toPaise(row.amount))}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {uploadResult && (
            <div className="mh-card" style={{ padding: 14, background: 'var(--income-tint)', color: 'var(--income)' }}>
              <div style={{ fontWeight: 700 }}>{uploadResult.message}</div>
              <div className="type-caption" style={{ color: 'inherit', marginTop: 4 }}>
                {uploadResult.new_transactions_added} entries · {uploadResult.date_min} → {uploadResult.date_max}
              </div>
            </div>
          )}
        </form>
      </Drawer>

      <LoadingOverlay open={uploadLoading} label={t('uploadingProgress')} />
    </>
  );
}

export function CashbookManageAccountsDrawer({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useLanguage();
  const { showToast } = useToast();
  const invalidateConsolidated = useInvalidateConsolidated();
  const accountsListQ = useConsolidatedAccountsListQuery(open);
  const updateAccMut = useUpdateConsolidatedAccountMutation();

  const [editingAccountId, setEditingAccountId] = useState<number | null>(null);
  const [editGujaratiName, setEditGujaratiName] = useState('');
  const [editBusinessStream, setEditBusinessStream] = useState('');
  const [syncing, setSyncing] = useState(false);

  const handleSync = async () => {
    setSyncing(true);
    try {
      const res = await consolidatedApi.syncAccounts();
      invalidateConsolidated();
      void queryClient.invalidateQueries({ queryKey: queryKeys.consolidatedAccounts });
      showToast(res.message);
    } catch (err: any) {
      showToast(formatApiError(err, t), 'error');
    } finally {
      setSyncing(false);
    }
  };

  return (
    <Drawer
      open={open}
      onClose={() => {
        setEditingAccountId(null);
        onClose();
      }}
      title={t('manageAccounts')}
      maxWidth={680}
      footer={
        <>
          <Button
            variant="secondary"
            leftIcon={<RefreshCw size={14} className={syncing ? 'animate-spin' : ''} />}
            loading={syncing}
            onClick={() => void handleSync()}
          >
            Sync Accounts
          </Button>
          <Button
            variant="primary"
            onClick={() => {
              setEditingAccountId(null);
              onClose();
            }}
          >
            {t('close')}
          </Button>
        </>
      }
    >
      {accountsListQ.isLoading ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} height={48} />
          ))}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {(accountsListQ.data || []).map((acc) => {
            const isEditing = editingAccountId === acc.id;
            return (
              <div key={acc.id} className="mh-card" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>{acc.full_name}</div>
                    {!isEditing && (
                      <div className="type-caption">
                        {acc.gujarati_name || '—'} · {acc.business_stream || '—'}
                      </div>
                    )}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Badge tone={accountTypeTone(acc.root_type)}>{acc.root_type}</Badge>
                    {!isEditing && (
                      <IconButton
                        label={t('edit')}
                        onClick={() => {
                          setEditingAccountId(acc.id);
                          setEditGujaratiName(acc.gujarati_name || '');
                          setEditBusinessStream(acc.business_stream || '');
                        }}
                      >
                        <Edit3 size={14} />
                      </IconButton>
                    )}
                  </div>
                </div>

                {isEditing && (
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                    <div style={{ flex: 1, minWidth: 160 }}>
                      <Input label="Label" value={editGujaratiName} onChange={(e) => setEditGujaratiName(e.target.value)} />
                    </div>
                    <div style={{ flex: 1, minWidth: 160 }}>
                      <Input label="Stream" value={editBusinessStream} onChange={(e) => setEditBusinessStream(e.target.value)} />
                    </div>
                    <Button
                      variant="primary"
                      size="sm"
                      leftIcon={<Save size={14} />}
                      loading={updateAccMut.isPending}
                      onClick={async () => {
                        await updateAccMut.mutateAsync({
                          accountId: acc.id,
                          gujarati_name: editGujaratiName,
                          business_stream: editBusinessStream,
                        });
                        setEditingAccountId(null);
                        showToast(t('save') + ' ✓');
                      }}
                    >
                      {t('save')}
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Drawer>
  );
}
