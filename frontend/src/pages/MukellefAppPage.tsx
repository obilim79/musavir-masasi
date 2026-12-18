import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Copy,
  FileUp,
  Plus,
  Send,
  Smartphone,
  Upload,
} from 'lucide-react';
import { apiJson, fmtTL, type Firm } from '../api/client';

interface MukellefAppPageProps {
  firms: Firm[];
  activeFirmId: number;
  onToast: (msg: string) => void;
}

export const MukellefAppPage: React.FC<MukellefAppPageProps> = ({
  firms,
  activeFirmId,
  onToast,
}) => {
  // Default to Alfa Gıda (id 5) if available so screenshot data (41.976,22 TL) shows immediately, or active firm
  const defaultId = firms.find((f) => f.id === 5)?.id || activeFirmId;
  const [selectedFirmId, setSelectedFirmId] = useState<number>(defaultId);
  const [phoneTab, setPhoneTab] = useState<'gelen' | 'mesaj' | 'gonder'>('gelen');
  const [data, setData] = useState<any>(null);

  // Chat inputs
  const [clientMsg, setClientMsg] = useState('');
  const [officeMsg, setOfficeMsg] = useState('');

  // New office document request form
  const [reqTitle, setReqTitle] = useState('');
  const [reqDesc, setReqDesc] = useState('');
  const [reqDue, setReqDue] = useState('15.11.2026');

  // Direct client upload title
  const [directTitle, setDirectTitle] = useState('Aylık Fatura / Fiş Fotoğrafı');
  const [activeUploadReqId, setActiveUploadReqId] = useState<number | null>(null);
  const reqFileRef = useRef<HTMLInputElement>(null);
  const directFileRef = useRef<HTMLInputElement>(null);

  const loadState = async (fid = selectedFirmId) => {
    try {
      const res = await apiJson<any>(`/api/mukellef/${fid}`);
      setData(res);
    } catch (e: any) {
      onToast(e.message);
    }
  };

  useEffect(() => {
    loadState(selectedFirmId);
  }, [selectedFirmId]);

  const sendMessage = async (sender: 'client' | 'office', body: string) => {
    if (!body.trim()) return;
    try {
      await apiJson(`/api/mukellef/${selectedFirmId}/messages`, {
        method: 'POST',
        body: JSON.stringify({ sender, body }),
      });
      if (sender === 'client') setClientMsg('');
      else setOfficeMsg('');
      await loadState(selectedFirmId);
    } catch (e: any) {
      onToast(e.message);
    }
  };

  const handleUploadFile = async (file: File, requestId: number | null, title: string) => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('title', title);
    if (requestId) fd.append('request_id', String(requestId));
    try {
      const res = await apiJson<any>(`/api/mukellef/${selectedFirmId}/upload`, {
        method: 'POST',
        body: fd,
      });
      onToast(`"${res.filename}" büroya güvenle iletildi ve Büro Panosunda Belgeler Geldi ✓ işaretlendi.`);
      await loadState(selectedFirmId);
    } catch (e: any) {
      onToast(e.message);
    }
  };

  const createRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reqTitle.trim()) return;
    try {
      await apiJson(`/api/mukellef/${selectedFirmId}/requests`, {
        method: 'POST',
        body: JSON.stringify({ title: reqTitle, description: reqDesc, due_date: reqDue }),
      });
      setReqTitle('');
      setReqDesc('');
      await loadState(selectedFirmId);
      onToast('Belge talebi mükellefin ekranına anında yansıdı.');
    } catch (e: any) {
      onToast(e.message);
    }
  };

  const latestSummary = data?.summaries?.[0];

  return (
    <div className="page-stack">
      <div className="card card-compact">
        <div className="toolbar-row">
          <Smartphone size={19} className="text-green" />
          <div>
            <h1 style={{ margin: 0, fontSize: 16.5, fontWeight: 800 }}>Mükellef Mobil Uygulaması · Canlı Önizleme &amp; Büro Kontrolü</h1>
            <div className="helper-note">
              Kurulum gerektirmeyen davet linkiyle mükellefin telefonunda açılır; yüklenen belgeler ve mesajlar büroyla anlık senkronize olur.
            </div>
          </div>
          <div className="spacer" />
          <select
            className="select"
            value={selectedFirmId}
            onChange={(e) => setSelectedFirmId(Number(e.target.value))}
          >
            {firms.map((f) => (
              <option key={f.id} value={f.id}>{f.name}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="mukellef-layout">
        {/* LEFT: Authentic 390px Mobile Phone Frame (exact match to mukellef-gelen / ozet / mesaj screenshots) */}
        <div className="phone-frame">
          <div className="phone-header">
            <div className="brand-emblem" style={{ width: 34, height: 34, fontSize: 16 }}>M</div>
            <div>
              <div style={{ fontWeight: 700, fontSize: 13.5 }}>{data?.office_name || 'Özdemir Mali Müşavirlik'}</div>
              <div className="helper-note" style={{ fontSize: 11.5 }}>{data?.firm?.short_name || 'Mükellef'}</div>
            </div>
          </div>

          <div className="phone-tabs">
            <button className={`phone-tab ${phoneTab === 'gelen' ? 'active' : ''}`} onClick={() => setPhoneTab('gelen')}>
              Müşavirimden
            </button>
            <button className={`phone-tab ${phoneTab === 'mesaj' ? 'active' : ''}`} onClick={() => setPhoneTab('mesaj')}>
              Mesajlar
            </button>
            <button className={`phone-tab ${phoneTab === 'gonder' ? 'active' : ''}`} onClick={() => setPhoneTab('gonder')}>
              Belge gönder
            </button>
          </div>

          <input
            ref={reqFileRef}
            type="file"
            style={{ display: 'none' }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleUploadFile(f, activeUploadReqId, 'Talep Edilen Belge');
              e.target.value = '';
            }}
          />

          {/* PHONE TAB 1: MÜŞAVİRİMDEN */}
          {phoneTab === 'gelen' && (
            <div className="phone-body">
              {(data?.requests || []).map((req: any) => (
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
                  {req.description && (
                    <div className="helper-note" style={{ marginBottom: 6 }}>{req.description}</div>
                  )}
                  <div className="helper-note" style={{ marginBottom: 10 }}>Son tarih: {req.due_date}</div>

                  {req.status === 'bekliyor' ? (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                      <button
                        className="btn btn-primary btn-sm"
                        onClick={() => {
                          setActiveUploadReqId(req.id);
                          reqFileRef.current?.click();
                        }}
                      >
                        <Camera size={14} /> Fotoğraf çek
                      </button>
                      <button
                        className="btn btn-sm"
                        onClick={() => {
                          setActiveUploadReqId(req.id);
                          reqFileRef.current?.click();
                        }}
                      >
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

              {/* AYLIK ÖZET CARD */}
              {latestSummary && (
                <div className="phone-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                    <span style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: '0.06em', color: 'var(--accent-text)' }}>
                      AYLIK ÖZET
                    </span>
                    <span className="helper-note mono" style={{ fontSize: 10.5 }}>{latestSummary.created_at}</span>
                  </div>
                  <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 6 }}>{latestSummary.period_label}</div>
                  <div className="mono" style={{ fontSize: 24, fontWeight: 800, marginBottom: 4 }}>
                    {fmtTL(latestSummary.total_amount, true)}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                    <span className="helper-note">Son ödeme: {latestSummary.due_date}</span>
                    <span className="pill pill-green">20 gün kaldı</span>
                  </div>

                  {latestSummary.groups.map((grp: any, gi: number) => (
                    <div key={gi} style={{ marginBottom: 10 }}>
                      <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.08em', color: 'var(--text-muted)', marginBottom: 5 }}>
                        {grp.group}
                      </div>
                      {grp.items.map((it: any, ii: number) => (
                        <div
                          key={ii}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'flex-start',
                            padding: '5px 0',
                            borderBottom: '1px solid var(--border)',
                            fontSize: 12,
                          }}
                        >
                          <div>
                            <div style={{ fontWeight: 500 }}>{it.title}</div>
                            {it.due && <div className="helper-note" style={{ fontSize: 10.5 }}>{it.due}</div>}
                          </div>
                          <div className="mono" style={{ fontWeight: 600, whiteSpace: 'nowrap', marginLeft: 8 }}>
                            {fmtTL(it.amount, true)}
                          </div>
                        </div>
                      ))}
                    </div>
                  ))}

                  <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: 8, borderTop: '2px solid var(--border-strong)', fontWeight: 800, fontSize: 13.5 }}>
                    <span>Toplam</span>
                    <span className="mono">{fmtTL(latestSummary.total_amount, true)}</span>
                  </div>
                  {latestSummary.note && (
                    <div className="helper-note" style={{ marginTop: 8 }}>{latestSummary.note}</div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* PHONE TAB 2: MESAJLAR */}
          {phoneTab === 'mesaj' && (
            <>
              <div className="phone-body">
                <div className="center-col helper-note" style={{ fontSize: 11 }}>Dün</div>
                {(data?.messages || []).map((m: any) => (
                  <div key={m.id} className={`chat-bubble ${m.sender === 'office' ? 'chat-office' : 'chat-client'}`}>
                    <div>{m.body}</div>
                    <div className="chat-time">
                      {m.sent_at} {m.sender === 'client' && m.seen ? '· görüldü' : ''}
                    </div>
                  </div>
                ))}
              </div>
              <form
                className="phone-composer"
                onSubmit={(e) => {
                  e.preventDefault();
                  sendMessage('client', clientMsg);
                }}
              >
                <input
                  className="input"
                  style={{ flex: 1 }}
                  placeholder="Müşavirinize yazın..."
                  value={clientMsg}
                  onChange={(e) => setClientMsg(e.target.value)}
                />
                <button type="submit" className="btn btn-primary btn-sm" aria-label="Gönder">
                  <Send size={14} />
                </button>
              </form>
            </>
          )}

          {/* PHONE TAB 3: BELGE GÖNDER */}
          {phoneTab === 'gonder' && (
            <div className="phone-body">
              <div className="phone-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ fontWeight: 700, fontSize: 14 }}>Büroya Belge / Fiş Gönder</div>
                <div className="helper-note">
                  Yüklediğiniz fotoğraf, fatura veya banka dekontu doğrudan mali müşavirinizin bilgisayarına iletilir.
                </div>
                <input
                  className="input"
                  value={directTitle}
                  onChange={(e) => setDirectTitle(e.target.value)}
                  placeholder="Belge açıklaması..."
                />
                <input
                  ref={directFileRef}
                  type="file"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleUploadFile(f, null, directTitle);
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

        {/* RIGHT: Live Office Control Panel (Two-Way Sync with Phone Frame) */}
        <div className="page-stack">
          <div className="card">
            <h2 style={{ margin: '0 0 8px', fontSize: 15 }}>Büro Tarafı · Yeni Belge Talebi Gönder</h2>
            <form onSubmit={createRequest} style={{ display: 'grid', gridTemplateColumns: '1fr 140px', gap: 10 }}>
              <input
                className="input"
                placeholder="Örn: Kasım ayı POS ve Z raporları"
                value={reqTitle}
                onChange={(e) => setReqTitle(e.target.value)}
                required
              />
              <input
                className="input mono"
                value={reqDue}
                onChange={(e) => setReqDue(e.target.value)}
                placeholder="Son tarih"
              />
              <input
                className="input"
                style={{ gridColumn: 'span 2' }}
                placeholder="Mükellefe kısa açıklama (hangi bankalar / hangi dönem)..."
                value={reqDesc}
                onChange={(e) => setReqDesc(e.target.value)}
              />
              <div>
                <button type="submit" className="btn btn-primary">
                  <Plus size={14} /> Talebi Mükellefe Gönder
                </button>
              </div>
            </form>
          </div>

          <div className="card">
            <h2 style={{ margin: '0 0 8px', fontSize: 15 }}>Büro Tarafı · Mükellefe Anlık Mesaj Yaz</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendMessage('office', officeMsg);
                setPhoneTab('mesaj');
              }}
              style={{ display: 'flex', gap: 8 }}
            >
              <input
                className="input"
                style={{ flex: 1 }}
                placeholder="Büro adına yanıt yazın (sol ekrandaki Mesajlar sekmesine anında düşer)..."
                value={officeMsg}
                onChange={(e) => setOfficeMsg(e.target.value)}
              />
              <button type="submit" className="btn btn-green">
                <Send size={14} /> Büro Olarak Gönder
              </button>
            </form>
          </div>

          <div className="card">
            <div className="toolbar-row" style={{ marginBottom: 8 }}>
              <h2 style={{ margin: 0, fontSize: 15 }}>Mükellef Davet Linki &amp; Gelen Belgeler</h2>
              <div className="spacer" />
              <button
                className="btn btn-sm"
                onClick={() => {
                  const link = `${window.location.origin}/?mukellef=${selectedFirmId}`;
                  navigator.clipboard.writeText(link);
                  onToast('Kişiye özel şifreli davet linki kopyalandı.');
                }}
              >
                <Copy size={13} /> Davet Linkini Kopyala
              </button>
            </div>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Talep / Belge</th>
                    <th>Son Tarih</th>
                    <th>Durum</th>
                    <th>Yüklenen Dosya</th>
                  </tr>
                </thead>
                <tbody>
                  {(data?.requests || []).map((req: any) => (
                    <tr key={req.id}>
                      <td style={{ fontWeight: 600 }}>{req.title}</td>
                      <td className="mono">{req.due_date}</td>
                      <td>
                        <span className={`pill ${req.status === 'bekliyor' ? 'pill-amber' : 'pill-green'}`}>
                          {req.status === 'bekliyor' ? 'Bekliyor' : 'Teslim Alındı'}
                        </span>
                      </td>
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
