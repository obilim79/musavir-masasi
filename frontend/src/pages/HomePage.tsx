import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  ArrowLeftRight,
  BarChart3,
  Briefcase,
  Building2,
  CheckCircle2,
  AlertTriangle,
  Hourglass,
  Landmark,
  Receipt,
  Smartphone,
} from 'lucide-react';
import { apiJson, fmtTL, type Firm } from '../api/client';
import type { RouteId } from '../components/Sidebar';

interface HomePageProps {
  activeFirm: Firm | undefined;
  firms: Firm[];
  period: string;
  onNavigate: (route: RouteId) => void;
}

export const HomePage: React.FC<HomePageProps> = ({ activeFirm, firms, period, onNavigate }) => {
  const [kronosStats, setKronosStats] = useState<any>(null);
  const [buroStats, setBuroStats] = useState<any>(null);

  useEffect(() => {
    if (!activeFirm) return;
    apiJson<any>(`/api/kronos/${activeFirm.id}/overview?period=${period}`)
      .then(setKronosStats)
      .catch(() => null);
    apiJson<any>(`/api/buro/pano?period=${period}`)
      .then(setBuroStats)
      .catch(() => null);
  }, [activeFirm, period]);

  const bankPreview = (kronosStats?.bank_transactions || []).slice(0, 5);

  return (
    <div className="page-stack">
      <div className="kronos-hero">
        <div className="kronos-banner">
          <img src="/kronos-mascot.jpg" alt="Kronos Muhasebe Ajanı" className="kronos-avatar" />
          <div style={{ flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <h1 style={{ margin: 0, fontSize: 19, fontWeight: 800 }}>Müşavir Masası</h1>
              <span className="pill pill-purple">Faz 1 · Tam Çekirdek</span>
            </div>
            <p style={{ margin: '0 0 8px', color: 'var(--text-secondary)', fontSize: 13 }}>
              Dosyadan fişe üç adım: hesap planını yükleyin, banka/fatura veya mizanı bırakın, Luca uyumlu fiş Excel&apos;ini alın. Verileriniz %100 yerel SQLite veritabanınızda tutulur.
            </p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button className="btn btn-primary btn-sm" onClick={() => onNavigate('kronos')}>
                <Hourglass size={14} /> Kronos&apos;u Aç
              </button>
              <button className="btn btn-green btn-sm" onClick={() => onNavigate('donem-sonu')}>
                <Receipt size={14} /> Dönem Sonu Sihirbazı
              </button>
              <button className="btn btn-sm" onClick={() => onNavigate('firma-merkezi')}>
                <Building2 size={14} /> Mizan / Hesap Planı
              </button>
            </div>
          </div>
        </div>

        <div className="kpi-grid-2">
          <div className="kpi-card">
            <div className="kpi-label"><Building2 size={14} className="text-purple" /> Kayıtlı Mükellefler</div>
            <div className="kpi-value">{firms.length}</div>
            <div className="kpi-sub">Aktif: {activeFirm?.short_name || '—'}</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label"><Hourglass size={14} className="text-amber" /> Onay Bekleyen Fatura</div>
            <div className="kpi-value text-amber">{kronosStats?.kpis?.pending_account ?? 0}</div>
            <div className="kpi-sub">{kronosStats?.kpis?.period_invoices ?? 0} dönem belgesi</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label"><Briefcase size={14} className="text-red" /> Yaklaşan Beyan (3 gün)</div>
            <div className="kpi-value text-amber">{buroStats?.urgent_count ?? 0}</div>
            <div className="kpi-sub">{buroStats?.missing_docs_count ?? 0} mükellefin belgesi eksik</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label"><ArrowLeftRight size={14} className="text-green" /> Banka Virman Eşleşmesi</div>
            <div className="kpi-value text-green">{kronosStats?.bank_summary?.virman_pairs ?? 0}</div>
            <div className="kpi-sub">{kronosStats?.bank_summary?.unmatched ?? 0} satır onay bekliyor</div>
          </div>
        </div>
      </div>

      {/* Quick-launch 5 core modules */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
        {[
          {
            id: 'kronos' as RouteId,
            icon: Hourglass,
            title: 'Kronos · Fatura & Banka',
            desc: 'UBL-TR XML/Excel fatura işleme, öğrenen VKN kuralları, çoklu banka ekstresi ve otomatik virman eşleştirme.',
            badge: 'Aktif',
            color: 'var(--accent-text)',
          },
          {
            id: 'donem-sonu' as RouteId,
            icon: Receipt,
            title: 'Dönem Sonu Sihirbazı',
            desc: '391/191/190/360 KDV mahsubu, 7/A gider yansıtma, dönem sonu kontroller, PDF mükellef raporu ve Luca Excel.',
            badge: '3 Adım',
            color: 'var(--amber-text)',
          },
          {
            id: 'buro' as RouteId,
            icon: Briefcase,
            title: 'Büro Yönetimi Panosu',
            desc: 'Ay ay belge/kayıt/beyanname tikleme, 3 gün kala sarı uyarı, aidat takibi, WhatsApp mesajları ve buro.json yedek.',
            badge: '6 Sekme',
            color: 'var(--blue-text)',
          },
          {
            id: 'kredi' as RouteId,
            icon: BarChart3,
            title: 'Kredi Karnesi (Altman · DuPont)',
            desc: '12 kriterli ağırlıklı puanlama, Altman Z\'/Z\'\', DuPont ROE ayrıştırması, nakit döngüsü ve Excel raporu.',
            badge: 'Analiz',
            color: 'var(--cyan-text)',
          },
          {
            id: 'mukellef' as RouteId,
            icon: Smartphone,
            title: 'Mükellef Mobil Uygulaması',
            desc: 'Belge talebi, anlık fotoğraf/dosya yükleme, aylık vergi/SGK ödeme özeti ve büro-mükellef mesajlaşması.',
            badge: 'Canlı Senkron',
            color: 'var(--green-text)',
          },
        ].map((m) => (
          <div
            key={m.id}
            className="card"
            style={{ cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 8 }}
            onClick={() => onNavigate(m.id)}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <m.icon size={20} style={{ color: m.color }} />
              <span className="pill pill-slate">{m.badge}</span>
            </div>
            <div style={{ fontWeight: 700, fontSize: 14.5 }}>{m.title}</div>
            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', flex: 1 }}>{m.desc}</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, fontWeight: 600, color: 'var(--accent-text)' }}>
              Modülü aç <ArrowRight size={13} />
            </div>
          </div>
        ))}
      </div>

      {/* Hero Banka İşleme Live Card (faithful to musavirmasasi.com homepage visual) */}
      <div className="card">
        <div className="toolbar-row" style={{ marginBottom: 12 }}>
          <Landmark size={18} className="text-purple" />
          <div>
            <div style={{ fontWeight: 700, fontSize: 14.5 }}>Banka İşleme · Canlı Önizleme</div>
            <div className="helper-note">
              {period} · Çoklu banka ekstresi birlikte işlenir, karşılıklı virmanlar otomatik tek fişe bağlanır
            </div>
          </div>
          <div className="spacer" />
          <span className="pill pill-purple">
            ⇄ {kronosStats?.bank_summary?.virman_pairs ?? 0} karşılıklı virman otomatik çözüldü
          </span>
          <button className="btn btn-primary btn-sm" onClick={() => onNavigate('kronos-banka')}>
            Tüm Banka Hareketleri
          </button>
        </div>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Durum</th>
                <th>Açıklama</th>
                <th>Banka</th>
                <th>Eşleşen Hesap</th>
                <th className="num-col">Tutar (TL)</th>
              </tr>
            </thead>
            <tbody>
              {bankPreview.map((tx: any) => (
                <tr key={tx.id} className={tx.match_status === 'virman' ? 'row-virman' : ''}>
                  <td>
                    {tx.match_status === 'virman' ? (
                      <span className="pill pill-purple">⇄ Virman</span>
                    ) : tx.match_status === 'matched' ? (
                      <span className="pill pill-green"><CheckCircle2 size={12} /> Eşleşti</span>
                    ) : (
                      <span className="pill pill-amber"><AlertTriangle size={12} /> Hesap seçin</span>
                    )}
                  </td>
                  <td>
                    <div style={{ fontWeight: 600 }}>{tx.description}</div>
                    <div className="helper-note">{tx.note}</div>
                  </td>
                  <td className="mono">{tx.bank_name} ({tx.bank_account_code})</td>
                  <td className="mono">
                    {tx.match_status === 'virman'
                      ? `${tx.bank_account_code.slice(0, 6)} ⇄ ${tx.matched_account.slice(0, 6)}`
                      : tx.matched_account || '—'}
                  </td>
                  <td className={`num-col ${tx.amount >= 0 ? 'text-green' : ''}`}>
                    {fmtTL(Math.abs(tx.amount))}
                  </td>
                </tr>
              ))}
              {bankPreview.length === 0 && (
                <tr>
                  <td colSpan={5} className="center-col helper-note" style={{ padding: 20 }}>
                    Seçili firma için banka ekstresi kaydı bulunmuyor. Banka &amp; e-Fatura ekranından yükleyebilirsiniz.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
