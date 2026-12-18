import React from 'react';
import {
  BarChart3,
  Briefcase,
  Building2,
  Calculator,
  Factory,
  FileSpreadsheet,
  FileText,
  HelpCircle,
  Home,
  Hourglass,
  Landmark,
  Link2,
  Receipt,
  RefreshCw,
  Settings,
  Smartphone,
  Target,
  TrendingDown,
  Zap,
} from 'lucide-react';
import type { Firm } from '../store/types';

export type RouteId =
  | 'home'
  | 'firma-merkezi'
  | 'kronos'
  | 'kronos-banka'
  | 'donem-sonu'
  | 'buro'
  | 'analiz'
  | 'mukellef'
  | 'hizli-fis'
  | 'maliyet'
  | 'amortisman'
  | 'cari-virman'
  | 'tesvik'
  | 'pdf'
  | 'hesaplama';

interface SidebarProps {
  activeRoute: RouteId;
  firms: Firm[];
  activeFirmId: number;
  advisorName: string;
  version: string;
  onSelectFirm: (id: number) => void;
  onNavigate: (route: RouteId) => void;
  onOpenSettings: () => void;
  onOpenHelp: () => void;
  onResetDemo: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeRoute,
  firms,
  activeFirmId,
  advisorName,
  version,
  onSelectFirm,
  onNavigate,
  onOpenSettings,
  onOpenHelp,
  onResetDemo,
}) => {
  return (
    <aside className="sidebar" aria-label="Ana menü">
      <div className="sidebar-brand" onClick={() => onNavigate('home')}>
        <div className="brand-emblem">M</div>
        <div>
          <div className="brand-title">Müşavir Masası</div>
          <div className="brand-sub">Mali Müşavir Çalışma Masası</div>
        </div>
      </div>

      <div className="active-firm-card">
        <div className="active-firm-label">
          <span className="active-firm-dot" />
          AKTİF FİRMA
        </div>
        <select
          id="active-firm-select"
          className="firm-select"
          value={activeFirmId}
          onChange={(e) => onSelectFirm(Number(e.target.value))}
          aria-label="Aktif firma seçimi"
        >
          {firms.map((f) => (
            <option key={f.id} value={f.id}>
              {f.short_name}
            </option>
          ))}
        </select>
      </div>

      <nav className="sidebar-nav">
        <button id="nav-home" className={`nav-item ${activeRoute === 'home' ? 'active' : ''}`} onClick={() => onNavigate('home')}>
          <Home size={16} />
          <span>Ana Sayfa</span>
        </button>

        <button id="nav-firma-merkezi" className={`nav-item ${activeRoute === 'firma-merkezi' ? 'active' : ''}`} onClick={() => onNavigate('firma-merkezi')}>
          <Building2 size={16} />
          <span>Firma Merkezi</span>
          <span className="nav-badge">{firms.length}</span>
        </button>

        <button id="nav-kronos" className={`nav-item ${activeRoute === 'kronos' ? 'active' : ''}`} onClick={() => onNavigate('kronos')}>
          <Hourglass size={16} />
          <span>Kronos</span>
          <span className="nav-badge accent">Ajan</span>
        </button>

        <div className="nav-section-title">Büro &amp; Mükellef</div>

        <button id="nav-buro" className={`nav-item ${activeRoute === 'buro' ? 'active' : ''}`} onClick={() => onNavigate('buro')}>
          <Briefcase size={16} />
          <span>Büro Yönetimi</span>
        </button>

        <button id="nav-mukellef" className={`nav-item ${activeRoute === 'mukellef' ? 'active-green' : ''}`} onClick={() => onNavigate('mukellef')}>
          <Smartphone size={16} />
          <span>Mükellef Uygulaması</span>
        </button>

        <div className="nav-section-title">Araçlar</div>

        <button id="nav-donem-sonu" className={`nav-item ${activeRoute === 'donem-sonu' ? 'active-amber' : ''}`} onClick={() => onNavigate('donem-sonu')}>
          <Receipt size={16} />
          <span>KDV &amp; Beyanname</span>
        </button>

        <button id="nav-analiz" className={`nav-item ${activeRoute === 'analiz' ? 'active-cyan' : ''}`} onClick={() => onNavigate('analiz')}>
          <BarChart3 size={16} />
          <span>Analiz &amp; Denetim</span>
        </button>

        <button id="nav-banka" className={`nav-item ${activeRoute === 'kronos-banka' ? 'active' : ''}`} onClick={() => onNavigate('kronos-banka')}>
          <Landmark size={16} />
          <span>Banka &amp; e-Fatura</span>
        </button>

        <button id="nav-hizli-fis" className={`nav-item ${activeRoute === 'hizli-fis' ? 'active' : ''}`} onClick={() => onNavigate('hizli-fis')}>
          <Zap size={16} />
          <span>Hızlı Fiş / Fatura</span>
        </button>

        <button id="nav-maliyet" className={`nav-item ${activeRoute === 'maliyet' ? 'active' : ''}`} onClick={() => onNavigate('maliyet')}>
          <Factory size={16} />
          <span>Maliyet Hesaplama</span>
        </button>

        <button id="nav-amortisman" className={`nav-item ${activeRoute === 'amortisman' ? 'active' : ''}`} onClick={() => onNavigate('amortisman')}>
          <TrendingDown size={16} />
          <span>Amortisman</span>
        </button>

        <button id="nav-cari-virman" className={`nav-item ${activeRoute === 'cari-virman' ? 'active' : ''}`} onClick={() => onNavigate('cari-virman')}>
          <Link2 size={16} />
          <span>Cari Virman</span>
        </button>

        <button id="nav-tesvik" className={`nav-item ${activeRoute === 'tesvik' ? 'active' : ''}`} onClick={() => onNavigate('tesvik')}>
          <Target size={16} />
          <span>Teşvik &amp; İşçilik</span>
        </button>

        <button id="nav-pdf" className={`nav-item ${activeRoute === 'pdf' ? 'active' : ''}`} onClick={() => onNavigate('pdf')}>
          <FileText size={16} />
          <span>PDF Araçları</span>
        </button>

        <button id="nav-hesaplama" className={`nav-item ${activeRoute === 'hesaplama' ? 'active-green' : ''}`} onClick={() => onNavigate('hesaplama')}>
          <Calculator size={16} />
          <span>Hesaplama Araçları</span>
        </button>
      </nav>

      <div className="sidebar-footer">
        <div className="sidebar-util-row">
          <button className="util-btn" onClick={onResetDemo} title="Örnek verileri sıfırla">
            <RefreshCw size={13} />
            Sıfırla
          </button>
          <button className="util-btn" onClick={onOpenSettings} title="Büro ayarları">
            <Settings size={13} />
            Ayarlar
          </button>
          <button className="util-btn icon-only" onClick={onOpenHelp} title="Yardım & Kısayollar">
            <HelpCircle size={14} />
          </button>
        </div>
        <div className="sidebar-meta">
          <span>
            <FileSpreadsheet size={11} style={{ verticalAlign: '-1px', marginRight: 4 }} />
            {advisorName}
          </span>
          <span className="mono">{version}</span>
        </div>
      </div>
    </aside>
  );
};
