import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileSpreadsheet, Upload } from 'lucide-react';
import { apiJson, downloadFile, fmtTL, type Firm } from '../api/client';

interface KrediKarnesiPageProps {
  activeFirm: Firm | undefined;
  period: string;
  onRefreshBootstrap: () => Promise<void>;
  onToast: (msg: string) => void;
}

export const KrediKarnesiPage: React.FC<KrediKarnesiPageProps> = ({
  activeFirm,
  period,
  onRefreshBootstrap,
  onToast,
}) => {
  const [annualize, setAnnualize] = useState(true);
  const [subTab, setSubTab] = useState<'karne' | 'dupont' | 'altman' | 'calisma' | 'grafik'>('karne');
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const loadReport = async () => {
    if (!activeFirm) return;
    setError(null);
    try {
      const res = await apiJson<any>(
        `/api/kredi/${activeFirm.id}?period=${period}&annualize=${annualize}`
      );
      setData(res);
    } catch (e: any) {
      setData(null);
      setError(e.message);
    }
  };

  useEffect(() => {
    loadReport();
  }, [activeFirm?.id, period, annualize]);

  const handleUploadMizan = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeFirm) return;
    const fd = new FormData();
    fd.append('file', file);
    fd.append('period', period);
    try {
      const res = await apiJson<any>(`/api/firms/${activeFirm.id}/mizan/upload`, {
        method: 'POST',
        body: fd,
      });
      onToast(`${res.imported} hesaplı mizan yüklendi, Kredi Karnesi yeniden hesaplandı.`);
      await onRefreshBootstrap();
      await loadReport();
    } catch (err: any) {
      onToast(err.message);
    } finally {
      e.target.value = '';
    }
  };

  const s = data?.summary;

  return (
    <div className="page-stack">
      {/* Top Control Bar (exact match to kredi-koyu.webp) */}
      <div className="card card-compact">
        <div className="toolbar-row">
          <input ref={fileRef} type="file" accept=".xlsx,.csv,.pdf" style={{ display: 'none' }} onChange={handleUploadMizan} />
          <button className="btn btn-primary" onClick={() => fileRef.current?.click()}>
            <Upload size={14} /> Mizan Yükle
          </button>
          <span className="helper-note" style={{ fontSize: 12.5 }}>
            <strong>{activeFirm?.name}</strong> · {data?.account_count ?? activeFirm?.account_count ?? 0} hesap · firma kaydından açıldı (başka mizan için yükleyin)
          </span>
          <div className="spacer" />
          <label className="checkbox-label">
            <input type="checkbox" checked={annualize} onChange={(e) => setAnnualize(e.target.checked)} />
            Yıllıklandır (kısmi dönem mizanı)
          </label>
          <button
            className="btn btn-amber"
            disabled={!data}
            onClick={() =>
              activeFirm &&
              downloadFile(
                `/api/kredi/${activeFirm.id}/export-excel?period=${period}&annualize=${annualize}`,
                `kredi_karnesi_${period}.xlsx`
              )
            }
          >
            <FileSpreadsheet size={14} /> Excel Raporu
          </button>
        </div>
      </div>

      {error && (
        <div className="card">
          <div className="alert-banner alert-amber">
            <AlertTriangle size={16} />
            <span>{error}</span>
          </div>
        </div>
      )}

      {data && s && (
        <>
          {/* 4 Top KPI Cards */}
          <div className="kpi-grid-4">
            <div className="kpi-card">
              <div className="kpi-label">Kredi notu (iç değerlendirme)</div>
              <div className={`kpi-value ${s.score >= 80 ? 'text-green' : s.score >= 60 ? 'text-amber' : 'text-red'}`}>
                {s.grade} ({s.score}/100)
              </div>
              <div className="kpi-sub">{s.grade_label}</div>
            </div>

            <div className="kpi-card">
              <div className="kpi-label">Altman Z&apos;&apos; (imalat dışı / KOBİ)</div>
              <div className={`kpi-value mono ${s.altman_z2 >= 2.6 ? 'text-green' : s.altman_z2 >= 1.1 ? 'text-amber' : 'text-red'}`}>
                {s.altman_z2.toFixed(2)}
              </div>
              <div className="kpi-sub">{s.altman_z2_zone}</div>
            </div>

            <div className="kpi-card">
              <div className="kpi-label">Altman Z&apos; (özel imalat)</div>
              <div className="kpi-value mono">{s.altman_z1.toFixed(2)}</div>
              <div className="kpi-sub">{s.altman_z1_zone}</div>
            </div>

            <div className="kpi-card">
              <div className="kpi-label">Cari oran / Nakit döngüsü</div>
              <div className="kpi-value mono">{s.cari_oran.toFixed(2).replace('.', ',')}</div>
              <div className="kpi-sub">nakit döngüsü {s.nakit_dongusu} gün</div>
            </div>
          </div>

          {/* 5 Sub-Tabs */}
          <div className="card">
            <div className="tabs-bar" style={{ marginBottom: 14 }}>
              {[
                { id: 'karne' as const, label: 'Finansal Karne' },
                { id: 'dupont' as const, label: 'Oranlar & DuPont' },
                { id: 'altman' as const, label: 'Altman Z' },
                { id: 'calisma' as const, label: 'Çalışma Sermayesi & Riskler' },
                { id: 'grafik' as const, label: 'Grafikler' },
              ].map((t) => (
                <button key={t.id} className={`tab-btn ${subTab === t.id ? 'active' : ''}`} onClick={() => setSubTab(t.id)}>
                  {t.label}
                </button>
              ))}
            </div>

            {/* SUB-TAB 1: FİNANSAL KARNE (12-Criterion Table) */}
            {subTab === 'karne' && (
              <>
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Kriter</th>
                        <th className="num-col">Değer</th>
                        <th className="num-col">Puan</th>
                        <th className="num-col">Ağırlık</th>
                        <th>Not</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.scorecard.map((row: any) => (
                        <tr
                          key={row.key}
                          className={
                            row.status === 'good'
                              ? 'row-good'
                              : row.status === 'warn'
                              ? 'row-urgent'
                              : ''
                          }
                        >
                          <td style={{ fontWeight: 600 }}>{row.label}</td>
                          <td className="num-col" style={{ fontWeight: 700 }}>{row.display}</td>
                          <td className="num-col" style={{ fontWeight: 700 }}>{row.score}</td>
                          <td className="num-col">{row.weight}</td>
                          <td className="helper-note">{row.note}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="helper-note" style={{ marginTop: 12 }}>
                  Not: Karne iç değerlendirme amaçlıdır; bankaların kendi puanlama kriterleri, sektör ve teminat değerlendirmeleri farklıdır. Eşikler <span className="mono">core/kredi.py</span> içindeki <span className="mono">KRİTERLER</span> listesinden düzenlenebilir.
                </div>
              </>
            )}

            {/* SUB-TAB 2: ORANLAR & DUPONT */}
            {subTab === 'dupont' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="formula-banner">
                  <span>DuPont ROE =</span>
                  <span className="text-green">Net Kâr Marjı (%{data.dupont.net_kar_marji_pct})</span>
                  <span>×</span>
                  <span className="text-cyan">Aktif Devir Hızı ({data.dupont.aktif_devir_hizi}x)</span>
                  <span>×</span>
                  <span className="text-purple">Finansal Kaldıraç ({data.dupont.finansal_kaldirac}x)</span>
                  <span>=</span>
                  <span className="mono text-green" style={{ fontSize: 16 }}>%{data.dupont.roe_pct}</span>
                </div>

                <div className="kpi-grid-4">
                  <div className="kpi-card">
                    <div className="kpi-label">Brüt Kâr Marjı</div>
                    <div className="kpi-value mono text-green">%{data.dupont.brut_kar_marji_pct}</div>
                  </div>
                  <div className="kpi-card">
                    <div className="kpi-label">FAVÖK Marjı</div>
                    <div className="kpi-value mono text-cyan">%{data.dupont.favok_marji_pct}</div>
                  </div>
                  <div className="kpi-card">
                    <div className="kpi-label">Aktif Kârlılığı (ROA)</div>
                    <div className="kpi-value mono text-purple">%{data.dupont.roa_pct}</div>
                  </div>
                  <div className="kpi-card">
                    <div className="kpi-label">Özkaynak Kârlılığı (ROE)</div>
                    <div className="kpi-value mono text-green">%{data.dupont.roe_pct}</div>
                  </div>
                </div>
              </div>
            )}

            {/* SUB-TAB 3: ALTMAN Z */}
            {subTab === 'altman' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="helper-note">
                  Altman Z&apos;&apos; (KOBİ / İmalat Dışı): <strong>≥ 2,60 Güvenli</strong> · 1,10–2,60 Gri Bölge · &lt; 1,10 Riskli
                </div>
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Bileşen</th>
                        <th>Tanım</th>
                        <th className="num-col">Oran Değeri</th>
                        <th className="num-col">Z&apos;&apos; Katsayı</th>
                        <th className="num-col">Z&apos;&apos; Katkı</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.altman.components.map((c: any) => (
                        <tr key={c.code}>
                          <td className="mono" style={{ fontWeight: 700 }}>{c.code}</td>
                          <td>{c.name}</td>
                          <td className="num-col">{c.value.toFixed(4)}</td>
                          <td className="num-col">{c.w_z2.toFixed(2)}</td>
                          <td className="num-col text-green" style={{ fontWeight: 700 }}>{c.contrib_z2.toFixed(2)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* SUB-TAB 4: ÇALIŞMA SERMAYESİ & RİSKLER */}
            {subTab === 'calisma' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="kpi-grid-4">
                  <div className="kpi-card">
                    <div className="kpi-label">Net Çalışma Sermayesi</div>
                    <div className="kpi-value mono text-green">{fmtTL(data.working_capital.net_calisma_sermayesi)}</div>
                    <div className="kpi-sub">Dönen − KVYK (TL)</div>
                  </div>
                  <div className="kpi-card">
                    <div className="kpi-label">Alacak Tahsil Süresi</div>
                    <div className="kpi-value mono">{data.working_capital.alacak_gun} gün</div>
                  </div>
                  <div className="kpi-card">
                    <div className="kpi-label">Stok Devir Süresi</div>
                    <div className="kpi-value mono">{data.working_capital.stok_gun} gün</div>
                  </div>
                  <div className="kpi-card">
                    <div className="kpi-label">Borç Ödeme Süresi</div>
                    <div className="kpi-value mono">{data.working_capital.borc_gun} gün</div>
                  </div>
                </div>

                {data.working_capital.risks.map((rk: any, idx: number) => (
                  <div
                    key={idx}
                    className={`alert-banner ${rk.level === 'ok' ? 'alert-green' : 'alert-amber'}`}
                  >
                    {rk.level === 'ok' ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
                    <div>
                      <strong>{rk.title}:</strong> {rk.detail}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* SUB-TAB 5: GRAFİKLER */}
            {subTab === 'grafik' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ fontWeight: 700 }}>12 Kriter Puan Dağılımı (100 üzerinden)</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {data.scorecard.map((item: any) => (
                    <div key={item.key} style={{ display: 'grid', gridTemplateColumns: '230px 1fr 56px', gap: 10, alignItems: 'center' }}>
                      <span style={{ fontSize: 12.5 }}>{item.label}</span>
                      <div style={{ height: 12, background: 'var(--bg-card-2)', borderRadius: 999, overflow: 'hidden', border: '1px solid var(--border)' }}>
                        <div
                          style={{
                            width: `${item.score}%`,
                            height: '100%',
                            background: item.score >= 80 ? 'var(--green)' : item.score >= 55 ? 'var(--amber)' : 'var(--red)',
                            borderRadius: 999,
                            transition: 'width 0.35s ease',
                          }}
                        />
                      </div>
                      <span className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{item.score}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
