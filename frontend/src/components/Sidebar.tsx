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
import type { Firm } from '../api/client';

export type RouteId =
  | 'home'
  | 'firma-merkezi'
  | 'kronos'
  | 'kronos-banka'
  | 'donem-sonu'
  | 'buro'
  | 'kredi'
  | 'mukellef'
  | 'phase2';

interface SidebarProps {
  activeRoute: RouteId;
  phase2Label: string;
  firms: Firm[];
  activeFirmId: number;
  advisorName: string;
  version: string;
  onSelectFirm: (id: number) => void;
  onNavigate: (route: RouteId, phase2Title?: string) => void;
  onOpenSettings: () => void;
  onOpenHelp: () => void;
  onCheckUpdate: () => void;
}

const PHASE2_TOOLS = [
  { label: 'Maliyet Hesaplama', icon: Factory },
  { label: 'Hızlı Fiş / Fatura', icon: Zap },
  { label: 'Amortisman', icon: TrendingDown },
  { label: 'Cari Virman (Aynı Cariler)', icon: Link2 },
  { label: 'Teşvik & İşçilik', icon: Target },
  { label: 'PDF Araçları', icon: FileText },
  { label: 'Hesaplama Araçları', icon: Calculator },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeRoute,
  phase2Label,
  firms,
  activeFirmId,
  advisorName,
  version,
  onSelectFirm,
  onNavigate,
  onOpenSettings,
  onOpenHelp,
  onCheckUpdate,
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
        <button
          id="nav-home"
          className={`nav-item ${activeRoute === 'home' ? 'active' : ''}`}
          onClick={() => onNavigate('home')}
        >
          <Home size={16} />
          <span>Ana Sayfa</span>
        </button>

        <button
          id="nav-firma-merkezi"
          className={`nav-item ${activeRoute === 'firma-merkezi' ? 'active' : ''}`}
          onClick={() => onNavigate('firma-merkezi')}
        >
          <Building2 size={16} />
          <span>Firma Merkezi</span>
          <span className="nav-badge">{firms.length}</span>
        </button>

        <button
          id="nav-kronos"
          className={`nav-item ${activeRoute === 'kronos' ? 'active' : ''}`}
          onClick={() => onNavigate('kronos')}
        >
          <Hourglass size={16} />
          <span>Kronos</span>
          <span className="nav-badge accent">Ajan</span>
        </button>

        <div className="nav-section-title">Büro & Mükellef</div>

        <button
          id="nav-buro"
          className={`nav-item ${activeRoute === 'buro' ? 'active' : ''}`}
          onClick={() => onNavigate('buro')}
        >
          <Briefcase size={16} />
          <span>Büro Yönetimi</span>
        </button>

        <button
          id="nav-mukellef"
          className={`nav-item ${activeRoute === 'mukellef' ? 'active-green' : ''}`}
          onClick={() => onNavigate('mukellef')}
        >
          <Smartphone size={16} />
          <span>Mükellef Uygulaması</span>
        </button>

        <div className="nav-section-title">Araçlar</div>

        <button
          id="nav-donem-sonu"
          className={`nav-item ${activeRoute === 'donem-sonu' ? 'active-amber' : ''}`}
          onClick={() => onNavigate('donem-sonu')}
        >
          <Receipt size={16} />
          <span>KDV & Beyanname</span>
        </button>

        <button
          id="nav-kredi"
          className={`nav-item ${activeRoute === 'kredi' ? 'active-cyan' : ''}`}
          onClick={() => onNavigate('kredi')}
        >
          <BarChart3 size={16} />
          <span>Analiz & Denetim</span>
        </button>

        <button
          id="nav-banka"
          className={`nav-item ${activeRoute === 'kronos-banka' ? 'active' : ''}`}
          onClick={() => onNavigate('kronos-banka')}
        >
          <Landmark size={16} />
          <span>Banka & e-Fatura</span>
        </button>

        <div className="nav-section-title">Faz 2 Modülleri</div>

        {PHASE2_TOOLS.map(({ label, icon: Icon }) => (
          <button
            key={label}
            className={`nav-item ${activeRoute === 'phase2' && phase2Label === label ? 'active' : ''}`}
            onClick={() => onNavigate('phase2', label)}
          >
            <Icon size={15} />
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {label}
            </span>
            <span className="nav-badge">Faz 2</span>
          </button>
        ))}
      </nav>

      <div className="sidebar-footer">
        <div className="sidebar-util-row">
          <button className="util-btn" onClick={onCheckUpdate} title="Güncelleme kontrolü">
            <RefreshCw size={13} />
            Güncelleme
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
