import React, { useEffect, useState } from 'react';
import { CheckCircle2, Layers } from 'lucide-react';
import { apiJson, type BootstrapResponse, type Firm } from './api/client';
import { Sidebar, type RouteId } from './components/Sidebar';
import { Topbar } from './components/Topbar';
import { BuroYonetimiPage } from './pages/BuroYonetimiPage';
import { DonemSonuPage } from './pages/DonemSonuPage';
import { FirmaMerkeziPage } from './pages/FirmaMerkeziPage';
import { HomePage } from './pages/HomePage';
import { KrediKarnesiPage } from './pages/KrediKarnesiPage';
import { KronosPage } from './pages/KronosPage';
import { MukellefAppPage } from './pages/MukellefAppPage';

const BREADCRUMBS: Record<RouteId, [string, string]> = {
  home: ['', 'Ana Sayfa'],
  'firma-merkezi': ['Müşavir Masası', 'Firma Merkezi & Hesap Planı'],
  kronos: ['Kronos', 'Fatura İşleme'],
  'kronos-banka': ['Banka & e-Fatura', 'Banka Ekstresi & Virman'],
  'donem-sonu': ['KDV & Beyanname', 'Dönem Sonu Sihirbazı'],
  buro: ['Büro Yönetimi', 'Büro Yönetimi'],
  kredi: ['Analiz & Denetim', 'Kredi Karnesi (Altman · DuPont)'],
  mukellef: ['Mükellef Uygulaması', 'Canlı Mobil Önizleme'],
  phase2: ['Faz 2 Yol Haritası', 'Modül Önizleme'],
};

export const App: React.FC = () => {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved = localStorage.getItem('mm_theme');
    return saved === 'light' ? 'light' : 'dark';
  });
  const [route, setRoute] = useState<RouteId>('kronos');
  const [history, setHistory] = useState<RouteId[]>([]);
  const [phase2Label, setPhase2Label] = useState('');

  const [firms, setFirms] = useState<Firm[]>([]);
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [activeFirmId, setActiveFirmId] = useState<number>(1);
  const [period, setPeriod] = useState<string>('2026-09');
  const [toast, setToast] = useState<string | null>(null);

  const [showSettings, setShowSettings] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [officeNameEdit, setOfficeNameEdit] = useState('');
  const [advisorNameEdit, setAdvisorNameEdit] = useState('');

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('mm_theme', theme);
  }, [theme]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3800);
  };

  const loadBootstrap = async () => {
    try {
      const data = await apiJson<BootstrapResponse>('/api/bootstrap');
      setFirms(data.firms);
      setSettings(data.settings);
      setOfficeNameEdit(data.settings.office_name || 'Özdemir Mali Müşavirlik');
      setAdvisorNameEdit(data.settings.advisor_name || 'Murat ÖZDEMİR');
      if (data.firms.length > 0 && !data.firms.some((f) => f.id === activeFirmId)) {
        setActiveFirmId(data.firms[0].id);
      }
    } catch (e: any) {
      showToast(`Sunucuya bağlanılamadı: ${e.message}`);
    }
  };

  useEffect(() => {
    loadBootstrap();
  }, []);

  const navigate = (next: RouteId, p2?: string) => {
    if (next === route && (!p2 || p2 === phase2Label)) return;
    setHistory((h) => [...h.slice(-20), route]);
    setRoute(next);
    if (p2) setPhase2Label(p2);
  };

  const goBack = () => {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setRoute(prev);
  };

  const activeFirm = firms.find((f) => f.id === activeFirmId) || firms[0];
  const [parentTitle, rawTitle] = BREADCRUMBS[route];
  const pageTitle = route === 'phase2' && phase2Label ? phase2Label : rawTitle;

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    await Promise.all([
      apiJson('/api/settings', { method: 'POST', body: JSON.stringify({ key: 'office_name', value: officeNameEdit }) }),
      apiJson('/api/settings', { method: 'POST', body: JSON.stringify({ key: 'advisor_name', value: advisorNameEdit }) }),
    ]);
    await loadBootstrap();
    setShowSettings(false);
    showToast('Büro ayarları güncellendi.');
  };

  return (
    <div className="app-shell">
      <Sidebar
        activeRoute={route}
        phase2Label={phase2Label}
        firms={firms}
        activeFirmId={activeFirmId}
        advisorName={settings.advisor_name || 'Murat ÖZDEMİR'}
        version={settings.version || 'v1.9.14'}
        onSelectFirm={(id) => {
          setActiveFirmId(id);
          const f = firms.find((x) => x.id === id);
          if (f) showToast(`Aktif firma: ${f.short_name}`);
        }}
        onNavigate={navigate}
        onOpenSettings={() => setShowSettings(true)}
        onOpenHelp={() => setShowHelp(true)}
        onCheckUpdate={() => showToast('Müşavir Masası v1.9.14 — Faz 1 güncel sürüm.')}
      />

      <div className="main-column">
        <Topbar
          parentTitle={parentTitle}
          pageTitle={pageTitle}
          canGoBack={history.length > 0}
          theme={theme}
          onGoBack={goBack}
          onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
          onNavigate={(r) => navigate(r)}
        />

        <main className="workspace">
          {route === 'home' && (
            <HomePage activeFirm={activeFirm} firms={firms} period={period} onNavigate={navigate} />
          )}

          {route === 'firma-merkezi' && (
            <FirmaMerkeziPage
              activeFirm={activeFirm}
              firms={firms}
              period={period}
              onRefreshBootstrap={loadBootstrap}
              onSelectFirm={setActiveFirmId}
              onToast={showToast}
            />
          )}

          {(route === 'kronos' || route === 'kronos-banka') && (
            <KronosPage
              activeFirm={activeFirm}
              firms={firms}
              period={period}
              initialSubTab={route === 'kronos-banka' ? 'banka' : 'faturalar'}
              onSelectFirm={setActiveFirmId}
              onNavigate={navigate}
              onToast={showToast}
            />
          )}

          {route === 'donem-sonu' && (
            <DonemSonuPage
              activeFirm={activeFirm}
              period={period}
              onRefreshBootstrap={loadBootstrap}
              onToast={showToast}
            />
          )}

          {route === 'buro' && (
            <BuroYonetimiPage period={period} onChangePeriod={setPeriod} onToast={showToast} />
          )}

          {route === 'kredi' && (
            <KrediKarnesiPage
              activeFirm={activeFirm}
              period={period}
              onRefreshBootstrap={loadBootstrap}
              onToast={showToast}
            />
          )}

          {route === 'mukellef' && (
            <MukellefAppPage firms={firms} activeFirmId={activeFirmId} onToast={showToast} />
          )}

          {route === 'phase2' && (
            <div className="page-stack">
              <div className="card" style={{ padding: 28, textAlign: 'center', maxWidth: 640, margin: '30px auto' }}>
                <Layers size={34} className="text-purple" style={{ marginBottom: 10 }} />
                <h1 style={{ margin: '0 0 8px', fontSize: 19 }}>{phase2Label || 'Faz 2 Modülü'}</h1>
                <p style={{ color: 'var(--text-secondary)', marginBottom: 16 }}>
                  Bu modül aşamalı geliştirme planının <strong>Faz 2</strong> aşamasında eklenecektir. Şu anda Faz 1 kapsamında <strong>Kronos (Fatura &amp; Banka Virman)</strong>, <strong>Dönem Sonu Sihirbazı</strong>, <strong>Büro Yönetimi</strong>, <strong>Kredi Karnesi</strong>, <strong>Firma Merkezi</strong> ve <strong>Mükellef Mobil Uygulaması</strong> tam çalışır durumdadır.
                </p>
                <div style={{ display: 'flex', justifyContent: 'center', gap: 10 }}>
                  <button className="btn btn-primary" onClick={() => navigate('kronos')}>Kronos&apos;a Dön</button>
                  <button className="btn" onClick={() => navigate('home')}>Ana Sayfa</button>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Settings Modal */}
      {showSettings && (
        <div className="modal-backdrop" onClick={() => setShowSettings(false)}>
          <form className="modal-card" onClick={(e) => e.stopPropagation()} onSubmit={saveSettings}>
            <h2 style={{ margin: '0 0 12px', fontSize: 16 }}>Büro Ayarları</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div>
                <label className="helper-note">Büro Ünvanı (Mükellef Uygulamasında görünür)</label>
                <input className="input" style={{ width: '100%' }} value={officeNameEdit} onChange={(e) => setOfficeNameEdit(e.target.value)} />
              </div>
              <div>
                <label className="helper-note">Mali Müşavir Ad Soyad</label>
                <input className="input" style={{ width: '100%' }} value={advisorNameEdit} onChange={(e) => setAdvisorNameEdit(e.target.value)} />
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
              <button type="button" className="btn" onClick={() => setShowSettings(false)}>İptal</button>
              <button type="submit" className="btn btn-primary">Kaydet</button>
            </div>
          </form>
        </div>
      )}

      {/* Help Modal */}
      {showHelp && (
        <div className="modal-backdrop" onClick={() => setShowHelp(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h2 style={{ margin: '0 0 10px', fontSize: 16 }}>Müşavir Masası · Hızlı Başlangıç</h2>
            <ul style={{ paddingLeft: 18, color: 'var(--text-secondary)', fontSize: 13, lineHeight: 1.7 }}>
              <li><strong>Firma Merkezi:</strong> Excel, CSV veya PDF mizan yükleyin; tüm modüller aynı mizanı anında kullanır.</li>
              <li><strong>Kronos:</strong> e-Fatura UBL-TR XML / Excel yükleyin veya &ldquo;çek&rdquo; ile test edin; Banka sekmesinde çoklu ekstre virmanlarını tek fişe bağlayın.</li>
              <li><strong>Dönem Sonu Sihirbazı:</strong> KDV mahsup satırlarına çift tıklayarak iade KDV&apos;lerini hariç tutabilir, Luca Excel ve PDF rapor indirebilirsiniz.</li>
              <li><strong>Büro Panosu:</strong> Hücrelere tıklayarak ay ay belge/beyanname durumunu işaretleyin, WhatsApp hatırlatması gönderin.</li>
              <li><strong>Mükellef Mobil:</strong> Sol telefon ekranından belge yükleyip mesaj yazdığınızda Büro Panosu canlı güncellenir.</li>
            </ul>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
              <button className="btn btn-primary" onClick={() => setShowHelp(false)}>Anladım</button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="toast" style={toast.startsWith('HTTP') || toast.includes('Hata') || toast.includes('bağlanılamadı') ? { borderColor: 'var(--red)' } : undefined}>
          <CheckCircle2
            size={16}
            className={toast.startsWith('HTTP') || toast.includes('Hata') || toast.includes('bağlanılamadı') ? 'text-red' : 'text-green'}
          />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
};

export default App;
