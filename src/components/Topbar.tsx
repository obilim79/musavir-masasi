import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  Moon,
  Search,
  Sun,
  XCircle,
  Zap,
} from 'lucide-react';
import { validateVknTckn } from '../engines/format';
import { useAppStore } from '../store/AppContext';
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

export const Topbar: React.FC<TopbarProps> = ({
  parentTitle,
  pageTitle,
  canGoBack,
  theme,
  onGoBack,
  onToggleTheme,
  onNavigate,
}) => {
  const { state } = useAppStore();
  const [query, setQuery] = useState('');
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

  const lookup = useMemo(() => {
    const q = query.trim();
    if (q.length < 2) return null;
    const lower = q.toLowerCase();
    const check = validateVknTckn(q);
    const matchedFirms = state.firms.filter(
      (f) => f.vkn.includes(q) || f.name.toLowerCase().includes(lower)
    );
    const seen = new Set<string>();
    const matchedCps = state.invoices
      .filter((inv) => {
        const hit = inv.vkn.includes(q) || inv.counterparty.toLowerCase().includes(lower);
        if (!hit || seen.has(inv.vkn + inv.counterparty)) return false;
        seen.add(inv.vkn + inv.counterparty);
        return true;
      })
      .slice(0, 5);
    return { ...check, matchedFirms, matchedCps };
  }, [query, state.firms, state.invoices]);

  return (
    <header className="topbar" ref={wrapRef}>
      <button id="btn-go-back" className="back-btn" onClick={onGoBack} disabled={!canGoBack}>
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
            onChange={(e) => {
              setQuery(e.target.value);
              setShowVkn(e.target.value.trim().length >= 2);
            }}
            onFocus={() => query.trim().length >= 2 && setShowVkn(true)}
          />
          {showVkn && lookup && (
            <div className="vkn-popover">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <span style={{ fontWeight: 700, fontSize: 12.5 }}>{lookup.kind}</span>
                {lookup.digits.length >= 10 && (
                  <span className={`pill ${lookup.valid ? 'pill-green' : 'pill-red'}`}>
                    {lookup.valid ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
                    {lookup.valid ? 'Algoritma Geçerli' : 'Hatalı Numara'}
                  </span>
                )}
              </div>
              {lookup.matchedFirms.length > 0 && (
                <div style={{ marginBottom: 8 }}>
                  <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 4 }}>
                    BÜRO MÜKELLEFLERİ
                  </div>
                  {lookup.matchedFirms.map((f) => (
                    <div key={f.id} style={{ fontSize: 12, padding: '4px 0', borderBottom: '1px solid var(--border)' }}>
                      <div style={{ fontWeight: 600 }}>{f.name}</div>
                      <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        {f.vkn} · {f.tax_office}
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {lookup.matchedCps.length > 0 && (
                <div>
                  <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 4 }}>
                    KRONOS CARİ EŞLEŞMELERİ
                  </div>
                  {lookup.matchedCps.map((c) => (
                    <div key={c.id} style={{ fontSize: 12, padding: '3px 0' }}>
                      <span style={{ fontWeight: 600 }}>{c.counterparty}</span>
                      <span className="mono" style={{ marginLeft: 6, color: 'var(--accent-text)', fontSize: 11 }}>
                        {c.suggested_account || 'Bekliyor'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
              {lookup.matchedFirms.length === 0 && lookup.matchedCps.length === 0 && (
                <div className="helper-note">Yerel kayıtlarda eşleşme bulunamadı.</div>
              )}
            </div>
          )}
        </div>

        <button id="btn-theme-toggle" className="theme-toggle" onClick={onToggleTheme} title="Açık / koyu görünüm değiştir">
          {theme === 'dark' ? <Sun size={14} className="text-amber" /> : <Moon size={14} className="text-purple" />}
          <span>{theme === 'dark' ? 'Açık' : 'Koyu'}</span>
        </button>

        <div className="shortcuts-wrap">
          <button id="btn-shortcuts" className="btn btn-sm" onClick={() => setShowShortcuts((s) => !s)}>
            <Zap size={13} className="text-amber" />
            Kısayollar
            <ChevronDown size={13} />
          </button>
          {showShortcuts && (
            <div className="shortcuts-menu">
              {[
                ['kronos', '⏳ Kronos · Fatura İşleme'],
                ['kronos-banka', '🏦 Banka Ekstresi & Virman'],
                ['donem-sonu', '🧾 Dönem Sonu Sihirbazı'],
                ['buro', '📋 Büro Yönetimi Panosu'],
                ['analiz', '📊 Kredi Karnesi · E-Müfettiş'],
                ['hizli-fis', '⚡ Hızlı Fiş / Binek Oto 70-30'],
                ['maliyet', '🏭 Üretim & Ticari Maliyet'],
                ['amortisman', '📉 Amortisman (VUK 313-321)'],
                ['cari-virman', '🔗 Cari Virman (120↔320)'],
                ['tesvik', '🎯 SGK Teşvik & İşçilik'],
                ['pdf', '📄 PDF Araçları (Birleştir/Böl)'],
                ['hesaplama', '🧮 8 Hesaplama Aracı (2026)'],
                ['mukellef', '📱 Mükellef Mobil Uygulaması'],
              ].map(([id, label]) => (
                <button
                  key={id}
                  onClick={() => {
                    onNavigate(id as RouteId);
                    setShowShortcuts(false);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
