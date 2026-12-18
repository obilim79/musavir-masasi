import React, { useEffect, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { Sidebar, type RouteId } from './components/Sidebar';
import { Topbar } from './components/Topbar';
import { AmortismanPage } from './pages/AmortismanPage';
import { AnalizDenetimPage } from './pages/AnalizDenetimPage';
import { BuroYonetimiPage } from './pages/BuroYonetimiPage';
import { CariVirmanPage } from './pages/CariVirmanPage';
import { DonemSonuPage } from './pages/DonemSonuPage';
import { FirmaMerkeziPage } from './pages/FirmaMerkeziPage';
import { HesaplamaPage } from './pages/HesaplamaPage';
import { HizliFisPage } from './pages/HizliFisPage';
import { HomePage } from './pages/HomePage';
import { KronosPage } from './pages/KronosPage';
import { MaliyetPage } from './pages/MaliyetPage';
import { MukellefAppPage } from './pages/MukellefAppPage';
import { PdfAraclariPage } from './pages/PdfAraclariPage';
import { TesvikIscilikPage } from './pages/TesvikIscilikPage';
import { StoreProvider, useAppStore } from './store/AppContext';

const BREADCRUMBS: Record<RouteId, [string, string]> = {
  home: ['', 'Ana Sayfa'],
  'firma-merkezi': ['Müşavir Masası', 'Firma Merkezi & Hesap Planı'],
  kronos: ['Kronos', 'Fatura İşleme'],
  'kronos-banka': ['Banka & e-Fatura', 'Banka Ekstresi & Virman'],
  'donem-sonu': ['KDV & Beyanname', 'Dönem Sonu Sihirbazı'],
  buro: ['Büro Yönetimi', 'Büro Yönetimi'],
  analiz: ['Analiz & Denetim', 'Kredi Karnesi · E-Müfettiş · KURGAN'],
  mukellef: ['Mükellef Uygulaması', 'Canlı Mobil Önizleme'],
  'hizli-fis': ['Araçlar', 'Hızlı Fiş / Fatura'],
  maliyet: ['Araçlar', 'Maliyet Hesaplama'],
  amortisman: ['Araçlar', 'Amortisman (VUK 313–321)'],
  'cari-virman': ['Araçlar', 'Cari Virman (Aynı Cariler)'],
  tesvik: ['Araçlar', 'Teşvik & İşçilik'],
  pdf: ['Araçlar', 'PDF Araçları'],
  hesaplama: ['Araçlar', 'Hesaplama Araçları (2026)'],
};

const AppShell: React.FC = () => {
  const { state, updateSettings, resetDemoData } = useAppStore();
  const [theme, setTheme] = useState<'dark' | 'light'>(() =>
    localStorage.getItem('mm_theme') === 'light' ? 'light' : 'dark'
  );
  const [route, setRoute] = useState<RouteId>('kronos');
  const [history, setHistory] = useState<RouteId[]>([]);
  const [activeFirmId, setActiveFirmId] = useState<number>(state.firms[0]?.id || 1);
  const [period, setPeriod] = useState<string>('2026-09');
  const [toast, setToast] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [officeNameEdit, setOfficeNameEdit] = useState(state.settings.office_name);
  const [advisorNameEdit, setAdvisorNameEdit] = useState(state.settings.advisor_name);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('mm_theme', theme);
  }, [theme]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3800);
  };

  const navigate = (next: RouteId) => {
    if (next === route) return;
    setHistory((h) => [...h.slice(-20), route]);
    setRoute(next);
  };

  const goBack = () => {
    if (!history.length) return;
    const prev = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setRoute(prev);
  };

  const activeFirm = state.firms.find((f) => f.id === activeFirmId) || state.firms[0];
  const [parentTitle, pageTitle] = BREADCRUMBS[route];
  const isErrorToast = !!toast && (toast.startsWith('Hata') || toast.startsWith('HTTP'));

  return (
    <div className="app-shell">
      <Sidebar
        activeRoute={route}
        firms={state.firms}
        activeFirmId={activeFirm?.id || 1}
        advisorName={state.settings.advisor_name}
        version={state.settings.version}
        onSelectFirm={(id) => {
          setActiveFirmId(id);
          const f = state.firms.find((x) => x.id === id);
          if (f) showToast(`Aktif firma: ${f.short_name}`);
        }}
        onNavigate={navigate}
        onOpenSettings={() => {
          setOfficeNameEdit(state.settings.office_name);
          setAdvisorNameEdit(state.settings.advisor_name);
          setShowSettings(true);
        }}
        onOpenHelp={() => setShowHelp(true)}
        onResetDemo={() => {
          resetDemoData();
          setActiveFirmId(1);
          showToast('Tüm örnek veriler başlangıç durumuna sıfırlandı.');
        }}
      />

      <div className="main-column">
        <Topbar
          parentTitle={parentTitle}
          pageTitle={pageTitle}
          canGoBack={history.length > 0}
          theme={theme}
          onGoBack={goBack}
          onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
          onNavigate={navigate}
        />

        <main className="workspace">
          {route === 'home' && <HomePage activeFirm={activeFirm} period={period} onNavigate={navigate} />}
          {route === 'firma-merkezi' && <FirmaMerkeziPage activeFirm={activeFirm} period={period} onSelectFirm={setActiveFirmId} onToast={showToast} />}
          {(route === 'kronos' || route === 'kronos-banka') && (
            <KronosPage
              activeFirm={activeFirm}
              period={period}
              initialSubTab={route === 'kronos-banka' ? 'banka' : 'faturalar'}
              onSelectFirm={setActiveFirmId}
              onNavigate={navigate}
              onToast={showToast}
            />
          )}
          {route === 'donem-sonu' && <DonemSonuPage activeFirm={activeFirm} period={period} onToast={showToast} />}
          {route === 'buro' && <BuroYonetimiPage period={period} onChangePeriod={setPeriod} onToast={showToast} />}
          {route === 'analiz' && <AnalizDenetimPage activeFirm={activeFirm} period={period} onToast={showToast} />}
          {route === 'mukellef' && <MukellefAppPage activeFirmId={activeFirm?.id || 1} period={period} onToast={showToast} />}
          {route === 'hizli-fis' && <HizliFisPage activeFirm={activeFirm} onToast={showToast} />}
          {route === 'maliyet' && <MaliyetPage activeFirm={activeFirm} period={period} onToast={showToast} />}
          {route === 'amortisman' && <AmortismanPage activeFirm={activeFirm} onToast={showToast} />}
          {route === 'cari-virman' && <CariVirmanPage activeFirm={activeFirm} period={period} onToast={showToast} />}
          {route === 'tesvik' && <TesvikIscilikPage />}
          {route === 'pdf' && <PdfAraclariPage onToast={showToast} />}
          {route === 'hesaplama' && <HesaplamaPage />}
        </main>
      </div>

      {showSettings && (
        <div className="modal-backdrop" onClick={() => setShowSettings(false)}>
          <form
            className="modal-card"
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              updateSettings({ office_name: officeNameEdit, advisor_name: advisorNameEdit });
              setShowSettings(false);
              showToast('Büro ayarları kaydedildi.');
            }}
          >
            <h2 style={{ margin: '0 0 12px', fontSize: 16 }}>Büro Ayarları</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div>
                <label className="helper-note">Büro Ünvanı</label>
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

      {showHelp && (
        <div className="modal-backdrop" onClick={() => setShowHelp(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h2 style={{ margin: '0 0 10px', fontSize: 16 }}>Müşavir Masası v2.0 (Tek Proje · Faz 1 + Faz 2)</h2>
            <ul style={{ paddingLeft: 18, color: 'var(--text-secondary)', fontSize: 13, lineHeight: 1.7 }}>
              <li><strong>Sunucusuz &amp; %100 Yerel:</strong> Ayrı backend kurulumu gerekmez; tüm hesaplama, Excel, XML ve PDF işlemleri doğrudan tarayıcıda çalışır.</li>
              <li><strong>Otomatik Kayıt:</strong> Yaptığınız her değişiklik yerel hafızaya otomatik kaydedilir; Büro Yönetimi › Yedek sekmesinden <span className="mono">buro.json</span> indirip geri yükleyebilirsiniz.</li>
              <li><strong>Tam Modül Seti:</strong> Kronos, Banka Virman, Dönem Sonu Sihirbazı, Büro Panosu, Kredi Karnesi, E-Müfettiş, KURGAN, Hızlı Fiş (70/30 &amp; Araç Satışı), Maliyet, Amortisman, Cari Virman, Teşvik &amp; İşçilik, PDF Araçları, 8 Hesaplama Aracı ve Mükellef Mobil.</li>
            </ul>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
              <button className="btn btn-primary" onClick={() => setShowHelp(false)}>Anladım</button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="toast" style={isErrorToast ? { borderColor: 'var(--red)' } : undefined}>
          <CheckCircle2 size={16} className={isErrorToast ? 'text-red' : 'text-green'} />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
};

export const App: React.FC = () => (
  <StoreProvider>
    <AppShell />
  </StoreProvider>
);

export default App;
