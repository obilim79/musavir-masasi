import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { computeEMufettis, computeKrediKarnesi, computeKurganRisk } from '../engines/accounting';
import { downloadTextFile, exportGenericExcel, parseMizanFile } from '../engines/files';
import { fmtTL } from '../engines/format';
import { useAppStore } from '../store/AppContext';
import type { Firm } from '../store/types';

interface AnalizDenetimPageProps {
  activeFirm: Firm | undefined;
  period: string;
  onToast: (msg: string) => void;
}

export const AnalizDenetimPage: React.FC<AnalizDenetimPageProps> = ({ activeFirm, period, onToast }) => {
  const { state, getFirmAccounts, replaceMizan, addBlacklist, deleteBlacklist } = useAppStore();
  const [mainMode, setMainMode] = useState<'kredi' | 'emufettis' | 'kurgan'>('kredi');
  const [annualize, setAnnualize] = useState(true);
  const [subTab, setSubTab] = useState<'karne' | 'dupont' | 'altman' | 'calisma' | 'grafik'>('karne');
  const [blVkn, setBlVkn] = useState('');
  const [blName, setBlName] = useState('');
  const [blReason, setBlReason] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const accounts = activeFirm ? getFirmAccounts(activeFirm.id, period) : [];
  const firmInvs = state.invoices.filter((i) => i.firm_id === activeFirm?.id && i.period === period);

  const kredi = useMemo(
    () => (accounts.length ? computeKrediKarnesi(accounts, period, annualize) : null),
    [accounts, period, annualize]
  );
  const mufettis = useMemo(() => computeEMufettis(accounts), [accounts]);
  const kurganRows = useMemo(() => computeKurganRisk(firmInvs, state.blacklist), [firmInvs, state.blacklist]);

  const handleUploadMizan = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeFirm) return;
    try {
      const rows = await parseMizanFile(file, activeFirm.id, period);
      replaceMizan(activeFirm.id, period, rows);
      onToast(`${rows.length} hesaplı mizan yüklendi; Kredi Karnesi ve E-Müfettiş güncellendi.`);
    } catch (err: any) {
      onToast(`Hata: ${err.message}`);
    } finally {
      e.target.value = '';
    }
  };

  const handleExportKrediExcel = () => {
    if (!kredi || !activeFirm) return;
    exportGenericExcel(
      [
        {
          name: 'Finansal Karne',
          rows: [
            [`KREDİ KARNESİ (ALTMAN · DUPONT) — ${activeFirm.name} (${period})`],
            ['Kriter', 'Değer', 'Puan', 'Ağırlık', 'Not'],
            ...kredi.scorecard.map((r) => [r.label, r.display, r.score, r.weight, r.note]),
          ],
        },
        {
          name: 'DuPont ve Altman',
          rows: [
            ['Metrik', 'Değer'],
            ['Kredi Notu', `${kredi.summary.grade} (${kredi.summary.score}/100)`],
            ['Net Kâr Marjı (%)', kredi.dupont.net_kar_marji_pct],
            ['FAVÖK Marjı (%)', kredi.dupont.favok_marji_pct],
            ['Aktif Devir Hızı', kredi.dupont.aktif_devir_hizi],
            ['Finansal Kaldıraç', kredi.dupont.finansal_kaldirac],
            ['ROA (%)', kredi.dupont.roa_pct],
            ['ROE (%)', kredi.dupont.roe_pct],
            ["Altman Z''", kredi.altman.z2],
            ["Altman Z'", kredi.altman.z1],
          ],
        },
      ],
      `kredi_karnesi_${period}.xlsx`
    );
    onToast('Kredi Karnesi Excel raporu indirildi.');
  };

  const handleDownloadKurganDraft = (row: (typeof kurganRows)[number]) => {
    const inv = row.invoice;
    const text = [
      'VERGİ DENETİM KURULU / VERGİ DAİRESİ MÜDÜRLÜĞÜNE',
      `Konu: VDK 18.04.2025 KURGAN / Alış Faturası İzah ve Tevsik Dosyası`,
      '',
      `Mükellef: ${activeFirm?.name || ''} (VKN: ${activeFirm?.vkn || ''})`,
      `İncelenen Tedarikçi: ${inv.counterparty} (VKN: ${inv.vkn})`,
      `Belge No / Tarih: ${inv.doc_no} / ${inv.date}`,
      `Matrah: ${fmtTL(inv.subtotal, true)} | KDV: ${fmtTL(inv.vat_amount, true)} | Toplam: ${fmtTL(inv.total_amount, true)}`,
      '',
      '1. TESPİT EDİLEN RİSK SİNYALLERİ:',
      ...row.reasons.map((r, i) => `   ${i + 1}) ${r}`),
      '',
      '2. İBRAZ EDİLECEK KANIT VE TEVSİK BELGELERİ KONTROL LİSTESİ:',
      '   [ ] Banka EFT/Havale dekontu veya çek fotokopisi (tevsik belgesi)',
      '   [ ] Sevk irsaliyesi / e-İrsaliye ve taşıma faturası',
      '   [ ] Depo giriş fişi / kantar tartım tutanağı / stok kartı hareketi',
      '   [ ] Tedarikçi ile yapılan sözleşme, sipariş yazışması veya e-posta kayıtları',
      '',
      'Bilgilerinize arz ederiz.',
      `${activeFirm?.name || ''}`,
    ].join('\n');
    downloadTextFile(text, `KURGAN_Izah_Taslagi_${inv.doc_no}.doc`, 'application/msword;charset=utf-8');
    onToast('KURGAN izah / savunma taslağı (.doc) indirildi.');
  };

  return (
    <div className="page-stack">
      <div className="card card-compact">
        <div className="toolbar-row">
          <div className="tabs-bar">
            <button className={`tab-btn ${mainMode === 'kredi' ? 'active' : ''}`} onClick={() => setMainMode('kredi')}>
              <BarChart3 size={13} style={{ verticalAlign: '-2px', marginRight: 5 }} />
              Kredi Karnesi (Altman · DuPont)
            </button>
            <button className={`tab-btn ${mainMode === 'emufettis' ? 'active' : ''}`} onClick={() => setMainMode('emufettis')}>
              <ShieldAlert size={13} style={{ verticalAlign: '-2px', marginRight: 5 }} />
              E-Müfettiş Simülatörü (VDK)
            </button>
            <button className={`tab-btn ${mainMode === 'kurgan' ? 'active' : ''}`} onClick={() => setMainMode('kurgan')}>
              <ShieldCheck size={13} style={{ verticalAlign: '-2px', marginRight: 5 }} />
              Alış Risk Taraması / KURGAN
            </button>
          </div>
          <div className="spacer" />
          <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" style={{ display: 'none' }} onChange={handleUploadMizan} />
          <button className="btn btn-primary btn-sm" onClick={() => fileRef.current?.click()}>
            <Upload size={13} /> Mizan Yükle
          </button>
        </div>
      </div>

      {/* MODE 1: KREDİ KARNESİ */}
      {mainMode === 'kredi' && (
        <>
          <div className="card card-compact">
            <div className="toolbar-row">
              <span className="helper-note" style={{ fontSize: 12.5 }}>
                <strong>{activeFirm?.name}</strong> · {accounts.length} hesap · firma kaydından açıldı
              </span>
              <div className="spacer" />
              <label className="checkbox-label">
                <input type="checkbox" checked={annualize} onChange={(e) => setAnnualize(e.target.checked)} />
                Yıllıklandır (kısmi dönem mizanı)
              </label>
              <button className="btn btn-amber" disabled={!kredi} onClick={handleExportKrediExcel}>
                <FileSpreadsheet size={14} /> Excel Raporu
              </button>
            </div>
          </div>

          {!kredi ? (
            <div className="card"><div className="alert-banner alert-amber"><AlertTriangle size={16} /> Bu firma için mizan bulunamadı. Yukarıdan mizan yükleyin.</div></div>
          ) : (
            <>
              <div className="kpi-grid-4">
                <div className="kpi-card">
                  <div className="kpi-label">Kredi notu (iç değerlendirme)</div>
                  <div className={`kpi-value ${kredi.summary.score >= 80 ? 'text-green' : kredi.summary.score >= 60 ? 'text-amber' : 'text-red'}`}>
                    {kredi.summary.grade} ({kredi.summary.score}/100)
                  </div>
                  <div className="kpi-sub">{kredi.summary.grade_label}</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Altman Z&apos;&apos; (imalat dışı / KOBİ)</div>
                  <div className={`kpi-value mono ${kredi.summary.altman_z2 >= 2.6 ? 'text-green' : 'text-amber'}`}>
                    {kredi.summary.altman_z2.toFixed(2)}
                  </div>
                  <div className="kpi-sub">{kredi.summary.altman_z2_zone}</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Altman Z&apos; (özel imalat)</div>
                  <div className="kpi-value mono">{kredi.summary.altman_z1.toFixed(2)}</div>
                  <div className="kpi-sub">{kredi.summary.altman_z1_zone}</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Cari oran / Nakit döngüsü</div>
                  <div className="kpi-value mono">{kredi.summary.cari_oran.toFixed(2).replace('.', ',')}</div>
                  <div className="kpi-sub">nakit döngüsü {kredi.summary.nakit_dongusu} gün</div>
                </div>
              </div>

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

                {subTab === 'karne' && (
                  <>
                    <div className="table-wrap">
                      <table className="data-table">
                        <thead>
                          <tr><th>Kriter</th><th className="num-col">Değer</th><th className="num-col">Puan</th><th className="num-col">Ağırlık</th><th>Not</th></tr>
                        </thead>
                        <tbody>
                          {kredi.scorecard.map((row) => (
                            <tr key={row.key} className={row.status === 'good' ? 'row-good' : row.status === 'warn' ? 'row-urgent' : ''}>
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
                      Not: Karne iç değerlendirme amaçlıdır; eşikler <span className="mono">src/engines/accounting.ts</span> içindeki <span className="mono">KRİTERLER</span> listesinden düzenlenebilir.
                    </div>
                  </>
                )}

                {subTab === 'dupont' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    <div className="formula-banner">
                      <span>DuPont ROE =</span>
                      <span className="text-green">Net Kâr Marjı (%{kredi.dupont.net_kar_marji_pct})</span>
                      <span>×</span>
                      <span className="text-cyan">Aktif Devir Hızı ({kredi.dupont.aktif_devir_hizi}x)</span>
                      <span>×</span>
                      <span className="text-purple">Finansal Kaldıraç ({kredi.dupont.finansal_kaldirac}x)</span>
                      <span>=</span>
                      <span className="mono text-green" style={{ fontSize: 16 }}>%{kredi.dupont.roe_pct}</span>
                    </div>
                    <div className="kpi-grid-4">
                      <div className="kpi-card"><div className="kpi-label">Brüt Kâr Marjı</div><div className="kpi-value mono text-green">%{kredi.dupont.brut_kar_marji_pct}</div></div>
                      <div className="kpi-card"><div className="kpi-label">FAVÖK Marjı</div><div className="kpi-value mono text-cyan">%{kredi.dupont.favok_marji_pct}</div></div>
                      <div className="kpi-card"><div className="kpi-label">Aktif Kârlılığı (ROA)</div><div className="kpi-value mono text-purple">%{kredi.dupont.roa_pct}</div></div>
                      <div className="kpi-card"><div className="kpi-label">Özkaynak Kârlılığı (ROE)</div><div className="kpi-value mono text-green">%{kredi.dupont.roe_pct}</div></div>
                    </div>
                  </div>
                )}

                {subTab === 'altman' && (
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr><th>Bileşen</th><th>Tanım</th><th className="num-col">Oran</th><th className="num-col">Z&apos;&apos; Katsayı</th><th className="num-col">Z&apos;&apos; Katkı</th></tr>
                      </thead>
                      <tbody>
                        {kredi.altman.components.map((c) => (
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
                )}

                {subTab === 'calisma' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div className="kpi-grid-4">
                      <div className="kpi-card"><div className="kpi-label">Net Çalışma Sermayesi</div><div className="kpi-value mono text-green">{fmtTL(kredi.working_capital.net_calisma_sermayesi)}</div></div>
                      <div className="kpi-card"><div className="kpi-label">Alacak Tahsil Süresi</div><div className="kpi-value mono">{kredi.working_capital.alacak_gun} gün</div></div>
                      <div className="kpi-card"><div className="kpi-label">Stok Devir Süresi</div><div className="kpi-value mono">{kredi.working_capital.stok_gun} gün</div></div>
                      <div className="kpi-card"><div className="kpi-label">Borç Ödeme Süresi</div><div className="kpi-value mono">{kredi.working_capital.borc_gun} gün</div></div>
                    </div>
                    {kredi.working_capital.risks.map((rk, i) => (
                      <div key={i} className={`alert-banner ${rk.level === 'ok' ? 'alert-green' : 'alert-amber'}`}>
                        {rk.level === 'ok' ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
                        <div><strong>{rk.title}:</strong> {rk.detail}</div>
                      </div>
                    ))}
                  </div>
                )}

                {subTab === 'grafik' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {kredi.scorecard.map((item) => (
                      <div key={item.key} style={{ display: 'grid', gridTemplateColumns: '230px 1fr 56px', gap: 10, alignItems: 'center' }}>
                        <span style={{ fontSize: 12.5 }}>{item.label}</span>
                        <div style={{ height: 12, background: 'var(--bg-card-2)', borderRadius: 999, overflow: 'hidden', border: '1px solid var(--border)' }}>
                          <div style={{ width: `${item.score}%`, height: '100%', background: item.score >= 80 ? 'var(--green)' : item.score >= 55 ? 'var(--amber)' : 'var(--red)' }} />
                        </div>
                        <span className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{item.score}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </>
      )}

      {/* MODE 2: FAZ 2 E-MÜFETTİŞ SİMÜLATÖRÜ */}
      {mainMode === 'emufettis' && (
        <div className="page-stack">
          <div className="kpi-grid-4">
            <div className="kpi-card">
              <div className="kpi-label">E-Müfettiş Risk Skoru</div>
              <div className={`kpi-value mono ${mufettis.riskScore >= 50 ? 'text-red' : mufettis.riskScore >= 20 ? 'text-amber' : 'text-green'}`}>
                {mufettis.riskScore}/100
              </div>
              <div className="kpi-sub">{mufettis.riskScore < 20 ? 'Düşük İnceleme Riski' : 'Önlem Önerilir'}</div>
            </div>
            <div className="kpi-card"><div className="kpi-label">Yüksek Risk Bulgusu</div><div className="kpi-value text-red">{mufettis.highCount}</div></div>
            <div className="kpi-card"><div className="kpi-label">Orta Risk / İzleme</div><div className="kpi-value text-amber">{mufettis.medCount}</div></div>
            <div className="kpi-card"><div className="kpi-label">Taranan Hesap</div><div className="kpi-value mono">{accounts.length}</div></div>
          </div>

          <div className="card">
            <h2 style={{ margin: '0 0 12px', fontSize: 15 }}>VDK Mizan Denetim Bulguları ({activeFirm?.short_name})</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {mufettis.findings.map((f) => (
                <div
                  key={f.code}
                  className="card card-compact"
                  style={{
                    background: f.severity === 'high' ? 'var(--red-soft)' : f.severity === 'medium' ? 'var(--amber-row)' : 'var(--green-row)',
                  }}
                >
                  <div className="toolbar-row" style={{ marginBottom: 4 }}>
                    <span className="mono" style={{ fontWeight: 800 }}>{f.code}</span>
                    <span style={{ fontWeight: 700 }}>{f.title}</span>
                    <div className="spacer" />
                    <span className="mono" style={{ fontWeight: 700 }}>{f.metric}</span>
                    <span className={`pill ${f.severity === 'high' ? 'pill-red' : f.severity === 'medium' ? 'pill-amber' : 'pill-green'}`}>
                      {f.severity === 'high' ? 'Yüksek Risk' : f.severity === 'medium' ? 'İzlenmeli' : 'Temiz'}
                    </span>
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>{f.detail}</div>
                  <div className="helper-note" style={{ marginTop: 4 }}><strong>Öneri:</strong> {f.advice}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* MODE 3: FAZ 2 KURGAN ALIŞ RİSK TARAMASI */}
      {mainMode === 'kurgan' && (
        <div className="page-stack">
          <div className="card">
            <h2 style={{ margin: '0 0 6px', fontSize: 15 }}>Alış Risk Taraması · KURGAN (VDK 18.04.2025 Kriterleri)</h2>
            <div className="helper-note" style={{ marginBottom: 12 }}>
              Kronos alış faturalarını tedarikçi sıklığı, 30.000 TL üzeri e-Arşiv tevsik sınırı ve büro kara/izleme listesine göre tarar; tek tıkla izah taslağı (.doc) oluşturur.
            </div>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr><th>Belge / Tarih</th><th>Tedarikçi / VKN</th><th className="num-col">Tutar</th><th>Risk Skoru</th><th>Tespitler</th><th className="center-col">Savunma</th></tr>
                </thead>
                <tbody>
                  {kurganRows.map((row) => (
                    <tr key={row.invoice.id} className={row.level === 'high' ? 'row-urgent' : ''}>
                      <td className="mono">
                        <div style={{ fontWeight: 600 }}>{row.invoice.doc_no}</div>
                        <div className="helper-note">{row.invoice.date}</div>
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{row.invoice.counterparty}</div>
                        <div className="mono helper-note">{row.invoice.vkn} · {row.invoice.doc_type}</div>
                      </td>
                      <td className="num-col" style={{ fontWeight: 700 }}>{fmtTL(row.invoice.total_amount)}</td>
                      <td>
                        <span className={`pill ${row.level === 'high' ? 'pill-red' : row.level === 'medium' ? 'pill-amber' : 'pill-green'}`}>
                          {row.score}/100 · {row.level === 'high' ? 'Yüksek' : row.level === 'medium' ? 'Orta' : 'Düşük'}
                        </span>
                      </td>
                      <td className="helper-note">{row.reasons.join(' · ')}</td>
                      <td className="center-col">
                        <button className="btn btn-sm btn-primary" onClick={() => handleDownloadKurganDraft(row)}>
                          <FileText size={13} /> Taslak (.doc)
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card">
            <h2 style={{ margin: '0 0 10px', fontSize: 15 }}>Büro Kara / İzleme Listesi</h2>
            <form
              className="toolbar-row"
              style={{ marginBottom: 12 }}
              onSubmit={(e) => {
                e.preventDefault();
                if (!blVkn.trim()) return;
                addBlacklist({ vkn: blVkn.trim(), name: blName.trim() || 'Riskli Tedarikçi', reason: blReason.trim() || 'Büro izleme listesi' });
                setBlVkn('');
                setBlName('');
                setBlReason('');
                onToast('VKN büro izleme listesine eklendi.');
              }}
            >
              <input className="input mono" style={{ width: 130 }} placeholder="VKN (10 hane)" value={blVkn} onChange={(e) => setBlVkn(e.target.value)} required />
              <input className="input" style={{ width: 220 }} placeholder="Tedarikçi Ünvanı" value={blName} onChange={(e) => setBlName(e.target.value)} />
              <input className="input" style={{ flex: 1 }} placeholder="Risk / izleme notu..." value={blReason} onChange={(e) => setBlReason(e.target.value)} />
              <button type="submit" className="btn btn-amber btn-sm"><Plus size={13} /> Listeye Ekle</button>
            </form>
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th>VKN</th><th>Ünvan</th><th>Not</th><th>Sil</th></tr></thead>
                <tbody>
                  {state.blacklist.map((b) => (
                    <tr key={b.id}>
                      <td className="mono" style={{ fontWeight: 700 }}>{b.vkn}</td>
                      <td style={{ fontWeight: 600 }}>{b.name}</td>
                      <td className="helper-note">{b.reason}</td>
                      <td><button className="btn btn-sm btn-danger" onClick={() => deleteBlacklist(b.id)}><Trash2 size={12} /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
