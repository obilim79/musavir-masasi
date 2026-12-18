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
  Square,
  Trash2,
  Upload,
  Zap,
} from 'lucide-react';
import { bankTxsToLucaVouchers, invoicesToLucaVouchers } from '../engines/accounting';
import { exportLucaVoucherExcel, parseBankStatementFile, parseInvoiceFile } from '../engines/files';
import { fmtTL } from '../engines/format';
import { useAppStore } from '../store/AppContext';
import type { BankTransaction, Firm, KronosInvoice } from '../store/types';
import type { RouteId } from '../components/Sidebar';

interface KronosPageProps {
  activeFirm: Firm | undefined;
  period: string;
  initialSubTab?: 'faturalar' | 'banka';
  onSelectFirm: (id: number) => void;
  onNavigate: (route: RouteId) => void;
  onToast: (msg: string) => void;
}

const DOC_TYPES = [
  'e-Fatura Alış', 'e-Arşiv Alış', 'e-Fatura Satış', 'e-Arşiv Satış',
  'e-SMM Alış', 'e-SMM Satış', 'UTTS Akaryakıt', 'İşnet Alış', 'İşnet Satış',
];

const MONTHS_TR = [
  { val: '01', label: 'Ocak' }, { val: '02', label: 'Şubat' }, { val: '03', label: 'Mart' },
  { val: '04', label: 'Nisan' }, { val: '05', label: 'Mayıs' }, { val: '06', label: 'Haziran' },
  { val: '07', label: 'Temmuz' }, { val: '08', label: 'Ağustos' }, { val: '09', label: 'Eylül' },
  { val: '10', label: 'Ekim' }, { val: '11', label: 'Kasım' }, { val: '12', label: 'Aralık' },
];

export const KronosPage: React.FC<KronosPageProps> = ({
  activeFirm,
  period,
  initialSubTab = 'faturalar',
  onSelectFirm,
  onNavigate,
  onToast,
}) => {
  const {
    state,
    getFirmAccounts,
    importInvoices,
    simulateKronosFetch,
    assignInvoice,
    processReadyInvoices,
    deleteLearnedRule,
    importBankTransactions,
    rematchBankTransactions,
    assignBankTransaction,
  } = useAppStore();

  const [month, setMonth] = useState(period.split('-')[1] || '09');
  const [year, setYear] = useState(period.split('-')[0] || '2026');
  const [activeTab, setActiveTab] = useState<'firmalar' | 'faturalar' | 'ogrenilen' | 'islenmis' | 'banka'>(
    initialSubTab === 'banka' ? 'banka' : 'faturalar'
  );
  const [statusFilter, setStatusFilter] = useState('tumu');
  const [dirFilter, setDirFilter] = useState<'all' | 'alis' | 'satis'>('all');
  const [selectedDocs, setSelectedDocs] = useState<Record<string, boolean>>({
    'e-Fatura Alış': true, 'e-Arşiv Alış': true, 'e-Fatura Satış': true, 'e-Arşiv Satış': true,
    'e-SMM Alış': true, 'e-SMM Satış': true, 'UTTS Akaryakıt': true, 'İşnet Alış': false, 'İşnet Satış': false,
  });
  const [autoSendLuca, setAutoSendLuca] = useState(true);
  const [gibFirst, setGibFirst] = useState(true);

  const [assignInv, setAssignInv] = useState<KronosInvoice | null>(null);
  const [assignAcc, setAssignAcc] = useState('770.01.002');
  const [assignCounter, setAssignCounter] = useState('320.01.022');
  const [assignBank, setAssignBank] = useState<BankTransaction | null>(null);
  const [assignBankAcc, setAssignBankAcc] = useState('770.01.002');
  const [uploadBankName, setUploadBankName] = useState('Ziraat Bankası');
  const [uploadBankCode, setUploadBankCode] = useState('102.01.001');

  const invFileRef = useRef<HTMLInputElement>(null);
  const bankFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setActiveTab(initialSubTab === 'banka' ? 'banka' : 'faturalar');
  }, [initialSubTab]);

  const activePeriod = `${year}-${month}`;
  const accounts = activeFirm ? getFirmAccounts(activeFirm.id, activePeriod) : [];
  const allFirmInvs = state.invoices.filter((i) => i.firm_id === activeFirm?.id && i.period === activePeriod);
  const rules = state.learnedRules.filter((r) => r.firm_id === activeFirm?.id);
  const bankTxs = state.bankTransactions.filter((b) => b.firm_id === activeFirm?.id && b.period === activePeriod);

  const pendingCnt = allFirmInvs.filter((i) => i.status === 'bekliyor').length;
  const readyOrSavedCnt = allFirmInvs.filter((i) => i.status === 'hazir' || i.status === 'kaydedildi').length;
  const savedOnlyCnt = allFirmInvs.filter((i) => i.status === 'kaydedildi').length;

  const bankMatched = bankTxs.filter((b) => b.match_status === 'matched' || b.match_status === 'saved').length;
  const bankVirmanPairs = new Set(
    bankTxs.filter((b) => b.match_status === 'virman' && b.virman_pair_id).map((b) => [b.id, b.virman_pair_id!].sort((a, c) => a - c).join('-'))
  ).size;
  const bankUnmatched = bankTxs.filter((b) => b.match_status === 'unmatched').length;

  const filteredInvs = allFirmInvs.filter((inv) => {
    if (activeTab === 'islenmis' && inv.status !== 'kaydedildi') return false;
    if (activeTab === 'faturalar' && statusFilter !== 'tumu' && inv.status !== statusFilter) return false;
    if (dirFilter !== 'all' && inv.direction !== dirFilter) return false;
    return true;
  });

  const handleUploadInv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeFirm) return;
    try {
      const parsed = await parseInvoiceFile(file, activeFirm.vkn);
      const count = importInvoices(activeFirm.id, activePeriod, parsed);
      onToast(`${count} yeni fatura dosyadan okundu ve otomatik eşleştirildi.`);
    } catch (err: any) {
      onToast(`Hata: ${err.message}`);
    } finally {
      e.target.value = '';
    }
  };

  const handleUploadBank = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeFirm) return;
    try {
      const rows = await parseBankStatementFile(file, uploadBankName, uploadBankCode);
      const count = importBankTransactions(activeFirm.id, activePeriod, rows);
      onToast(`${count} banka hareketi eklendi ve virman taraması tamamlandı.`);
    } catch (err: any) {
      onToast(`Hata: ${err.message}`);
    } finally {
      e.target.value = '';
    }
  };

  const handleExportLuca = () => {
    if (!activeFirm) return;
    if (activeTab === 'banka') {
      const v = bankTxsToLucaVouchers(bankTxs);
      exportLucaVoucherExcel(activeFirm.name, v, `banka_ekstre_${activePeriod}_luca.xlsx`);
      onToast(`${v.length} banka fişi Luca Excel'i olarak indirildi.`);
    } else {
      const v = invoicesToLucaVouchers(allFirmInvs);
      exportLucaVoucherExcel(activeFirm.name, v, `kronos_faturalar_${activePeriod}_luca.xlsx`);
      onToast(`${v.length} fatura fişi Luca Excel'i olarak indirildi.`);
    }
  };

  const monthName = MONTHS_TR.find((m) => m.val === month)?.label || 'Eylül';

  return (
    <div className="page-stack">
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
              Firma: <strong>{activeFirm?.name}</strong> · Hesap planı: {accounts.length} hesap · Dönem: {monthName} {year}
            </div>
          </div>
        </div>

        <div className="kpi-grid-2">
          <div className="kpi-card">
            <div className="kpi-label"><Building2 size={14} className="text-cyan" /> Luca firmaları</div>
            <div className="kpi-value">{state.firms.length}</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label"><FileText size={14} className="text-purple" /> Bu dönem fatura</div>
            <div className="kpi-value">{allFirmInvs.length}</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label"><Hourglass size={14} className="text-amber" /> Hesap bekleyen</div>
            <div className="kpi-value text-amber">{pendingCnt}</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label"><CheckCircle2 size={14} className="text-green" /> Fişe / kayda hazır</div>
            <div className="kpi-value text-green">{readyOrSavedCnt}</div>
          </div>
        </div>
      </div>

      <div className="card card-compact" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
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

          <button
            className="btn btn-green"
            onClick={() => {
              if (!activeFirm) return;
              const added = simulateKronosFetch(activeFirm.id, activePeriod);
              onToast(added > 0 ? `Kronos ${added} yeni belgeyi çekip otomatik eşleştirdi.` : 'Bu dönemin örnek belgeleri zaten listede.');
            }}
          >
            <Download size={14} /> {activeFirm?.short_name?.slice(0, 18)} · çek
          </button>
          <button
            className="btn btn-primary"
            onClick={() => {
              if (!activeFirm) return;
              const cnt = processReadyInvoices(activeFirm.id, activePeriod);
              onToast(`${cnt} hazır fatura tek tuşla fişlendi.`);
            }}
          >
            <Zap size={14} /> Tek tuşla işle
          </button>
          <button className="btn btn-danger btn-sm" onClick={() => onToast('Bekleyen arka plan işlemi yok.')}>
            <Square size={12} /> Durdur
          </button>

          <input ref={invFileRef} type="file" accept=".xml,.xlsx,.xls,.csv" style={{ display: 'none' }} onChange={handleUploadInv} />
          <button className="btn" onClick={() => invFileRef.current?.click()}>
            <Upload size={14} /> Dosya ekle (XML/Excel)
          </button>

          <div className="spacer" />
          <button className="btn btn-sm" onClick={() => onNavigate('firma-merkezi')}>
            <FileSpreadsheet size={13} /> Hesap planı
          </button>
          <button className="btn btn-green" onClick={handleExportLuca}>
            <FileSpreadsheet size={14} /> Luca Fiş Excel&apos;i
          </button>
        </div>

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
          <div className="spacer" />
          <span className="helper-note">Eşleşen faturalar tek tuşla fişlenir; yalnızca hesabı belli olmayanlar onayınıza sunulur.</span>
        </div>
      </div>

      <div className="card">
        <div className="tabs-bar" style={{ marginBottom: 12 }}>
          <button className={`tab-btn ${activeTab === 'firmalar' ? 'active' : ''}`} onClick={() => setActiveTab('firmalar')}>
            Luca Firmaları ({state.firms.length})
          </button>
          <button className={`tab-btn ${activeTab === 'faturalar' ? 'active' : ''}`} onClick={() => setActiveTab('faturalar')}>
            Faturalar ({allFirmInvs.length})
          </button>
          <button className={`tab-btn ${activeTab === 'ogrenilen' ? 'active' : ''}`} onClick={() => setActiveTab('ogrenilen')}>
            Öğrenilen Eşleşmeler ({rules.length})
          </button>
          <button className={`tab-btn ${activeTab === 'islenmis' ? 'active' : ''}`} onClick={() => setActiveTab('islenmis')}>
            İşlenmiş Faturalar ({savedOnlyCnt})
          </button>
          <button className={`tab-btn ${activeTab === 'banka' ? 'active' : ''}`} onClick={() => setActiveTab('banka')}>
            <Landmark size={13} style={{ verticalAlign: '-2px', marginRight: 5 }} />
            Banka Ekstresi &amp; Virman ({bankTxs.length})
          </button>
        </div>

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
                    <button key={f.k} className={`filter-pill ${statusFilter === f.k ? 'active' : ''}`} onClick={() => setStatusFilter(f.k)}>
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
                  <button key={d.k} className={`filter-pill ${dirFilter === d.k ? 'active' : ''}`} onClick={() => setDirFilter(d.k)}>
                    {d.label}
                  </button>
                ))}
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
                  {filteredInvs.map((inv) => (
                    <tr key={inv.id}>
                      <td className="mono">{inv.date}</td>
                      <td className="mono" style={{ fontWeight: 600 }}>{inv.doc_no}</td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{inv.counterparty}</div>
                        <div className="helper-note">
                          <span className="mono">{inv.vkn}</span> · {inv.match_reason}
                        </div>
                      </td>
                      <td><span className={`pill ${inv.direction === 'satis' ? 'pill-purple' : 'pill-slate'}`}>{inv.doc_type}</span></td>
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
                  {filteredInvs.length === 0 && (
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

        {activeTab === 'banka' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="toolbar-row">
              <span className="pill pill-green">{bankMatched} satır eşleşti</span>
              <span className="pill pill-purple">⇄ {bankVirmanPairs} virman çözüldü</span>
              <span className="pill pill-amber">{bankUnmatched} satırı siz seçersiniz</span>
              <div className="spacer" />
              <select className="select" value={uploadBankName} onChange={(e) => setUploadBankName(e.target.value)}>
                <option>Ziraat Bankası</option>
                <option>İş Bankası</option>
                <option>Garanti BBVA</option>
                <option>Yapı Kredi</option>
              </select>
              <input className="input mono" style={{ width: 110 }} value={uploadBankCode} onChange={(e) => setUploadBankCode(e.target.value)} />
              <input ref={bankFileRef} type="file" accept=".xlsx,.xls,.csv" style={{ display: 'none' }} onChange={handleUploadBank} />
              <button className="btn btn-primary btn-sm" onClick={() => bankFileRef.current?.click()}>
                <Upload size={13} /> Ekstre Yükle (Excel/CSV)
              </button>
              <button
                className="btn btn-sm"
                onClick={() => {
                  if (!activeFirm) return;
                  rematchBankTransactions(activeFirm.id, activePeriod);
                  onToast('Çoklu banka ekstreleri arasında virman & cari taraması yenilendi.');
                }}
              >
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
                    <th className="center-col">İşlem</th>
                  </tr>
                </thead>
                <tbody>
                  {bankTxs.map((tx) => (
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
                      <td className="center-col">
                        <button
                          className="btn btn-sm"
                          onClick={() => {
                            setAssignBank(tx);
                            setAssignBankAcc(tx.matched_account || (tx.amount > 0 ? '120.01.001' : '320.01.014'));
                          }}
                        >
                          Seç
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === 'ogrenilen' && (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Anahtar</th>
                  <th>Tip</th>
                  <th>Yön</th>
                  <th>Hedef Hesap</th>
                  <th>Cari Hesap</th>
                  <th className="num-col">Kullanım</th>
                  <th>Sil</th>
                </tr>
              </thead>
              <tbody>
                {rules.map((r) => (
                  <tr key={r.id}>
                    <td className="mono" style={{ fontWeight: 700 }}>{r.match_key}</td>
                    <td><span className="pill pill-slate">{r.match_type.toUpperCase()}</span></td>
                    <td><span className={`pill ${r.direction === 'satis' ? 'pill-purple' : 'pill-green'}`}>{r.direction === 'satis' ? 'Satış' : 'Alış'}</span></td>
                    <td className="mono">{r.account_code} · {r.account_name}</td>
                    <td className="mono">{r.counter_account || '—'}</td>
                    <td className="num-col">{r.usage_count}x</td>
                    <td>
                      <button className="btn btn-sm btn-danger" onClick={() => { deleteLearnedRule(r.id); onToast('Eşleşme kuralı silindi.'); }}>
                        <Trash2 size={12} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {activeTab === 'firmalar' && (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Firma Ünvanı</th>
                  <th>VKN / TCKN</th>
                  <th>Vergi Dairesi</th>
                  <th className="num-col">Hesap</th>
                  <th>İşlem</th>
                </tr>
              </thead>
              <tbody>
                {state.firms.map((f) => (
                  <tr key={f.id} className={f.id === activeFirm?.id ? 'row-virman' : ''}>
                    <td style={{ fontWeight: 600 }}>{f.name}</td>
                    <td className="mono">{f.vkn}</td>
                    <td>{f.tax_office}</td>
                    <td className="num-col">{state.accounts.filter((a) => a.firm_id === f.id).length}</td>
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

      {assignInv && (
        <div className="modal-backdrop" onClick={() => setAssignInv(null)}>
          <form
            className="modal-card"
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              assignInvoice(assignInv.id, assignAcc, assignCounter, true);
              setAssignInv(null);
              onToast('Hesap eşleştirildi ve Kronos hafızasına kaydedildi.');
            }}
          >
            <h2 style={{ margin: '0 0 6px', fontSize: 16 }}>Fatura Hesap Eşleştirme</h2>
            <div className="helper-note" style={{ marginBottom: 14 }}>
              <strong>{assignInv.counterparty}</strong> · {assignInv.doc_no} · {fmtTL(assignInv.total_amount, true)}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div>
                <label className="helper-note">Gider / Mal / Gelir Hesabı</label>
                <select className="select mono" style={{ width: '100%' }} value={assignAcc} onChange={(e) => setAssignAcc(e.target.value)}>
                  {accounts.map((a) => <option key={a.code} value={a.code}>{a.code} — {a.name}</option>)}
                </select>
              </div>
              <div>
                <label className="helper-note">Karşı Cari Hesap (120 / 320)</label>
                <select className="select mono" style={{ width: '100%' }} value={assignCounter} onChange={(e) => setAssignCounter(e.target.value)}>
                  {accounts.filter((a) => ['120', '320', '100', '102'].some((p) => a.code.startsWith(p))).map((a) => (
                    <option key={a.code} value={a.code}>{a.code} — {a.name}</option>
                  ))}
                </select>
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
              <button type="button" className="btn" onClick={() => setAssignInv(null)}>İptal</button>
              <button type="submit" className="btn btn-primary">Eşleştir &amp; Öğret</button>
            </div>
          </form>
        </div>
      )}

      {assignBank && (
        <div className="modal-backdrop" onClick={() => setAssignBank(null)}>
          <form
            className="modal-card"
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              assignBankTransaction(assignBank.id, assignBankAcc);
              setAssignBank(null);
              onToast('Banka hareketi hesaba bağlandı.');
            }}
          >
            <h2 style={{ margin: '0 0 6px', fontSize: 16 }}>Banka Hareketi Karşı Hesap Seçimi</h2>
            <div className="helper-note" style={{ marginBottom: 14 }}>
              <strong>{assignBank.description}</strong> · {fmtTL(Math.abs(assignBank.amount), true)}
            </div>
            <select className="select mono" style={{ width: '100%' }} value={assignBankAcc} onChange={(e) => setAssignBankAcc(e.target.value)}>
              {accounts.map((a) => <option key={a.code} value={a.code}>{a.code} — {a.name}</option>)}
            </select>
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
