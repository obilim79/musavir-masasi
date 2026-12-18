import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  Moon,
  Search,
  Sun,
  Zap,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import { apiJson } from '../api/client';
import type { RouteId } from './Sidebar';

interface TopbarProps {
  parentTitle: string;
  pageTitle: string;
  canGoBack: boolean;
  theme: 'dark' | 'light';
  onGoBack: () => void;
  onToggleTheme: () => void;
  onNavigate: (route: RouteId) => void;
}

interface VknResult {
  query: string;
  digits: string;
  kind: string;
  valid_checksum: boolean;
  matched_firms: { id: number; name: string; vkn: string; tax_office: string }[];
  matched_counterparties: { vkn: string; counterparty: string; suggested_account: string }[];
}

export const Topbar: React.FC<TopbarProps> = ({
  parentTitle,
  pageTitle,
  canGoBack,
  theme,
  onGoBack,
  onToggleTheme,
  onNavigate,
}) => {
  const [query, setQuery] = useState('');
  const [vknResult, setVknResult] = useState<VknResult | null>(null);
  const [showVkn, setShowVkn] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setShowVkn(false);
        setShowShortcuts(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const handleSearch = async (val: string) => {
    setQuery(val);
    if (val.trim().length < 2) {
      setShowVkn(false);
      return;
    }
    try {
      const data = await apiJson<VknResult>(`/api/vkn-lookup?q=${encodeURIComponent(val.trim())}`);
      setVknResult(data);
      setShowVkn(true);
    } catch {
      // ignore transient errors
    }
  };

  return (
    <header className="topbar" ref={wrapRef}>
      <button
        id="btn-go-back"
        className="back-btn"
        onClick={onGoBack}
        disabled={!canGoBack}
      >
        <ArrowLeft size={14} />
        Geri
      </button>

      <div className="breadcrumb">
        {parentTitle && (
          <>
            <span className="breadcrumb-parent">{parentTitle}</span>
            <span className="breadcrumb-parent">›</span>
          </>
        )}
        <span>{pageTitle}</span>
      </div>

      <div className="topbar-right">
        <div className="vkn-search-wrap">
          <Search size={14} className="vkn-search-icon" />
          <input
            id="vkn-search-input"
            className="vkn-search"
            type="text"
            placeholder="VKN / TCKN sorgula"
            value={query}
            onChange={(e) => handleSearch(e.target.value)}
            onFocus={() => query.trim().length >= 2 && setShowVkn(true)}
          />
          {showVkn && vknResult && (
            <div className="vkn-popover">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <span style={{ fontWeight: 700, fontSize: 12.5 }}>{vknResult.kind}</span>
                {vknResult.digits.length >= 10 && (
                  <span className={`pill ${vknResult.valid_checksum ? 'pill-green' : 'pill-red'}`}>
                    {vknResult.valid_checksum ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
                    {vknResult.valid_checksum ? 'Algoritma Geçerli' : 'Hatalı Numara'}
                  </span>
                )}
              </div>
              {vknResult.matched_firms.length > 0 && (
                <div style={{ marginBottom: 8 }}>
                  <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 4 }}>
                    BÜRO MÜKELLEFLERİ
                  </div>
                  {vknResult.matched_firms.map((f) => (
                    <div key={f.id} style={{ fontSize: 12, padding: '4px 0', borderBottom: '1px solid var(--border)' }}>
                      <div style={{ fontWeight: 600 }}>{f.name}</div>
                      <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        {f.vkn} · {f.tax_office}
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {vknResult.matched_counterparties.length > 0 && (
                <div>
                  <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 4 }}>
                    KRONOS CARİ EŞLEŞMELERİ
                  </div>
                  {vknResult.matched_counterparties.map((c, idx) => (
                    <div key={idx} style={{ fontSize: 12, padding: '3px 0' }}>
                      <span style={{ fontWeight: 600 }}>{c.counterparty}</span>
                      <span className="mono" style={{ marginLeft: 6, color: 'var(--accent-text)', fontSize: 11 }}>
                        {c.suggested_account || 'Bekliyor'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
              {vknResult.matched_firms.length === 0 && vknResult.matched_counterparties.length === 0 && (
                <div className="helper-note">Yerel kayıtlarda eşleşme bulunamadı.</div>
              )}
            </div>
          )}
        </div>

        <button
          id="btn-theme-toggle"
          className="theme-toggle"
          onClick={onToggleTheme}
          title="Açık / koyu görünüm değiştir"
        >
          {theme === 'dark' ? <Sun size={14} className="text-amber" /> : <Moon size={14} className="text-purple" />}
          <span>{theme === 'dark' ? 'Açık' : 'Koyu'}</span>
        </button>

        <div className="shortcuts-wrap">
          <button
            id="btn-shortcuts"
            className="btn btn-sm"
            onClick={() => setShowShortcuts((s) => !s)}
          >
            <Zap size={13} className="text-amber" />
            Kısayollar
            <ChevronDown size={13} />
          </button>
          {showShortcuts && (
            <div className="shortcuts-menu">
              <button onClick={() => { onNavigate('kronos'); setShowShortcuts(false); }}>
                ⏳ Kronos · Fatura İşleme
              </button>
              <button onClick={() => { onNavigate('kronos-banka'); setShowShortcuts(false); }}>
                🏦 Banka Ekstresi & Virman
              </button>
              <button onClick={() => { onNavigate('donem-sonu'); setShowShortcuts(false); }}>
                🧾 Dönem Sonu Sihirbazı (KDV)
              </button>
              <button onClick={() => { onNavigate('buro'); setShowShortcuts(false); }}>
                📋 Büro Yönetimi Panosu
              </button>
              <button onClick={() => { onNavigate('kredi'); setShowShortcuts(false); }}>
                📊 Kredi Karnesi (Altman · DuPont)
              </button>
              <button onClick={() => { onNavigate('mukellef'); setShowShortcuts(false); }}>
                📱 Mükellef Mobil Uygulaması
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
