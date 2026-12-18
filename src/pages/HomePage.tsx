import React from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  BarChart3,
  Briefcase,
  Building2,
  Calculator,
  CheckCircle2,
  Factory,
  FileText,
  Hourglass,
  Landmark,
  Link2,
  Receipt,
  Smartphone,
  Target,
  TrendingDown,
  Zap,
} from 'lucide-react';
import { fmtTL } from '../engines/format';
import { useAppStore } from '../store/AppContext';
import type { Firm } from '../store/types';
import type { RouteId } from '../components/Sidebar';

interface HomePageProps {
  activeFirm: Firm | undefined;
  period: string;
  onNavigate: (route: RouteId) => void;
}

export const HomePage: React.FC<HomePageProps> = ({ activeFirm, period, onNavigate }) => {
  const { state } = useAppStore();
  const firmInvs = state.invoices.filter((i) => i.firm_id === activeFirm?.id && i.period === period);
  const pendingInvs = firmInvs.filter((i) => i.status === 'bekliyor').length;
  const bankTxs = state.bankTransactions.filter((b) => b.firm_id === activeFirm?.id && b.period === period);
  const virmanPairs = new Set(
    bankTxs.filter((b) => b.match_status === 'virman' && b.virman_pair_id).map((b) => [b.id, b.virman_pair_id!].sort((a, c) => a - c).join('-'))
  ).size;
  const unmatchedBank = bankTxs.filter((b) => b.match_status === 'unmatched').length;

  const urgentBuro = state.firms.filter((f) => {
    const tr = state.buroTracking.find((t) => t.firm_id === f.id && t.period === period);
    const hasDecl = f.responsibilities.some((r) => ['KDV 1', 'KDV 2', 'MuhSGK'].includes(r));
    return hasDecl && (!tr?.kdv_filed || !tr?.muhs_filed);
  }).length;

  const missingDocs = state.firms.filter((f) => {
    const tr = state.buroTracking.find((t) => t.firm_id === f.id && t.period === period);
    return !tr?.docs_received;
  }).length;

  const modules: { id: RouteId; icon: any; title: string; desc: string; badge: string; color: string }[] = [
    { id: 'kronos', icon: Hourglass, title: 'Kronos · Fatura & Banka', desc: 'UBL-TR XML/Excel fatura, öğrenen VKN kuralları, çoklu banka ekstresi ve otomatik virman.', badge: 'Ajan', color: 'var(--accent-text)' },
    { id: 'donem-sonu', icon: Receipt, title: 'Dönem Sonu Sihirbazı', desc: '391/191/190/360 KDV mahsubu, 7/A gider yansıtma, kontroller, PDF rapor ve Luca Excel.', badge: '3 Adım', color: 'var(--amber-text)' },
    { id: 'buro', icon: Briefcase, title: 'Büro Yönetimi Panosu', desc: 'Ay ay belge/beyanname takibi, 3 gün sarı uyarı, aidat, WhatsApp ve buro.json yedek/geri yükle.', badge: '6 Sekme', color: 'var(--blue-text)' },
    { id: 'analiz', icon: BarChart3, title: 'Kredi Karnesi · E-Müfettiş · KURGAN', desc: 'Altman Z\'/Z\'\', DuPont ROE, 12 kriter karne, VDK inceleme simülatörü ve KURGAN risk taraması.', badge: 'Denetim', color: 'var(--cyan-text)' },
    { id: 'hizli-fis', icon: Zap, title: 'Hızlı Fiş / Fatura', desc: 'Genel gider, Binek Oto 70/30 kısıtlama, Ticari Mal, Araç Satışı (254/257/679) ve Serbest Mahsup.', badge: '5 Şablon', color: 'var(--accent-text)' },
    { id: 'maliyet', icon: Factory, title: 'Maliyet Hesaplama', desc: 'Üretim maliyeti (4 fiş: 710-730→151→152→620), Ticari Mal SMM ve Ağaç/Kereste imalatı.', badge: 'Üretim', color: 'var(--amber-text)' },
    { id: 'amortisman', icon: TrendingDown, title: 'Amortisman (VUK 313-321)', desc: 'Normal, Azalan Bakiyeler ve Binek Oto Kıst amortisman tablosu + otomatik 257/268 Luca fişi.', badge: 'VUK', color: 'var(--cyan-text)' },
    { id: 'cari-virman', icon: Link2, title: 'Cari Virman', desc: '120 & 320 aynı cari mahsubu ve ters bakiye (340/159) otomatik virman tarayıcı.', badge: '120↔320', color: 'var(--blue-text)' },
    { id: 'tesvik', icon: Target, title: 'Teşvik & İşçilik', desc: 'SGK 5510/6111 teşvik tasarrufu, işe giriş-çıkış süre kontrolü ve İndirimli Kurumlar Vergisi.', badge: '2026', color: 'var(--green-text)' },
    { id: 'pdf', icon: FileText, title: 'PDF Araçları', desc: 'Tarayıcıda anlık PDF birleştirme, bölme/sayfa silme ve filigran ekleme (dosyalar sunucuya gitmez).', badge: 'Yerel', color: 'var(--red-text)' },
    { id: 'hesaplama', icon: Calculator, title: '8 Hesaplama Aracı (2026)', desc: 'KDV, Net↔Brüt Maaş, İşveren Maliyeti, Kıdem/İhbar, Gecikme Zammı/Adat, Reeskont, Damga.', badge: '8 Araç', color: 'var(--green-text)' },
    { id: 'mukellef', icon: Smartphone, title: 'Mükellef Mobil Uygulaması', desc: 'Belge talebi, dosya yükleme, aylık vergi/SGK özeti ve büro-mükellef canlı mesajlaşması.', badge: 'Canlı', color: 'var(--green-text)' },
  ];

  return (
    <div className="page-stack">
      <div className="kronos-hero">
        <div className="kronos-banner">
          <img src="/kronos-mascot.jpg" alt="Kronos" className="kronos-avatar" />
          <div style={{ flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <h1 style={{ margin: 0, fontSize: 19, fontWeight: 800 }}>Müşavir Masası</h1>
              <span className="pill pill-green">Tek Proje · Faz 1 + Faz 2 · %100 Yerel</span>
            </div>
            <p style={{ margin: '0 0 8px', color: 'var(--text-secondary)', fontSize: 13 }}>
              Ayrı sunucu kurulumu gerektirmez. Tüm Excel/XML/PDF işlemleri ve veritabanı doğrudan tarayıcınızda çalışır; verileriniz cihazınızda güvenle saklanır.
            </p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button className="btn btn-primary btn-sm" onClick={() => onNavigate('kronos')}>
                <Hourglass size={14} /> Kronos&apos;u Aç
              </button>
              <button className="btn btn-green btn-sm" onClick={() => onNavigate('donem-sonu')}>
                <Receipt size={14} /> Dönem Sonu Sihirbazı
              </button>
              <button className="btn btn-sm" onClick={() => onNavigate('hesaplama')}>
                <Calculator size={14} /> 2026 Hesaplama Araçları
              </button>
            </div>
          </div>
        </div>

        <div className="kpi-grid-2">
          <div className="kpi-card">
            <div className="kpi-label"><Building2 size={14} className="text-purple" /> Kayıtlı Mükellefler</div>
            <div className="kpi-value">{state.firms.length}</div>
            <div className="kpi-sub">Aktif: {activeFirm?.short_name || '—'}</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label"><Hourglass size={14} className="text-amber" /> Onay Bekleyen Fatura</div>
            <div className="kpi-value text-amber">{pendingInvs}</div>
            <div className="kpi-sub">{firmInvs.length} dönem belgesi</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label"><Briefcase size={14} className="text-red" /> Yaklaşan Beyan (3 gün)</div>
            <div className="kpi-value text-amber">{urgentBuro}</div>
            <div className="kpi-sub">{missingDocs} mükellefin belgesi eksik</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label"><ArrowLeftRight size={14} className="text-green" /> Banka Virman Eşleşmesi</div>
            <div className="kpi-value text-green">{virmanPairs}</div>
            <div className="kpi-sub">{unmatchedBank} satır onay bekliyor</div>
          </div>
        </div>
      </div>

      {/* All 12 active modules grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(245px, 1fr))', gap: 12 }}>
        {modules.map((m) => (
          <div
            key={m.id}
            className="card card-compact"
            style={{ cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 7 }}
            onClick={() => onNavigate(m.id)}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <m.icon size={19} style={{ color: m.color }} />
              <span className="pill pill-slate">{m.badge}</span>
            </div>
            <div style={{ fontWeight: 700, fontSize: 13.5 }}>{m.title}</div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)', flex: 1 }}>{m.desc}</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11.5, fontWeight: 600, color: 'var(--accent-text)' }}>
              Modülü aç <ArrowRight size={12} />
            </div>
          </div>
        ))}
      </div>

      {/* Live Banka Virman Card */}
      <div className="card">
        <div className="toolbar-row" style={{ marginBottom: 12 }}>
          <Landmark size={18} className="text-purple" />
          <div>
            <div style={{ fontWeight: 700, fontSize: 14.5 }}>Banka İşleme · Canlı Önizleme</div>
            <div className="helper-note">{period} · Çoklu banka ekstresi birlikte işlenir, karşılıklı virmanlar otomatik tek fişe bağlanır</div>
          </div>
          <div className="spacer" />
          <span className="pill pill-purple">⇄ {virmanPairs} karşılıklı virman otomatik çözüldü</span>
          <button className="btn btn-primary btn-sm" onClick={() => onNavigate('kronos-banka')}>Tüm Banka Hareketleri</button>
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
              {bankTxs.slice(0, 5).map((tx) => (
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
                  <td className={`num-col ${tx.amount >= 0 ? 'text-green' : ''}`}>{fmtTL(Math.abs(tx.amount))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
