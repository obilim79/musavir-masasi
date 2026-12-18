import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Building2,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Hourglass,
  Landmark,
  RefreshCw,
  Square,
  Trash2,
  Upload,
  Zap,
} from 'lucide-react';
import { apiJson, downloadFile, fmtTL, type AccountRow, type Firm } from '../api/client';
import type { RouteId } from '../components/Sidebar';

interface KronosPageProps {
  activeFirm: Firm | undefined;
  firms: Firm[];
  period: string;
  initialSubTab?: 'faturalar' | 'banka';
  onSelectFirm: (id: number) => void;
  onNavigate: (route: RouteId) => void;
  onToast: (msg: string) => void;
}

const DOC_TYPES = [
  'e-Fatura Alış',
  'e-Arşiv Alış',
  'e-Fatura Satış',
  'e-Arşiv Satış',
  'e-SMM Alış',
  'e-SMM Satış',
  'UTTS Akaryakıt',
  'İşnet Alış',
  'İşnet Satış',
];

const MONTHS_TR = [
  { val: '01', label: 'Ocak' },
  { val: '02', label: 'Şubat' },
  { val: '03', label: 'Mart' },
  { val: '04', label: 'Nisan' },
  { val: '05', label: 'Mayıs' },
  { val: '06', label: 'Haziran' },
  { val: '07', label: 'Temmuz' },
  { val: '08', label: 'Ağustos' },
  { val: '09', label: 'Eylül' },
  { val: '10', label: 'Ekim' },
  { val: '11', label: 'Kasım' },
  { val: '12', label: 'Aralık' },
];

export const KronosPage: React.FC<KronosPageProps> = ({
  activeFirm,
  firms,
  period,
  initialSubTab = 'faturalar',
  onSelectFirm,
  onNavigate,
  onToast,
}) => {
  const [month, setMonth] = useState(period.split('-')[1] || '09');
  const [year, setYear] = useState(period.split('-')[0] || '2026');
  const [data, setData] = useState<any>(null);
  const [accounts, setAccounts] = useState<AccountRow[]>([]);
  const [activeTab, setActiveTab] = useState<'firmalar' | 'faturalar' | 'ogrenilen' | 'islenmis' | 'banka'>(
    initialSubTab === 'banka' ? 'banka' : 'faturalar'
  );
  const [statusFilter, setStatusFilter] = useState<string>('tumu');
  const [dirFilter, setDirFilter] = useState<'all' | 'alis' | 'satis'>('all');
  const [selectedDocs, setSelectedDocs] = useState<Record<string, boolean>>({
    'e-Fatura Alış': true,
    'e-Arşiv Alış': true,
    'e-Fatura Satış': true,
    'e-Arşiv Satış': true,
    'e-SMM Alış': true,
    'e-SMM Satış': true,
    'UTTS Akaryakıt': true,
    'İşnet Alış': false,
    'İşnet Satış': false,
  });
  const [autoSendLuca, setAutoSendLuca] = useState(true);
  const [catchDownloads, setCatchDownloads] = useState(false);
  const [gibFirst, setGibFirst] = useState(true);
  const [fetching, setFetching] = useState(false);

  // Inline assign modal state
  const [assignInv, setAssignInv] = useState<any>(null);
  const [assignAcc, setAssignAcc] = useState('770.01.002');
  const [assignCounter, setAssignCounter] = useState('320.01.022');
  const [assignBank, setAssignBank] = useState<any>(null);
  const [assignBankAcc, setAssignBankAcc] = useState('770.01.002');

  const [uploadBankName, setUploadBankName] = useState('Ziraat Bankası');
  const [uploadBankCode, setUploadBankCode] = useState('102.01.001');

  const invFileRef = useRef<HTMLInputElement>(null);
  const bankFileRef = useRef<HTMLInputElement>(null);

  const activePeriod = `${year}-${month}`;

  useEffect(() => {
    setActiveTab(initialSubTab === 'banka' ? 'banka' : 'faturalar');
  }, [initialSubTab]);

  const loadOverview = async () => {
    if (!activeFirm) return;
    try {
      const [ov, accRes] = await Promise.all([
        apiJson<any>(`/api/kronos/${activeFirm.id}/overview?period=${activePeriod}`),
        apiJson<any>(`/api/firms/${activeFirm.id}/accounts?period=${activePeriod}`),
      ]);
      setData(ov);
      setAccounts(accRes.accounts || []);
    } catch (e: any) {
      onToast(e.message);
    }
  };

  useEffect(() => {
    loadOverview();
  }, [activeFirm?.id, activePeriod]);

  const handleSimulateFetch = async () => {
    if (!activeFirm) return;
    setFetching(true);
    try {
      const res = await apiJson<any>(`/api/kronos/${activeFirm.id}/invoices/simulate-fetch?period=${activePeriod}`, {
        method: 'POST',
      });
      onToast(
        res.added > 0
          ? `Kronos ${res.added} yeni e-Fatura/UTTS belgesini çekip otomatik eşleştirdi.`
          : 'Bu dönemdeki tüm örnek belgeler zaten listede mevcut.'
      );
      await loadOverview();
    } catch (e: any) {
      onToast(e.message);
    } finally {
      setFetching(false);
    }
  };

  const handleProcessReady = async () => {
    if (!activeFirm) return;
    try {
      const res = await apiJson<any>(`/api/kronos/${activeFirm.id}/invoices/process-ready?period=${activePeriod}`, {
        method: 'POST',
      });
      onToast(`${res.processed} hazır fatura tek tuşla işlenip Luca aktarımına hazırlandı.`);
      await loadOverview();
    } catch (e: any) {
      onToast(e.message);
    }
  };

  const handleUploadInvoiceFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeFirm) return;
    const fd = new FormData();
    fd.append('file', file);
    fd.append('period', activePeriod);
    try {
      const res = await apiJson<any>(`/api/kronos/${activeFirm.id}/invoices/upload`, {
        method: 'POST',
        body: fd,
      });
      onToast(`${res.inserted} yeni fatura dosyadan eklendi ve eşleştirildi.`);
      await loadOverview();
    } catch (err: any) {
      onToast(err.message);
    } finally {
      e.target.value = '';
    }
  };

  const handleUploadBankFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeFirm) return;
    const fd = new FormData();
    fd.append('file', file);
    fd.append('period', activePeriod);
    fd.append('bank_name', uploadBankName);
    fd.append('bank_account_code', uploadBankCode);
    try {
      const res = await apiJson<any>(`/api/kronos/${activeFirm.id}/bank/upload`, {
        method: 'POST',
        body: fd,
      });
      onToast(`${res.imported} banka hareketi eklendi ve virman taraması çalıştırıldı.`);
      await loadOverview();
    } catch (err: any) {
      onToast(err.message);
    } finally {
      e.target.value = '';
    }
  };

  const handleAssignInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignInv) return;
    try {
      await apiJson(`/api/kronos/invoices/${assignInv.id}/assign`, {
        method: 'POST',
        body: JSON.stringify({
          suggested_account: assignAcc,
          counter_account: assignCounter,
          learn_rule: true,
        }),
      });
      setAssignInv(null);
      onToast('Hesap eşleştirildi ve Kronos hafızasına kaydedildi.');
      await loadOverview();
    } catch (err: any) {
      onToast(err.message);
    }
  };

  const handleAssignBank = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignBank) return;
    try {
      await apiJson(`/api/kronos/bank/${assignBank.id}/assign`, {
        method: 'POST',
        body: JSON.stringify({ matched_account: assignBankAcc }),
      });
      setAssignBank(null);
      onToast('Banka hareketi hesaba bağlandı.');
      await loadOverview();
    } catch (err: any) {
      onToast(err.message);
    }
  };

  const handleRematchBank = async () => {
    if (!activeFirm) return;
    await apiJson(`/api/kronos/${activeFirm.id}/bank/rematch?period=${activePeriod}`, { method: 'POST' });
    await loadOverview();
    onToast('Çoklu banka ekstreleri arasında virman & cari taraması yenilendi.');
  };

  const invoices = (data?.invoices || []).filter((inv: any) => {
    if (activeTab === 'islenmis' && inv.status !== 'kaydedildi') return false;
    if (activeTab === 'faturalar' && statusFilter !== 'tumu' && inv.status !== statusFilter) return false;
    if (dirFilter !== 'all' && inv.direction !== dirFilter) return false;
    return true;
  });

  const monthName = MONTHS_TR.find((m) => m.val === month)?.label || 'Eylül';

  return (
    <div className="page-stack">
      {/* Top Hero Banner + 4 KPI Cards (exact match to kronos-koyu.webp) */}
      <div className="kronos-hero">
        <div className="kronos-banner">
          <img src="/kronos-mascot.jpg" alt="Kronos" className="kronos-avatar" />
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <h1 style={{ margin: 0, fontSize: 19, fontWeight: 800 }}>Kronos</h1>
              <span className="pill pill-purple">Muhasebe Ajanı</span>
            </div>
            <div style={{ fontSize: 13.5, fontWeight: 500, marginBottom: 6 }}>
              {activeTab === 'banka'
                ? 'Virmanları ben eşleştirdim. Emin olmadığım satırları senin onayına bıraktım.'
                : 'Merhaba! Dönemi seç, "çek"e bas veya XML/Excel bırak; faturaları ben toplar, eşleştiririm.'}
            </div>
            <div className="helper-note">
              Firma: <strong>{activeFirm?.name}</strong> · Hesap planı: {data?.account_count ?? 0} hesap ({data?.sub_account_count ?? 0} alt hesap) · Dönem: {monthName} {year}
            </div>
          </div>
        </div>

        <div className="kpi-grid-2">
          <div className="kpi-card">
            <div className="kpi-label"><Building2 size={14} className="text-cyan" /> Luca firmaları</div>
            <div className="kpi-value">{data?.kpis?.luca_firms ?? firms.length}</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label"><FileText size={14} className="text-purple" /> Bu dönem fatura</div>
            <div className="kpi-value">{data?.kpis?.period_invoices ?? 0}</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label"><Hourglass size={14} className="text-amber" /> Hesap bekleyen</div>
            <div className="kpi-value text-amber">{data?.kpis?.pending_account ?? 0}</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label"><CheckCircle2 size={14} className="text-green" /> Fişe / kayda hazır</div>
            <div className="kpi-value text-green">{data?.kpis?.ready_or_saved ?? 0}</div>
          </div>
        </div>
      </div>

      {/* Control Bar */}
      <div className="card card-compact" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="toolbar-row">
          <span className="helper-note">
            Firma: <strong>{activeFirm?.name}</strong> · VKN: <span className="mono">{activeFirm?.vkn || '—'}</span> · Hesap planı hafızada: {data?.account_count ?? 0} hesap
          </span>
          <div className="spacer" />
          <button className="btn btn-sm" onClick={() => onNavigate('firma-merkezi')}>
            <FileSpreadsheet size={13} /> Hesap planını aç
          </button>
        </div>

        <div className="toolbar-row">
          <span style={{ fontSize: 12.5, fontWeight: 600 }}>Dönem:</span>
          <select className="select" value={month} onChange={(e) => setMonth(e.target.value)}>
            {MONTHS_TR.map((m) => (
              <option key={m.val} value={m.val}>{m.label}</option>
            ))}
          </select>
          <select className="select mono" value={year} onChange={(e) => setYear(e.target.value)}>
            <option value="2026">2026</option>
            <option value="2025">2025</option>
          </select>

          <button className="btn btn-green" onClick={handleSimulateFetch} disabled={fetching}>
            <Download size={14} /> {activeFirm?.short_name?.slice(0, 18)} · çek
          </button>
          <button className="btn btn-primary" onClick={handleProcessReady}>
            <Zap size={14} /> Tek tuşla işle
          </button>
          <button className="btn btn-danger btn-sm" onClick={() => onToast('Aktif işlem bulunmuyor.')}>
            <Square size={12} /> Durdur
          </button>

          <input
            ref={invFileRef}
            type="file"
            accept=".xml,.xlsx,.csv"
            style={{ display: 'none' }}
            onChange={handleUploadInvoiceFile}
          />
          <button className="btn" onClick={() => invFileRef.current?.click()}>
            <Upload size={14} /> Dosya ekle (XML/Excel)
          </button>

          <div className="spacer" />

          <button
            className="btn btn-green"
            onClick={() =>
              activeFirm &&
              downloadFile(
                activeTab === 'banka'
                  ? `/api/kronos/${activeFirm.id}/bank/export-luca?period=${activePeriod}`
                  : `/api/kronos/${activeFirm.id}/invoices/export-luca?period=${activePeriod}`,
                activeTab === 'banka'
                  ? `banka_ekstre_${activePeriod}_luca.xlsx`
                  : `kronos_faturalar_${activePeriod}_luca.xlsx`
              )
            }
          >
            <FileSpreadsheet size={14} /> Luca Fiş Excel&apos;i
          </button>
        </div>

        {/* Document Type Checkboxes */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 14px', paddingTop: 4, borderTop: '1px solid var(--border)' }}>
          {DOC_TYPES.map((dt) => (
            <label key={dt} className="checkbox-label">
              <input
                type="checkbox"
                checked={!!selectedDocs[dt]}
                onChange={(e) => setSelectedDocs({ ...selectedDocs, [dt]: e.target.checked })}
              />
              {dt}
            </label>
          ))}
        </div>

        <div className="toolbar-row" style={{ paddingTop: 4, borderTop: '1px solid var(--border)' }}>
          <label className="checkbox-label">
            <input type="checkbox" checked={gibFirst} onChange={(e) => setGibFirst(e.target.checked)} />
            Önce GİB&apos;den Getir
          </label>
          <label className="checkbox-label">
            <input type="checkbox" checked={autoSendLuca} onChange={(e) => setAutoSendLuca(e.target.checked)} />
            Hazırları Luca&apos;ya otomatik aktar
          </label>
          <label className="checkbox-label">
            <input type="checkbox" checked={catchDownloads} onChange={(e) => setCatchDownloads(e.target.checked)} />
            Tarayıcıda indirdiklerimi de yakala
          </label>
          <div className="spacer" />
          <span className="helper-note">
            Eşleşen faturalar tek tuşla fişlenir; yalnızca hesabı belli olmayanlar onayınıza sunulur.
          </span>
        </div>
      </div>

      {/* Bottom Tabbed Workspace */}
      <div className="card">
        <div className="toolbar-row" style={{ marginBottom: 12 }}>
          <div className="tabs-bar">
            <button className={`tab-btn ${activeTab === 'firmalar' ? 'active' : ''}`} onClick={() => setActiveTab('firmalar')}>
              Luca Firmaları ({firms.length})
            </button>
            <button className={`tab-btn ${activeTab === 'faturalar' ? 'active' : ''}`} onClick={() => setActiveTab('faturalar')}>
              Faturalar ({data?.kpis?.period_invoices ?? 0})
            </button>
            <button className={`tab-btn ${activeTab === 'ogrenilen' ? 'active' : ''}`} onClick={() => setActiveTab('ogrenilen')}>
              Öğrenilen Eşleşmeler ({data?.learned_rules?.length ?? 0})
            </button>
            <button className={`tab-btn ${activeTab === 'islenmis' ? 'active' : ''}`} onClick={() => setActiveTab('islenmis')}>
              İşlenmiş Faturalar ({data?.kpis?.saved_only ?? 0})
            </button>
            <button className={`tab-btn ${activeTab === 'banka' ? 'active' : ''}`} onClick={() => setActiveTab('banka')}>
              <Landmark size={13} style={{ verticalAlign: '-2px', marginRight: 5 }} />
              Banka Ekstresi &amp; Virman ({data?.bank_summary?.total ?? 0})
            </button>
          </div>
        </div>

        {/* TAB: FATURALAR & İŞLENMİŞ FATURALAR */}
        {(activeTab === 'faturalar' || activeTab === 'islenmis') && (
          <>
            <div className="toolbar-row" style={{ marginBottom: 10 }}>
              {activeTab === 'faturalar' && (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {[
                    { k: 'tumu', label: 'Tümü' },
                    { k: 'bekliyor', label: 'Onay bekliyor' },
                    { k: 'hazir', label: 'Hazır' },
                    { k: 'kaydedildi', label: 'Kaydedildi' },
                  ].map((f) => (
                    <button
                      key={f.k}
                      className={`filter-pill ${statusFilter === f.k ? 'active' : ''}`}
                      onClick={() => setStatusFilter(f.k)}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              )}
              <div className="spacer" />
              <div style={{ display: 'flex', gap: 6 }}>
                {[
                  { k: 'all' as const, label: 'Alış + Satış' },
                  { k: 'alis' as const, label: 'Yalnız alış' },
                  { k: 'satis' as const, label: 'Yalnız satış' },
                ].map((d) => (
                  <button
                    key={d.k}
                    className={`filter-pill ${dirFilter === d.k ? 'active' : ''}`}
                    onClick={() => setDirFilter(d.k)}
                  >
                    {d.label}
                  </button>
                ))}
                <button className="btn btn-sm btn-primary" onClick={loadOverview}>
                  <RefreshCw size={12} /> Durumu yenile
                </button>
              </div>
            </div>

            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Tarih</th>
                    <th>Belge No</th>
                    <th>Cari Ünvan / VKN</th>
                    <th>Tür</th>
                    <th>Önerilen Hesap</th>
                    <th>Durum</th>
                    <th className="num-col">Tutar (TL)</th>
                    <th className="center-col">İşlem</th>
                  </tr>
                </thead>
                <tbody>
                  {invoices.map((inv: any) => (
                    <tr key={inv.id}>
                      <td className="mono">{inv.date}</td>
                      <td className="mono" style={{ fontWeight: 600 }}>{inv.doc_no}</td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{inv.counterparty}</div>
                        <div className="helper-note">
                          <span className="mono">{inv.vkn}</span> · {inv.match_reason}
                        </div>
                      </td>
                      <td>
                        <span className={`pill ${inv.direction === 'satis' ? 'pill-purple' : 'pill-slate'}`}>
                          {inv.doc_type}
                        </span>
                      </td>
                      <td className="mono">
                        {inv.suggested_account ? (
                          <div>
                            <div style={{ fontWeight: 600 }}>{inv.suggested_account}</div>
                            <div className="helper-note" style={{ fontSize: 10.5 }}>Cari: {inv.counter_account || '—'}</div>
                          </div>
                        ) : (
                          <span className="text-amber">Hesap seçin</span>
                        )}
                      </td>
                      <td>
                        {inv.status === 'bekliyor' && <span className="pill pill-amber">Bekliyor</span>}
                        {inv.status === 'hazir' && <span className="pill pill-green">Hazır</span>}
                        {inv.status === 'kaydedildi' && <span className="pill pill-blue">Kaydedildi</span>}
                      </td>
                      <td className="num-col" style={{ fontWeight: 600 }}>{fmtTL(inv.total_amount)}</td>
                      <td className="center-col">
                        <button
                          className="btn btn-sm"
                          onClick={() => {
                            setAssignInv(inv);
                            setAssignAcc(inv.suggested_account || (inv.direction === 'satis' ? '600.01.001' : '770.01.002'));
                            setAssignCounter(inv.counter_account || (inv.direction === 'satis' ? '120.01.001' : '320.01.022'));
                          }}
                        >
                          Seç
                        </button>
                      </td>
                    </tr>
                  ))}
                  {invoices.length === 0 && (
                    <tr>
                      <td colSpan={8} className="center-col helper-note" style={{ padding: 28 }}>
                        Bu filtrede fatura bulunamadı. &ldquo;Çek&rdquo; veya &ldquo;Dosya ekle (XML/Excel)&rdquo; ile fatura yükleyebilirsiniz.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* TAB: BANKA EKSTRESİ & VİRMAN */}
        {activeTab === 'banka' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="toolbar-row">
              <span className="pill pill-green">{data?.bank_summary?.matched ?? 0} satır eşleşti</span>
              <span className="pill pill-purple">⇄ {data?.bank_summary?.virman_pairs ?? 0} virman çözüldü</span>
              <span className="pill pill-amber">{data?.bank_summary?.unmatched ?? 0} satırı siz seçersiniz</span>
              <div className="spacer" />
              <select className="select" value={uploadBankName} onChange={(e) => setUploadBankName(e.target.value)}>
                <option>Ziraat Bankası</option>
                <option>İş Bankası</option>
                <option>Garanti BBVA</option>
                <option>Yapı Kredi</option>
              </select>
              <input
                className="input mono"
                style={{ width: 110 }}
                value={uploadBankCode}
                onChange={(e) => setUploadBankCode(e.target.value)}
                title="Banka 102 hesap kodu"
              />
              <input ref={bankFileRef} type="file" accept=".xlsx,.csv" style={{ display: 'none' }} onChange={handleUploadBankFile} />
              <button className="btn btn-primary btn-sm" onClick={() => bankFileRef.current?.click()}>
                <Upload size={13} /> Ekstre Yükle (Excel/CSV)
              </button>
              <button className="btn btn-sm" onClick={handleRematchBank}>
                <ArrowLeftRight size={13} /> Virmanları Tara
              </button>
            </div>

            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Tarih</th>
                    <th>Banka / 102 Hesabı</th>
                    <th>Açıklama</th>
                    <th>Karşı Hesap</th>
                    <th>Durum</th>
                    <th className="num-col">Tutar (TL)</th>
                    <th>İşlem</th>
                  </tr>
                </thead>
                <tbody>
                  {(data?.bank_transactions || []).map((tx: any) => (
                    <tr key={tx.id} className={tx.match_status === 'virman' ? 'row-virman' : ''}>
                      <td className="mono">{tx.date}</td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{tx.bank_name}</div>
                        <div className="mono helper-note">{tx.bank_account_code}</div>
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{tx.description}</div>
                        <div className="helper-note">{tx.note}</div>
                      </td>
                      <td className="mono">
                        {tx.match_status === 'virman' ? (
                          <span className="text-purple" style={{ fontWeight: 700 }}>
                            {tx.bank_account_code.slice(0, 6)} ⇄ {tx.matched_account.slice(0, 6)}
                          </span>
                        ) : tx.matched_account ? (
                          <div>
                            <div style={{ fontWeight: 600 }}>{tx.matched_account}</div>
                            <div className="helper-note">{tx.matched_account_name}</div>
                          </div>
                        ) : (
                          <span className="text-amber">Hesap seçin</span>
                        )}
                      </td>
                      <td>
                        {tx.match_status === 'virman' && <span className="pill pill-purple">⇄ Virman</span>}
                        {tx.match_status === 'matched' && <span className="pill pill-green">Eşleşti</span>}
                        {tx.match_status === 'unmatched' && <span className="pill pill-amber">Bekliyor</span>}
                      </td>
                      <td className={`num-col ${tx.amount >= 0 ? 'text-green' : 'text-red'}`} style={{ fontWeight: 600 }}>
                        {tx.amount >= 0 ? '+' : '−'}{fmtTL(Math.abs(tx.amount))}
                      </td>
                      <td>
                        <button
                          className="btn btn-sm"
                          onClick={() => {
                            setAssignBank(tx);
                            setAssignBankAcc(tx.matched_account || (tx.amount > 0 ? '120.01.001' : '320.01.014'));
                          }}
                        >
                          Hesap Seç
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB: ÖĞRENİLEN EŞLEŞMELER */}
        {activeTab === 'ogrenilen' && (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Eşleşme Anahtarı</th>
                  <th>Tip</th>
                  <th>Yön</th>
                  <th>Hedef Hesap</th>
                  <th>Cari Hesap</th>
                  <th className="num-col">Kullanım</th>
                  <th>Sil</th>
                </tr>
              </thead>
              <tbody>
                {(data?.learned_rules || []).map((r: any) => (
                  <tr key={r.id}>
                    <td className="mono" style={{ fontWeight: 700 }}>{r.match_key}</td>
                    <td><span className="pill pill-slate">{r.match_type.toUpperCase()}</span></td>
                    <td><span className={`pill ${r.direction === 'satis' ? 'pill-purple' : 'pill-green'}`}>{r.direction === 'satis' ? 'Satış' : 'Alış'}</span></td>
                    <td className="mono">{r.account_code} · {r.account_name}</td>
                    <td className="mono">{r.counter_account || '—'}</td>
                    <td className="num-col">{r.usage_count}x</td>
                    <td>
                      <button
                        className="btn btn-sm btn-danger"
                        onClick={async () => {
                          await apiJson(`/api/kronos/rules/${r.id}`, { method: 'DELETE' });
                          await loadOverview();
                          onToast('Öğrenilen eşleşme silindi.');
                        }}
                      >
                        <Trash2 size={12} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* TAB: LUCA FİRMALARI */}
        {activeTab === 'firmalar' && (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Firma Ünvanı</th>
                  <th>VKN / TCKN</th>
                  <th>Vergi Dairesi</th>
                  <th className="num-col">Hesap Sayısı</th>
                  <th>İşlem</th>
                </tr>
              </thead>
              <tbody>
                {firms.map((f) => (
                  <tr key={f.id} className={f.id === activeFirm?.id ? 'row-virman' : ''}>
                    <td style={{ fontWeight: 600 }}>{f.name}</td>
                    <td className="mono">{f.vkn}</td>
                    <td>{f.tax_office}</td>
                    <td className="num-col">{f.account_count ?? 0}</td>
                    <td>
                      <button className="btn btn-sm btn-primary" onClick={() => onSelectFirm(f.id)}>
                        {f.id === activeFirm?.id ? 'Seçili' : 'Aktif Yap'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Invoice Assign Modal */}
      {assignInv && (
        <div className="modal-backdrop" onClick={() => setAssignInv(null)}>
          <form className="modal-card" onClick={(e) => e.stopPropagation()} onSubmit={handleAssignInvoice}>
            <h2 style={{ margin: '0 0 6px', fontSize: 16 }}>Fatura Hesap Eşleştirme</h2>
            <div className="helper-note" style={{ marginBottom: 14 }}>
              <strong>{assignInv.counterparty}</strong> · {assignInv.doc_no} · {fmtTL(assignInv.total_amount, true)}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div>
                <label className="helper-note">Gider / Mal / Gelir Hesabı</label>
                <select className="select mono" style={{ width: '100%' }} value={assignAcc} onChange={(e) => setAssignAcc(e.target.value)}>
                  {accounts.map((a) => (
                    <option key={a.code} value={a.code}>{a.code} — {a.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="helper-note">Karşı Cari Hesap (120 / 320)</label>
                <select className="select mono" style={{ width: '100%' }} value={assignCounter} onChange={(e) => setAssignCounter(e.target.value)}>
                  {accounts.filter((a) => a.code.startsWith('120') || a.code.startsWith('320') || a.code.startsWith('100') || a.code.startsWith('102')).map((a) => (
                    <option key={a.code} value={a.code}>{a.code} — {a.name}</option>
                  ))}
                </select>
              </div>
              <div className="alert-banner alert-purple">
                Bu seçim VKN ({assignInv.vkn}) için Kronos hafızasına kaydedilir; sonraki aylarda otomatik eşleşir.
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
              <button type="button" className="btn" onClick={() => setAssignInv(null)}>İptal</button>
              <button type="submit" className="btn btn-primary">Eşleştir &amp; Öğret</button>
            </div>
          </form>
        </div>
      )}

      {/* Bank Assign Modal */}
      {assignBank && (
        <div className="modal-backdrop" onClick={() => setAssignBank(null)}>
          <form className="modal-card" onClick={(e) => e.stopPropagation()} onSubmit={handleAssignBank}>
            <h2 style={{ margin: '0 0 6px', fontSize: 16 }}>Banka Hareketi Karşı Hesap Seçimi</h2>
            <div className="helper-note" style={{ marginBottom: 14 }}>
              <strong>{assignBank.description}</strong> · {fmtTL(Math.abs(assignBank.amount), true)}
            </div>
            <div>
              <label className="helper-note">Karşı Hesap (Tek Düzen)</label>
              <select className="select mono" style={{ width: '100%' }} value={assignBankAcc} onChange={(e) => setAssignBankAcc(e.target.value)}>
                {accounts.map((a) => (
                  <option key={a.code} value={a.code}>{a.code} — {a.name}</option>
                ))}
              </select>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
              <button type="button" className="btn" onClick={() => setAssignBank(null)}>İptal</button>
              <button type="submit" className="btn btn-primary">Hesaba Bağla</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
