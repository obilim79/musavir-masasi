import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Eraser,
  ExternalLink,
  MessageSquare,
  Send,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { downloadTextFile } from '../engines/files';
import { fmtTL, nextMonthLabel } from '../engines/format';
import { useAppStore } from '../store/AppContext';

interface BuroYonetimiPageProps {
  period: string;
  onChangePeriod: (p: string) => void;
  onToast: (msg: string) => void;
}

const shiftPeriod = (period: string, delta: number): string => {
  const [yStr, mStr] = period.split('-');
  let y = Number(yStr) || 2026;
  let m = (Number(mStr) || 9) + delta;
  if (m > 12) {
    m = 1;
    y += 1;
  } else if (m < 1) {
    m = 12;
    y -= 1;
  }
  return `${y}-${String(m).padStart(2, '0')}`;
};

export const BuroYonetimiPage: React.FC<BuroYonetimiPageProps> = ({
  period,
  onChangePeriod,
  onToast,
}) => {
  const {
    state,
    toggleBuroTracking,
    setAllBuroTracking,
    updateBuroFee,
    sendMukellefMessage,
    importFullBackup,
  } = useAppStore();

  const [tab, setTab] = useState<'pano' | 'vergi' | 'mukellefler' | 'aidat' | 'mesaj' | 'yedek'>('pano');
  const [periodInput, setPeriodInput] = useState(period);
  const [selectedFirmId, setSelectedFirmId] = useState<number>(state.firms[0]?.id || 1);
  const [msgText, setMsgText] = useState('');
  const importRef = useRef<HTMLInputElement>(null);

  useEffect(() => setPeriodInput(period), [period]);

  const rows = useMemo(() => {
    const [, mStr] = period.split('-');
    const nextM = ((Number(mStr) || 9) % 12) + 1;
    const deadlineDate = `26.${String(nextM).padStart(2, '0')}`;

    return state.firms.map((f) => {
      const tr = state.buroTracking.find((t) => t.firm_id === f.id && t.period === period) || {
        firm_id: f.id,
        period,
        docs_received: false,
        entries_done: false,
        kdv_filed: false,
        muhs_filed: false,
        accrual_sent: false,
        notes: '',
      };
      const doneSteps = [tr.docs_received, tr.entries_done, tr.kdv_filed, tr.muhs_filed, tr.accrual_sent].filter(Boolean).length;

      const pendingDecls: string[] = [];
      if (f.responsibilities.includes('KDV 2') && !tr.kdv_filed) pendingDecls.push('KDV 2');
      if (f.responsibilities.includes('MuhSGK') && !tr.muhs_filed) pendingDecls.push('MuhSGK');
      if (f.responsibilities.includes('KDV 1') && !tr.kdv_filed) pendingDecls.push('KDV 1');

      const declTotal = f.responsibilities.filter((r) => ['KDV 1', 'KDV 2', 'MuhSGK', 'Geçici Vergi'].includes(r)).length;
      const declDone = (tr.kdv_filed && f.responsibilities.includes('KDV 1') ? 1 : 0) + (tr.muhs_filed && f.responsibilities.includes('MuhSGK') ? 1 : 0);
      const isUrgent = declTotal > 0 && pendingDecls.length > 0;
      const declSummary = isUrgent
        ? `${declDone}/${declTotal} · ${pendingDecls[0]} ${deadlineDate} (3 gün)`
        : declTotal > 0
        ? `${declTotal}/${declTotal} · Tamamlandı`
        : '';

      const invs = state.invoices.filter((i) => i.firm_id === f.id && i.period === period);
      const savedInvs = invs.filter((i) => i.status === 'kaydedildi').length;

      const fee = state.buroFees.find((bf) => bf.firm_id === f.id && bf.period === period) || {
        firm_id: f.id,
        period,
        amount: f.monthly_fee,
        paid_amount: 0,
        status: 'odenmedi' as const,
        paid_date: '',
        note: '',
      };

      return {
        ...f,
        ...tr,
        completed_steps: doneSteps,
        decl_summary: declSummary,
        is_urgent: isUrgent,
        invoice_summary: invs.length > 0 ? `${invs.length} · ${savedInvs} kayıt` : '—',
        fee,
      };
    });
  }, [state.firms, state.buroTracking, state.invoices, state.buroFees, period]);

  const completedFirms = rows.filter((r) => r.completed_steps === 5).length;
  const urgentCount = rows.filter((r) => r.is_urgent).length;
  const missingDocsCount = rows.filter((r) => !r.docs_received).length;
  const selectedRow = rows.find((r) => r.id === selectedFirmId) || rows[0];

  const buildTemplate = (r: (typeof rows)[number] | undefined) => {
    if (!r) return '';
    if (!r.docs_received) {
      return `Merhaba ${r.short_name}, ${period} dönemi fatura ve banka ekstrelerinizi henüz alamadık. Beyanname son günü yaklaştığından belgelerinizi paylaşmanızı rica ederiz.`;
    }
    if (!r.accrual_sent) {
      return `Merhaba ${r.short_name}, ${period} dönemi beyannameleriniz hazırlanmıştır. Ödeme özeti ve tahakkuk fişleriniz Mükellef Uygulamasına yüklendi.`;
    }
    return `Merhaba ${r.short_name}, ${period} dönemi tüm beyanname ve tahakkuk işlemleriniz tamamlanmıştır. İyi çalışmalar dileriz.`;
  };

  useEffect(() => {
    setMsgText(buildTemplate(selectedRow));
  }, [selectedRow?.id, selectedRow?.docs_received, selectedRow?.accrual_sent, period]);

  const totalFees = rows.reduce((s, r) => s + r.fee.amount, 0);
  const collectedFees = rows.reduce((s, r) => s + r.fee.paid_amount, 0);

  return (
    <div className="page-stack">
      <div className="card card-compact">
        <h1 style={{ margin: '0 0 4px', fontSize: 17, fontWeight: 800 }}>Büro yönetimi</h1>
        <div className="helper-note">
          Mükellef kartları, ay ay belge/beyanname takibi, aidat ve hazır mesajlar. Veriler yalnızca bu cihazda (<span className="mono">buro.json</span>) tutulur.
        </div>

        <div className="tabs-bar" style={{ marginTop: 12 }}>
          {[
            { id: 'pano' as const, label: 'Pano' },
            { id: 'vergi' as const, label: 'Vergi Kontrol' },
            { id: 'mukellefler' as const, label: `Mükellefler (${rows.length})` },
            { id: 'aidat' as const, label: 'Aidat' },
            { id: 'mesaj' as const, label: 'Mesaj' },
            { id: 'yedek' as const, label: 'Yedek' },
          ].map((t) => (
            <button key={t.id} className={`tab-btn ${tab === t.id ? 'active' : ''}`} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'pano' && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="toolbar-row">
            <span style={{ fontSize: 12.5, fontWeight: 600 }}>Dönem (yyyy-aa):</span>
            <input className="input mono" style={{ width: 96 }} value={periodInput} onChange={(e) => setPeriodInput(e.target.value)} />
            <button className="btn btn-sm btn-primary" onClick={() => onChangePeriod(periodInput)}>Göster</button>
            <button className="btn btn-sm" onClick={() => onChangePeriod(shiftPeriod(period, -1))}><ChevronLeft size={14} /></button>
            <button className="btn btn-sm" onClick={() => onChangePeriod(shiftPeriod(period, 1))}><ChevronRight size={14} /></button>
            <span className="mono" style={{ fontWeight: 600, fontSize: 12.5 }}>
              {period} – {completedFirms}/{rows.length} mükellef tamam
            </span>
          </div>

          {urgentCount > 0 && (
            <div className="alert-banner alert-amber">
              <AlertTriangle size={16} />
              <span>{urgentCount} mükellefin beyan son günü 3 gün içinde (sarı)</span>
            </div>
          )}

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Mükellef</th>
                  <th className="center-col">Belgeler</th>
                  <th className="center-col">Kayıtlar</th>
                  <th className="center-col">KDV</th>
                  <th className="center-col">MuhSGK</th>
                  <th className="center-col">Tahakkuk</th>
                  <th className="center-col">Tamam</th>
                  <th>Beyanlar ({nextMonthLabel(period)})</th>
                  <th>Faturalar</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr
                    key={r.id}
                    className={`${r.is_urgent ? 'row-urgent' : ''} ${selectedFirmId === r.id ? 'row-selected' : ''}`}
                    onClick={() => setSelectedFirmId(r.id)}
                  >
                    <td style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{r.name}</td>
                    {(
                      [
                        ['docs_received', r.docs_received],
                        ['entries_done', r.entries_done],
                        ['kdv_filed', r.kdv_filed],
                        ['muhs_filed', r.muhs_filed],
                        ['accrual_sent', r.accrual_sent],
                      ] as const
                    ).map(([field, val]) => (
                      <td
                        key={field}
                        className="check-cell"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedFirmId(r.id);
                          toggleBuroTracking(r.id, period, field);
                        }}
                      >
                        {val ? '✓' : ''}
                      </td>
                    ))}
                    <td className="center-col mono" style={{ fontWeight: 700 }}>{r.completed_steps}/5</td>
                    <td className="mono" style={{ fontSize: 12 }}>{r.decl_summary || '—'}</td>
                    <td className="mono helper-note">{r.invoice_summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="toolbar-row">
            <span className="helper-note">Hücreye tıklayınca ✓ değişir. Seçili satır için:</span>
            <button className="btn btn-sm" onClick={() => { if (selectedRow) { setAllBuroTracking(selectedRow.id, period, true); onToast('Tüm adımlar ✓ işaretlendi.'); } }}>
              <CheckCheck size={14} className="text-green" /> Tümünü ✓
            </button>
            <button className="btn btn-sm" onClick={() => { if (selectedRow) { setAllBuroTracking(selectedRow.id, period, false); onToast('Adımlar temizlendi.'); } }}>
              <Eraser size={14} /> Tümünü temizle
            </button>
            <button className="btn btn-sm btn-green" onClick={() => setTab('mesaj')}>
              <MessageSquare size={14} /> Seçili mükellefe mesaj...
            </button>
            <button
              className="btn btn-sm btn-amber"
              onClick={() => {
                const missing = rows.filter((r) => !r.docs_received);
                missing.forEach((r) => sendMukellefMessage(r.id, 'office', buildTemplate(r)));
                onToast(missing.length ? `Belgesi gelmeyen ${missing.length} mükellefe hatırlatma gönderildi.` : 'Tüm belgeler tamamlanmış görünüyor.');
              }}
            >
              <Bell size={14} /> Belgesi gelmeyenlere hatırlat ({missingDocsCount})
            </button>
          </div>
        </div>
      )}

      {tab === 'vergi' && (
        <div className="card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
            <ShieldCheck size={18} className="text-cyan" />
            <h2 style={{ margin: 0, fontSize: 15 }}>Beyan Sorumlulukları &amp; Belge Süre Takibi</h2>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Mükellef</th>
                  <th>VKN / Vergi Dairesi</th>
                  <th>Sorumluluklar</th>
                  <th>Belge / Sertifika Bitiş Tarihleri</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td style={{ fontWeight: 600 }}>{r.name}</td>
                    <td>
                      <div className="mono">{r.vkn}</div>
                      <div className="helper-note">{r.tax_office}</div>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                        {r.responsibilities.map((resp) => <span key={resp} className="pill pill-purple">{resp}</span>)}
                      </div>
                    </td>
                    <td>
                      {r.doc_expiries.length ? (
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          {r.doc_expiries.map((ex, i) => <span key={i} className="pill pill-amber">{ex.label}: {ex.expiry}</span>)}
                        </div>
                      ) : <span className="helper-note">Kayıtlı belge süresi yok</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'mukellefler' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 12 }}>
          {rows.map((r) => (
            <div key={r.id} className="card card-compact">
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                <span className="pill pill-purple">{r.firm_type}</span>
                <span className="mono text-green" style={{ fontWeight: 700 }}>{fmtTL(r.monthly_fee, true)} / ay</span>
              </div>
              <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 4 }}>{r.name}</div>
              <div className="helper-note mono">VKN: {r.vkn || '—'} · {r.tax_office}</div>
              <div className="helper-note" style={{ marginTop: 4 }}>Tel: {r.phone || '—'} · {r.email || '—'}</div>
              <div className="helper-note" style={{ marginTop: 2 }}>{r.address}</div>
            </div>
          ))}
        </div>
      )}

      {tab === 'aidat' && (
        <div className="page-stack">
          <div className="kpi-grid-4">
            <div className="kpi-card"><div className="kpi-label">Dönem Aidat Toplamı</div><div className="kpi-value mono">{fmtTL(totalFees, true)}</div></div>
            <div className="kpi-card"><div className="kpi-label">Tahsil Edilen</div><div className="kpi-value mono text-green">{fmtTL(collectedFees, true)}</div></div>
            <div className="kpi-card"><div className="kpi-label">Bekleyen Bakiye</div><div className="kpi-value mono text-amber">{fmtTL(totalFees - collectedFees, true)}</div></div>
            <div className="kpi-card"><div className="kpi-label">Tahsilat Oranı</div><div className="kpi-value mono text-cyan">%{totalFees > 0 ? Math.round((collectedFees / totalFees) * 100) : 0}</div></div>
          </div>
          <div className="card">
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr><th>Mükellef</th><th className="num-col">Aylık Ücret</th><th className="num-col">Tahsil Edilen</th><th>Durum</th><th>Not</th><th>İşlem</th></tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <td style={{ fontWeight: 600 }}>{r.name}</td>
                      <td className="num-col">{fmtTL(r.fee.amount)}</td>
                      <td className="num-col text-green">{fmtTL(r.fee.paid_amount)}</td>
                      <td>
                        {r.fee.status === 'odendi' && <span className="pill pill-green">Ödendi</span>}
                        {r.fee.status === 'kismi' && <span className="pill pill-amber">Kısmi</span>}
                        {r.fee.status === 'odenmedi' && <span className="pill pill-red">Ödenmedi</span>}
                      </td>
                      <td className="helper-note">{r.fee.note || '—'}</td>
                      <td>
                        {r.fee.status !== 'odendi' ? (
                          <button
                            className="btn btn-sm btn-green"
                            onClick={() => {
                              updateBuroFee({ ...r.fee, paid_amount: r.fee.amount, status: 'odendi', paid_date: new Date().toISOString().slice(0, 10), note: 'Tahsil edildi' });
                              onToast(`${r.short_name} aidatı ödendi olarak işaretlendi.`);
                            }}
                          >
                            Ödendi İşaretle
                          </button>
                        ) : <span className="helper-note">{r.fee.paid_date}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'mesaj' && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="toolbar-row">
            <span style={{ fontWeight: 700 }}>Mükellef seçin:</span>
            <select className="select" value={selectedFirmId} onChange={(e) => setSelectedFirmId(Number(e.target.value))}>
              {rows.map((r) => <option key={r.id} value={r.id}>{r.name} ({r.phone || 'tel yok'})</option>)}
            </select>
            <div className="spacer" />
            <span className="pill pill-green">Duruma göre otomatik şablon</span>
          </div>
          <textarea className="input" rows={5} style={{ width: '100%', resize: 'vertical', fontFamily: 'inherit' }} value={msgText} onChange={(e) => setMsgText(e.target.value)} />
          <div className="toolbar-row">
            <button className="btn btn-green" onClick={() => selectedRow && window.open(`https://wa.me/${selectedRow.phone.replace(/\D/g, '')}?text=${encodeURIComponent(msgText)}`, '_blank')}>
              <ExternalLink size={14} /> WhatsApp&apos;ta Aç
            </button>
            <button className="btn btn-primary" onClick={() => { if (selectedRow) { sendMukellefMessage(selectedRow.id, 'office', msgText); onToast('Mesaj Mükellef Mobil Uygulamasına iletildi.'); } }}>
              <Send size={14} /> Mükellef Uygulamasına Gönder
            </button>
            <button className="btn" onClick={() => { navigator.clipboard.writeText(msgText); onToast('Mesaj panoya kopyalandı.'); }}>
              <Copy size={14} /> Kopyala
            </button>
          </div>
        </div>
      )}

      {tab === 'yedek' && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h2 style={{ margin: 0, fontSize: 15 }}>Yerel Büro Yedekleme ve Geri Yükleme (buro.json)</h2>
          <p className="helper-note" style={{ margin: 0 }}>
            Tüm mükellef kartları, mizanlar, Kronos kuralları, pano işaretlemeleri, aidat kayıtları ve amortisman envanterini tek tıkla <span className="mono">buro.json</span> olarak indirip başka bir bilgisayara aktarabilirsiniz.
          </p>
          <div className="toolbar-row">
            <button
              className="btn btn-primary"
              onClick={() => {
                downloadTextFile(JSON.stringify(state, null, 2), 'buro.json', 'application/json');
                onToast('buro.json tam yedeği indirildi.');
              }}
            >
              <Download size={14} /> buro.json Yedeğini İndir
            </button>
            <input
              ref={importRef}
              type="file"
              accept=".json"
              style={{ display: 'none' }}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                try {
                  importFullBackup(await file.text());
                  onToast('buro.json yedeği başarıyla geri yüklendi.');
                } catch (err: any) {
                  onToast(`Hata: ${err.message}`);
                } finally {
                  e.target.value = '';
                }
              }}
            />
            <button className="btn" onClick={() => importRef.current?.click()}>
              <Upload size={14} /> buro.json Yedeğinden Geri Yükle
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
