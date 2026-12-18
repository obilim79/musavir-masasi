import React, { useRef, useState } from 'react';
import { Camera, CheckCircle2, Copy, FileUp, Plus, Send, Smartphone, Upload } from 'lucide-react';
import { fmtTL } from '../engines/format';
import { useAppStore } from '../store/AppContext';

interface MukellefAppPageProps {
  activeFirmId: number;
  period: string;
  onToast: (msg: string) => void;
}

export const MukellefAppPage: React.FC<MukellefAppPageProps> = ({ activeFirmId, period, onToast }) => {
  const { state, addMukellefRequest, uploadMukellefDocument, sendMukellefMessage } = useAppStore();
  const defaultId = state.firms.find((f) => f.id === 5)?.id || activeFirmId;
  const [selectedFirmId, setSelectedFirmId] = useState<number>(defaultId);
  const [phoneTab, setPhoneTab] = useState<'gelen' | 'mesaj' | 'gonder'>('gelen');
  const [clientMsg, setClientMsg] = useState('');
  const [officeMsg, setOfficeMsg] = useState('');
  const [reqTitle, setReqTitle] = useState('');
  const [reqDesc, setReqDesc] = useState('');
  const [reqDue, setReqDue] = useState('15.11.2026');
  const [directTitle, setDirectTitle] = useState('Aylık Fatura / Fiş Fotoğrafı');
  const [activeUploadReqId, setActiveUploadReqId] = useState<number | null>(null);
  const reqFileRef = useRef<HTMLInputElement>(null);
  const directFileRef = useRef<HTMLInputElement>(null);

  const firm = state.firms.find((f) => f.id === selectedFirmId) || state.firms[0];
  const requests = state.mukellefRequests.filter((r) => r.firm_id === selectedFirmId);
  const summaries = state.mukellefSummaries.filter((s) => s.firm_id === selectedFirmId);
  const messages = state.mukellefMessages.filter((m) => m.firm_id === selectedFirmId);
  const latestSummary = summaries[0];
  const summaryTotal = latestSummary
    ? latestSummary.groups.reduce((s, g) => s + g.items.reduce((a, it) => a + it.amount, 0), 0)
    : 0;

  return (
    <div className="page-stack">
      <div className="card card-compact">
        <div className="toolbar-row">
          <Smartphone size={19} className="text-green" />
          <div>
            <h1 style={{ margin: 0, fontSize: 16.5, fontWeight: 800 }}>Mükellef Mobil Uygulaması · Canlı Önizleme &amp; Büro Kontrolü</h1>
            <div className="helper-note">Yüklenen belgeler ve mesajlar Büro Panosu ile anlık senkronize olur.</div>
          </div>
          <div className="spacer" />
          <select className="select" value={selectedFirmId} onChange={(e) => setSelectedFirmId(Number(e.target.value))}>
            {state.firms.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
        </div>
      </div>

      <div className="mukellef-layout">
        <div className="phone-frame">
          <div className="phone-header">
            <div className="brand-emblem" style={{ width: 34, height: 34, fontSize: 16 }}>M</div>
            <div>
              <div style={{ fontWeight: 700, fontSize: 13.5 }}>{state.settings.office_name}</div>
              <div className="helper-note" style={{ fontSize: 11.5 }}>{firm?.short_name}</div>
            </div>
          </div>

          <div className="phone-tabs">
            <button className={`phone-tab ${phoneTab === 'gelen' ? 'active' : ''}`} onClick={() => setPhoneTab('gelen')}>Müşavirimden</button>
            <button className={`phone-tab ${phoneTab === 'mesaj' ? 'active' : ''}`} onClick={() => setPhoneTab('mesaj')}>Mesajlar</button>
            <button className={`phone-tab ${phoneTab === 'gonder' ? 'active' : ''}`} onClick={() => setPhoneTab('gonder')}>Belge gönder</button>
          </div>

          <input
            ref={reqFileRef}
            type="file"
            style={{ display: 'none' }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) {
                uploadMukellefDocument(selectedFirmId, activeUploadReqId, 'Talep Edilen Belge', f.name, period);
                onToast(`"${f.name}" büroya iletildi ve Büro Panosunda Belgeler ✓ işaretlendi.`);
              }
              e.target.value = '';
            }}
          />

          {phoneTab === 'gelen' && (
            <div className="phone-body">
              {requests.map((req) => (
                <div key={req.id} className="phone-card phone-card-request">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <span style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: '0.06em', color: 'var(--amber-text)' }}>
                      {req.status === 'bekliyor' ? 'BELGE İSTENİYOR' : 'BELGE GÖNDERİLDİ'}
                    </span>
                    <span className={`pill ${req.status === 'bekliyor' ? 'pill-green' : 'pill-blue'}`}>
                      {req.status === 'bekliyor' ? '4 gün kaldı' : 'İletildi ✓'}
                    </span>
                  </div>
                  <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 4 }}>{req.title}</div>
                  {req.description && <div className="helper-note" style={{ marginBottom: 6 }}>{req.description}</div>}
                  <div className="helper-note" style={{ marginBottom: 10 }}>Son tarih: {req.due_date}</div>

                  {req.status === 'bekliyor' ? (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                      <button className="btn btn-primary btn-sm" onClick={() => { setActiveUploadReqId(req.id); reqFileRef.current?.click(); }}>
                        <Camera size={14} /> Fotoğraf çek
                      </button>
                      <button className="btn btn-sm" onClick={() => { setActiveUploadReqId(req.id); reqFileRef.current?.click(); }}>
                        <Upload size={14} /> Dosya seç
                      </button>
                    </div>
                  ) : (
                    <div className="alert-banner alert-green" style={{ padding: '6px 10px', fontSize: 11.5 }}>
                      <CheckCircle2 size={14} /> {req.uploaded_file_name} ({req.uploaded_at})
                    </div>
                  )}
                </div>
              ))}

              {latestSummary && (
                <div className="phone-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                    <span style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: '0.06em', color: 'var(--accent-text)' }}>AYLIK ÖZET</span>
                    <span className="helper-note mono" style={{ fontSize: 10.5 }}>{latestSummary.created_at}</span>
                  </div>
                  <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 6 }}>{latestSummary.period_label}</div>
                  <div className="mono" style={{ fontSize: 24, fontWeight: 800, marginBottom: 4 }}>{fmtTL(summaryTotal, true)}</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                    <span className="helper-note">Son ödeme: {latestSummary.due_date}</span>
                    <span className="pill pill-green">20 gün kaldı</span>
                  </div>

                  {latestSummary.groups.map((grp, gi) => (
                    <div key={gi} style={{ marginBottom: 10 }}>
                      <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.08em', color: 'var(--text-muted)', marginBottom: 5 }}>{grp.group}</div>
                      {grp.items.map((it, ii) => (
                        <div key={ii} style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 0', borderBottom: '1px solid var(--border)', fontSize: 12 }}>
                          <div>
                            <div style={{ fontWeight: 500 }}>{it.title}</div>
                            {it.due && <div className="helper-note" style={{ fontSize: 10.5 }}>{it.due}</div>}
                          </div>
                          <div className="mono" style={{ fontWeight: 600, whiteSpace: 'nowrap', marginLeft: 8 }}>{fmtTL(it.amount, true)}</div>
                        </div>
                      ))}
                    </div>
                  ))}
                  <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: 8, borderTop: '2px solid var(--border-strong)', fontWeight: 800, fontSize: 13.5 }}>
                    <span>Toplam</span>
                    <span className="mono">{fmtTL(summaryTotal, true)}</span>
                  </div>
                  {latestSummary.note && <div className="helper-note" style={{ marginTop: 8 }}>{latestSummary.note}</div>}
                </div>
              )}
            </div>
          )}

          {phoneTab === 'mesaj' && (
            <>
              <div className="phone-body">
                <div className="center-col helper-note" style={{ fontSize: 11 }}>Dün</div>
                {messages.map((m) => (
                  <div key={m.id} className={`chat-bubble ${m.sender === 'office' ? 'chat-office' : 'chat-client'}`}>
                    <div>{m.body}</div>
                    <div className="chat-time">{m.sent_at} {m.sender === 'client' && m.seen ? '· görüldü' : ''}</div>
                  </div>
                ))}
              </div>
              <form
                className="phone-composer"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!clientMsg.trim()) return;
                  sendMukellefMessage(selectedFirmId, 'client', clientMsg);
                  setClientMsg('');
                }}
              >
                <input className="input" style={{ flex: 1 }} placeholder="Müşavirinize yazın..." value={clientMsg} onChange={(e) => setClientMsg(e.target.value)} />
                <button type="submit" className="btn btn-primary btn-sm" aria-label="Gönder"><Send size={14} /></button>
              </form>
            </>
          )}

          {phoneTab === 'gonder' && (
            <div className="phone-body">
              <div className="phone-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ fontWeight: 700, fontSize: 14 }}>Büroya Belge / Fiş Gönder</div>
                <input className="input" value={directTitle} onChange={(e) => setDirectTitle(e.target.value)} />
                <input
                  ref={directFileRef}
                  type="file"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      uploadMukellefDocument(selectedFirmId, null, directTitle, f.name, period);
                      onToast(`"${f.name}" büroya iletildi.`);
                    }
                    e.target.value = '';
                  }}
                />
                <button className="btn btn-primary" onClick={() => directFileRef.current?.click()}>
                  <FileUp size={15} /> Fotoğraf Çek veya Dosya Seç
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="page-stack">
          <div className="card">
            <h2 style={{ margin: '0 0 8px', fontSize: 15 }}>Büro Tarafı · Yeni Belge Talebi Gönder</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!reqTitle.trim()) return;
                addMukellefRequest(selectedFirmId, reqTitle, reqDesc, reqDue);
                setReqTitle('');
                setReqDesc('');
                setPhoneTab('gelen');
                onToast('Belge talebi mükellefin ekranına anında yansıdı.');
              }}
              style={{ display: 'grid', gridTemplateColumns: '1fr 140px', gap: 10 }}
            >
              <input className="input" placeholder="Örn: Kasım ayı POS ve Z raporları" value={reqTitle} onChange={(e) => setReqTitle(e.target.value)} required />
              <input className="input mono" value={reqDue} onChange={(e) => setReqDue(e.target.value)} />
              <input className="input" style={{ gridColumn: 'span 2' }} placeholder="Kısa açıklama..." value={reqDesc} onChange={(e) => setReqDesc(e.target.value)} />
              <div><button type="submit" className="btn btn-primary"><Plus size={14} /> Talebi Gönder</button></div>
            </form>
          </div>

          <div className="card">
            <h2 style={{ margin: '0 0 8px', fontSize: 15 }}>Büro Tarafı · Mükellefe Anlık Mesaj Yaz</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!officeMsg.trim()) return;
                sendMukellefMessage(selectedFirmId, 'office', officeMsg);
                setOfficeMsg('');
                setPhoneTab('mesaj');
              }}
              style={{ display: 'flex', gap: 8 }}
            >
              <input className="input" style={{ flex: 1 }} placeholder="Büro adına yanıt yazın..." value={officeMsg} onChange={(e) => setOfficeMsg(e.target.value)} />
              <button type="submit" className="btn btn-green"><Send size={14} /> Büro Olarak Gönder</button>
            </form>
          </div>

          <div className="card">
            <div className="toolbar-row" style={{ marginBottom: 8 }}>
              <h2 style={{ margin: 0, fontSize: 15 }}>Mükellef Davet Linki &amp; Gelen Belgeler</h2>
              <div className="spacer" />
              <button className="btn btn-sm" onClick={() => { navigator.clipboard.writeText(`${window.location.origin}/?mukellef=${selectedFirmId}`); onToast('Davet linki kopyalandı.'); }}>
                <Copy size={13} /> Davet Linkini Kopyala
              </button>
            </div>
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th>Talep / Belge</th><th>Son Tarih</th><th>Durum</th><th>Yüklenen Dosya</th></tr></thead>
                <tbody>
                  {requests.map((req) => (
                    <tr key={req.id}>
                      <td style={{ fontWeight: 600 }}>{req.title}</td>
                      <td className="mono">{req.due_date}</td>
                      <td><span className={`pill ${req.status === 'bekliyor' ? 'pill-amber' : 'pill-green'}`}>{req.status === 'bekliyor' ? 'Bekliyor' : 'Teslim Alındı'}</span></td>
                      <td className="mono helper-note">{req.uploaded_file_name || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
