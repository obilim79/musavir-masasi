import React, { useEffect, useState } from 'react';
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
} from 'lucide-react';
import { apiJson, downloadFile, fmtTL } from '../api/client';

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
  const [tab, setTab] = useState<'pano' | 'vergi' | 'mukellefler' | 'aidat' | 'mesaj' | 'yedek'>('pano');
  const [periodInput, setPeriodInput] = useState(period);
  const [data, setData] = useState<any>(null);
  const [selectedFirmId, setSelectedFirmId] = useState<number | null>(null);
  const [msgText, setMsgText] = useState('');

  const loadPano = async (p = period) => {
    try {
      const res = await apiJson<any>(`/api/buro/pano?period=${p}`);
      setData(res);
      if (!selectedFirmId && res.rows?.length) {
        setSelectedFirmId(res.rows[0].firm_id);
      }
    } catch (e: any) {
      onToast(e.message);
    }
  };

  useEffect(() => {
    setPeriodInput(period);
    loadPano(period);
  }, [period]);

  const toggleField = async (firmId: number, field: string, currentVal: boolean) => {
    try {
      await apiJson(`/api/buro/tracking/${firmId}`, {
        method: 'POST',
        body: JSON.stringify({ period, field, value: !currentVal }),
      });
      await loadPano(period);
    } catch (e: any) {
      onToast(e.message);
    }
  };

  const setAllForSelected = async (val: boolean) => {
    if (!selectedFirmId) return;
    try {
      await apiJson(`/api/buro/tracking/${selectedFirmId}`, {
        method: 'POST',
        body: JSON.stringify({ period, set_all: val }),
      });
      await loadPano(period);
      onToast(val ? 'Seçili mükellefin tüm adımları ✓ işaretlendi.' : 'Seçili mükellefin adımları temizlendi.');
    } catch (e: any) {
      onToast(e.message);
    }
  };

  const rows: any[] = data?.rows || [];
  const selectedRow = rows.find((r) => r.firm_id === selectedFirmId) || rows[0];

  const buildTemplateMessage = (row: any) => {
    if (!row) return '';
    if (!row.docs_received) {
      return `Merhaba ${row.short_name}, ${period} dönemi fatura ve banka ekstrelerinizi henüz alamadık. Beyanname son günü yaklaştığından belgelerinizi Müşavir Masası uygulamasından veya buradan paylaşmanızı rica ederiz.`;
    }
    if (!row.accrual_sent) {
      return `Merhaba ${row.short_name}, ${period} dönemi beyannameleriniz hazırlanmıştır. Ödeme özeti ve tahakkuk fişleriniz Mükellef Uygulamasına yüklendi.`;
    }
    return `Merhaba ${row.short_name}, ${period} dönemi tüm beyanname ve tahakkuk işlemleriniz tamamlanmıştır. İyi çalışmalar dileriz.`;
  };

  useEffect(() => {
    if (selectedRow) {
      setMsgText(buildTemplateMessage(selectedRow));
    }
  }, [selectedRow?.firm_id, selectedRow?.docs_received, selectedRow?.accrual_sent, period]);

  const markFeePaid = async (row: any) => {
    try {
      await apiJson(`/api/buro/fees/${row.firm_id}`, {
        method: 'POST',
        body: JSON.stringify({
          period,
          amount: row.fee.amount,
          paid_amount: row.fee.amount,
          status: 'odendi',
          paid_date: new Date().toISOString().slice(0, 10),
          note: 'Tahsil edildi',
        }),
      });
      await loadPano(period);
      onToast(`${row.short_name} aidatı ödendi olarak işaretlendi.`);
    } catch (e: any) {
      onToast(e.message);
    }
  };

  const sendToMukellefApp = async (firmId: number, text: string) => {
    try {
      await apiJson(`/api/mukellef/${firmId}/messages`, {
        method: 'POST',
        body: JSON.stringify({ sender: 'office', body: text }),
      });
      onToast('Mesaj Mükellef Mobil Uygulamasına iletildi.');
    } catch (e: any) {
      onToast(e.message);
    }
  };

  const remindMissingDocs = async () => {
    const missing = rows.filter((r) => !r.docs_received);
    if (!missing.length) {
      onToast('Tüm mükelleflerin belgeleri gelmiş görünüyor.');
      return;
    }
    for (const r of missing) {
      await apiJson(`/api/mukellef/${r.firm_id}/messages`, {
        method: 'POST',
        body: JSON.stringify({ sender: 'office', body: buildTemplateMessage(r) }),
      });
    }
    onToast(`Belgesi gelmeyen ${missing.length} mükellefe hatırlatma gönderildi.`);
  };

  const totalFees = rows.reduce((s, r) => s + (r.fee?.amount || 0), 0);
  const collectedFees = rows.reduce((s, r) => s + (r.fee?.paid_amount || 0), 0);

  return (
    <div className="page-stack">
      {/* Header Card (exact match to buro-koyu.webp) */}
      <div className="card card-compact">
        <h1 style={{ margin: '0 0 4px', fontSize: 17, fontWeight: 800 }}>Büro yönetimi</h1>
        <div className="helper-note">
          Mükellef kartları, ay ay belge/beyanname takibi, aidat ve hazır mesajlar. Veriler yalnızca bu bilgisayarda (<span className="mono">buro.json</span> / SQLite) tutulur.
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

      {/* TAB 1: PANO */}
      {tab === 'pano' && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="toolbar-row">
            <span style={{ fontSize: 12.5, fontWeight: 600 }}>Dönem (yyyy-aa):</span>
            <input
              className="input mono"
              style={{ width: 96 }}
              value={periodInput}
              onChange={(e) => setPeriodInput(e.target.value)}
            />
            <button className="btn btn-sm btn-primary" onClick={() => onChangePeriod(periodInput)}>
              Göster
            </button>
            <button className="btn btn-sm" onClick={() => onChangePeriod(shiftPeriod(period, -1))}>
              <ChevronLeft size={14} />
            </button>
            <button className="btn btn-sm" onClick={() => onChangePeriod(shiftPeriod(period, 1))}>
              <ChevronRight size={14} />
            </button>
            <span className="mono" style={{ fontWeight: 600, fontSize: 12.5 }}>
              {period} – {data?.completed_firms ?? 0}/{data?.total_firms ?? 0} mükellef tamam
            </span>
          </div>

          {(data?.urgent_count ?? 0) > 0 && (
            <div className="alert-banner alert-amber">
              <AlertTriangle size={16} />
              <span>{data.urgent_count} mükellefin beyan son günü 3 gün içinde (sarı)</span>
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
                  <th>Beyanlar ({data?.next_month_label || 'Ekim'})</th>
                  <th>Faturalar</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr
                    key={r.firm_id}
                    className={`${r.is_urgent ? 'row-urgent' : ''} ${selectedFirmId === r.firm_id ? 'row-selected' : ''}`}
                    onClick={() => setSelectedFirmId(r.firm_id)}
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
                        onDoubleClick={() => toggleField(r.firm_id, field, val)}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedFirmId(r.firm_id);
                          toggleField(r.firm_id, field, val);
                        }}
                        title="İşaretlemek / kaldırmak için tıklayın veya çift tıklayın"
                      >
                        {val ? '✓' : ''}
                      </td>
                    ))}
                    <td className="center-col mono" style={{ fontWeight: 700 }}>
                      {r.completed_steps}/{r.total_steps}
                    </td>
                    <td className="mono" style={{ fontSize: 12 }}>
                      {r.decl_summary || '—'}
                    </td>
                    <td className="mono helper-note">{r.invoice_summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Bottom Action & Legend Bar */}
          <div className="toolbar-row">
            <span className="helper-note">Hücreye tıklayınca / çift tıklayınca ✓ değişir. Seçili satır için:</span>
            <button className="btn btn-sm" onClick={() => setAllForSelected(true)}>
              <CheckCheck size={14} className="text-green" /> Tümünü ✓
            </button>
            <button className="btn btn-sm" onClick={() => setAllForSelected(false)}>
              <Eraser size={14} /> Tümünü temizle
            </button>
            <button
              className="btn btn-sm btn-green"
              onClick={() => setTab('mesaj')}
              disabled={!selectedRow}
            >
              <MessageSquare size={14} /> Seçili mükellefe mesaj...
            </button>
            <button className="btn btn-sm btn-amber" onClick={remindMissingDocs}>
              <Bell size={14} /> Belgesi gelmeyenlere hatırlat ({data?.missing_docs_count ?? 0})
            </button>
          </div>

          <div className="helper-note">
            Beyanlar: kartta seçilen sorumluluklar + Beyan Takvimi son günleri · Faturalar: Kronos fatura arşivi (toplam · Luca&apos;da kayıtlı; — = bu ay için fatura çekilmemiş) · Mesaj: durumuna göre şablon seçilir, WhatsApp&apos;ta veya Mükellef Uygulamasında hazır açılır.
          </div>
        </div>
      )}

      {/* TAB 2: VERGİ KONTROL */}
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
                  <tr key={r.firm_id}>
                    <td style={{ fontWeight: 600 }}>{r.name}</td>
                    <td>
                      <div className="mono">{r.vkn}</div>
                      <div className="helper-note">{r.tax_office}</div>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                        {r.responsibilities.map((resp: string) => (
                          <span key={resp} className="pill pill-purple">{resp}</span>
                        ))}
                      </div>
                    </td>
                    <td>
                      {r.doc_expiries.length > 0 ? (
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          {r.doc_expiries.map((ex: any, i: number) => (
                            <span key={i} className="pill pill-amber">
                              {ex.label}: {ex.expiry}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="helper-note">Kayıtlı belge süresi yok</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: MÜKELLEFLER */}
      {tab === 'mukellefler' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 12 }}>
          {rows.map((r) => (
            <div key={r.firm_id} className="card card-compact">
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

      {/* TAB 4: AİDAT */}
      {tab === 'aidat' && (
        <div className="page-stack">
          <div className="kpi-grid-4">
            <div className="kpi-card">
              <div className="kpi-label">Dönem Aidat Toplamı</div>
              <div className="kpi-value mono">{fmtTL(totalFees, true)}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Tahsil Edilen</div>
              <div className="kpi-value mono text-green">{fmtTL(collectedFees, true)}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Bekleyen Bakiye</div>
              <div className="kpi-value mono text-amber">{fmtTL(totalFees - collectedFees, true)}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Tahsilat Oranı</div>
              <div className="kpi-value mono text-cyan">
                %{totalFees > 0 ? Math.round((collectedFees / totalFees) * 100) : 0}
              </div>
            </div>
          </div>

          <div className="card">
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Mükellef</th>
                    <th className="num-col">Aylık Ücret</th>
                    <th className="num-col">Tahsil Edilen</th>
                    <th>Durum</th>
                    <th>Not</th>
                    <th>İşlem</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.firm_id}>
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
                          <button className="btn btn-sm btn-green" onClick={() => markFeePaid(r)}>
                            Ödendi İşaretle
                          </button>
                        ) : (
                          <span className="helper-note">{r.fee.paid_date}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: MESAJ / WHATSAPP */}
      {tab === 'mesaj' && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="toolbar-row">
            <span style={{ fontWeight: 700 }}>Mükellef seçin:</span>
            <select
              className="select"
              value={selectedFirmId ?? ''}
              onChange={(e) => setSelectedFirmId(Number(e.target.value))}
            >
              {rows.map((r) => (
                <option key={r.firm_id} value={r.firm_id}>
                  {r.name} ({r.phone || 'tel yok'})
                </option>
              ))}
            </select>
            <div className="spacer" />
            <span className="pill pill-green">Duruma göre otomatik şablon</span>
          </div>

          <textarea
            className="input"
            rows={5}
            style={{ width: '100%', resize: 'vertical', fontFamily: 'inherit' }}
            value={msgText}
            onChange={(e) => setMsgText(e.target.value)}
          />

          <div className="toolbar-row">
            <button
              className="btn btn-green"
              onClick={() => {
                if (!selectedRow) return;
                const phone = (selectedRow.phone || '').replace(/\D/g, '');
                window.open(`https://wa.me/${phone}?text=${encodeURIComponent(msgText)}`, '_blank');
              }}
            >
              <ExternalLink size={14} /> WhatsApp&apos;ta Aç
            </button>
            <button
              className="btn btn-primary"
              onClick={() => selectedRow && sendToMukellefApp(selectedRow.firm_id, msgText)}
            >
              <Send size={14} /> Mükellef Uygulamasına Gönder
            </button>
            <button
              className="btn"
              onClick={() => {
                navigator.clipboard.writeText(msgText);
                onToast('Mesaj metni panoya kopyalandı.');
              }}
            >
              <Copy size={14} /> Kopyala
            </button>
          </div>
        </div>
      )}

      {/* TAB 6: YEDEK */}
      {tab === 'yedek' && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h2 style={{ margin: 0, fontSize: 15 }}>Yerel Büro Yedekleme (buro.json)</h2>
          <p className="helper-note" style={{ margin: 0 }}>
            Tüm mükellef kartları, aylık pano işaretlemeleri, aidat kayıtları ve belge taleplerini tek tıkla <span className="mono">buro.json</span> dosyası olarak bilgisayarınıza indirebilirsiniz.
          </p>
          <div>
            <button
              className="btn btn-primary"
              onClick={() => downloadFile('/api/buro/backup', 'buro.json')}
            >
              <Download size={14} /> buro.json Yedeğini İndir
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
