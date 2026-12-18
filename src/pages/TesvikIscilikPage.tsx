import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Target } from 'lucide-react';
import { MIN_WAGE_GROSS_2026 } from '../engines/calculators';
import { fmtTL } from '../engines/format';

export const TesvikIscilikPage: React.FC = () => {
  const [tab, setTab] = useState<'sgk' | 'giris' | 'kurumlar'>('sgk');

  // SGK teşvik
  const [empCount, setEmpCount] = useState(12);
  const [avgGross, setAvgGross] = useState(38000);
  const [sector, setSector] = useState<'imalat' | 'diger'>('imalat');
  const [eligible6111, setEligible6111] = useState(3);

  // İşe giriş-çıkış süre kontrolü
  const [eventType, setEventType] = useState<'giris' | 'cikis'>('giris');
  const [eventDate, setEventDate] = useState('2026-10-05');
  const [filingDate, setFilingDate] = useState('2026-10-05');
  const [isConstruction, setIsConstruction] = useState(false);

  // İndirimli Kurumlar Vergisi (KVK 32)
  const [taxBase, setTaxBase] = useState(2100000);
  const [exportShare, setExportShare] = useState(25);
  const [mfgShare, setMfgShare] = useState(60);

  const sgkCalc = useMemo(() => {
    const cap = MIN_WAGE_GROSS_2026 * 7.5;
    const matrah = Math.min(avgGross, cap);
    const baseEmpSgkRate = 0.2175;
    const disc5510Rate = sector === 'imalat' ? 0.05 : 0.04;
    const monthlyNoIncentive = empCount * (avgGross + matrah * (baseEmpSgkRate + 0.02));
    const save5510Monthly = empCount * matrah * disc5510Rate;
    const extra6111Rate = baseEmpSgkRate - disc5510Rate;
    const save6111Monthly = Math.min(eligible6111, empCount) * matrah * extra6111Rate;
    const totalSaveMonthly = save5510Monthly + save6111Monthly;
    return {
      monthlyNoIncentive,
      save5510Monthly,
      save6111Monthly,
      totalSaveMonthly,
      totalSaveYearly: totalSaveMonthly * 12,
      netMonthlyCost: monthlyNoIncentive - totalSaveMonthly,
    };
  }, [empCount, avgGross, sector, eligible6111]);

  const filingCheck = useMemo(() => {
    const ev = new Date(eventDate + 'T00:00:00');
    const fl = new Date(filingDate + 'T00:00:00');
    const diffDays = Math.round((fl.getTime() - ev.getTime()) / 86400000);
    const dayOfWeek = ev.getDay(); // 1 = Monday

    if (eventType === 'giris') {
      const sameDayAllowed = isConstruction || dayOfWeek === 1;
      const ok = diffDays < 0 || (diffDays === 0 && sameDayAllowed);
      return {
        ok,
        title: ok ? '5510 Md. 8 — Süresinde İşe Giriş Bildirimi' : 'Geç Bildirim — İdari Para Cezası (İPC) Riski!',
        detail: ok
          ? diffDays === 0
            ? 'Pazartesi günü veya inşaat/balıkçılık/tarım istisnası kapsamında aynı gün bildirim uygundur.'
            : `İşe başlama tarihinden ${Math.abs(diffDays)} gün önce bildirim yapılıyor (yasal kurala uygun).`
          : `İşe giriş bildirgesi normalde en geç 1 gün önce verilmelidir (Fark: +${diffDays} gün). 1 brüt asgari ücret (${fmtTL(MIN_WAGE_GROSS_2026, true)}) İPC riski vardır.`,
      };
    }
    const ok = diffDays >= 0 && diffDays <= 10;
    return {
      ok,
      title: ok ? '10 Günlük İşten Ayrılış Süresinde' : '10 Günlük Süre Aşıldı — İPC Riski!',
      detail: ok
        ? `İşten ayrılış tarihinden itibaren ${diffDays}. gün (yasal sınır: 10 gün).`
        : `İşten ayrılış bildirgesi 10 gün içinde verilmelidir (Geçen süre: ${diffDays} gün).`,
    };
  }, [eventType, eventDate, filingDate, isConstruction]);

  const kvCalc = useMemo(() => {
    const expPct = Math.min(100, Math.max(0, exportShare));
    const mfgPct = Math.min(100 - expPct, Math.max(0, mfgShare));
    const stdPct = Math.max(0, 100 - expPct - mfgPct);

    const stdTax = taxBase * 0.25;
    const expTax = taxBase * (expPct / 100) * 0.20; // -5 puan ihracat
    const mfgTax = taxBase * (mfgPct / 100) * 0.24; // -1 puan imalat
    const remTax = taxBase * (stdPct / 100) * 0.25;
    const reducedTax = expTax + mfgTax + remTax;
    return { stdTax, reducedTax, saving: stdTax - reducedTax, effRate: taxBase > 0 ? (reducedTax / taxBase) * 100 : 25 };
  }, [taxBase, exportShare, mfgShare]);

  return (
    <div className="page-stack">
      <div className="card card-compact">
        <div className="toolbar-row">
          <Target size={19} className="text-green" />
          <div>
            <h1 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>Teşvik, İşçilik &amp; İndirimli Kurumlar Vergisi (2026)</h1>
            <div className="helper-note">SGK 5510/6111 teşvik tasarruf simülatörü, işe giriş/çıkış İPC süre kontrolü ve KVK Md. 32 ihracat/imalat indirimi.</div>
          </div>
          <div className="spacer" />
          <div className="tabs-bar">
            <button className={`tab-btn ${tab === 'sgk' ? 'active' : ''}`} onClick={() => setTab('sgk')}>SGK Teşvik Simülatörü</button>
            <button className={`tab-btn ${tab === 'giris' ? 'active' : ''}`} onClick={() => setTab('giris')}>İşe Giriş-Çıkış Süre Kontrolü</button>
            <button className={`tab-btn ${tab === 'kurumlar' ? 'active' : ''}`} onClick={() => setTab('kurumlar')}>İndirimli Kurumlar (KVK 32)</button>
          </div>
        </div>
      </div>

      {tab === 'sgk' && (
        <>
          <div className="card card-compact">
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10 }}>
              <div><label className="helper-note">Toplam Personel</label><input className="input mono" type="number" min={1} style={{ width: '100%' }} value={empCount} onChange={(e) => setEmpCount(Number(e.target.value))} /></div>
              <div><label className="helper-note">Ortalama Brüt Maaş (TL)</label><input className="input mono" type="number" style={{ width: '100%' }} value={avgGross} onChange={(e) => setAvgGross(Number(e.target.value))} /></div>
              <div>
                <label className="helper-note">Sektör (5510 İndirimi)</label>
                <select className="select" style={{ width: '100%' }} value={sector} onChange={(e) => setSector(e.target.value as any)}>
                  <option value="imalat">İmalat Sektörü (5 Puan)</option>
                  <option value="diger">Diğer Sektörler (4 Puan)</option>
                </select>
              </div>
              <div><label className="helper-note">6111 Teşvikli Personel Sayısı</label><input className="input mono" type="number" min={0} style={{ width: '100%' }} value={eligible6111} onChange={(e) => setEligible6111(Number(e.target.value))} /></div>
            </div>
          </div>

          <div className="kpi-grid-4">
            <div className="kpi-card"><div className="kpi-label">5510 Aylık Tasarruf</div><div className="kpi-value mono text-cyan">{fmtTL(sgkCalc.save5510Monthly, true)}</div></div>
            <div className="kpi-card"><div className="kpi-label">6111 İlave Aylık Tasarruf</div><div className="kpi-value mono text-purple">{fmtTL(sgkCalc.save6111Monthly, true)}</div></div>
            <div className="kpi-card"><div className="kpi-label">Toplam Yıllık Teşvik Kazancı</div><div className="kpi-value mono text-green">{fmtTL(sgkCalc.totalSaveYearly, true)}</div></div>
            <div className="kpi-card"><div className="kpi-label">Teşvik Sonrası Aylık Yük</div><div className="kpi-value mono">{fmtTL(sgkCalc.netMonthlyCost, true)}</div></div>
          </div>
        </>
      )}

      {tab === 'giris' && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
            <div>
              <label className="helper-note">Bildirge Türü</label>
              <select className="select" style={{ width: '100%' }} value={eventType} onChange={(e) => setEventType(e.target.value as any)}>
                <option value="giris">İşe Giriş Bildirgesi (5510 Md. 8)</option>
                <option value="cikis">İşten Ayrılış Bildirgesi (10 Gün)</option>
              </select>
            </div>
            <div><label className="helper-note">{eventType === 'giris' ? 'İşe Başlama Tarihi' : 'İşten Ayrılış Tarihi'}</label><input className="input mono" type="date" style={{ width: '100%' }} value={eventDate} onChange={(e) => setEventDate(e.target.value)} /></div>
            <div><label className="helper-note">Bildirimin Yapıldığı Tarih</label><input className="input mono" type="date" style={{ width: '100%' }} value={filingDate} onChange={(e) => setFilingDate(e.target.value)} /></div>
          </div>
          {eventType === 'giris' && (
            <label className="checkbox-label">
              <input type="checkbox" checked={isConstruction} onChange={(e) => setIsConstruction(e.target.checked)} />
              İnşaat / Balıkçılık / Tarım işyeri (aynı gün bildirim istisnası)
            </label>
          )}
          <div className={`alert-banner ${filingCheck.ok ? 'alert-green' : 'alert-amber'}`}>
            {filingCheck.ok ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}
            <div>
              <div style={{ fontWeight: 700 }}>{filingCheck.title}</div>
              <div style={{ fontWeight: 400 }}>{filingCheck.detail}</div>
            </div>
          </div>
        </div>
      )}

      {tab === 'kurumlar' && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
            <div><label className="helper-note">Kurumlar Vergisi Matrahı (TL)</label><input className="input mono" type="number" style={{ width: '100%' }} value={taxBase} onChange={(e) => setTaxBase(Number(e.target.value))} /></div>
            <div><label className="helper-note">İhracat Kazancı Payı (% — 5 Puan İndirim → %20)</label><input className="input mono" type="number" min={0} max={100} style={{ width: '100%' }} value={exportShare} onChange={(e) => setExportShare(Number(e.target.value))} /></div>
            <div><label className="helper-note">Sanayi Sicil İmalat Payı (% — 1 Puan İndirim → %24)</label><input className="input mono" type="number" min={0} max={100} style={{ width: '100%' }} value={mfgShare} onChange={(e) => setMfgShare(Number(e.target.value))} /></div>
          </div>
          <div className="kpi-grid-4">
            <div className="kpi-card"><div className="kpi-label">Standart KV (%25)</div><div className="kpi-value mono">{fmtTL(kvCalc.stdTax, true)}</div></div>
            <div className="kpi-card"><div className="kpi-label">İndirimli Ödenecek KV</div><div className="kpi-value mono text-cyan">{fmtTL(kvCalc.reducedTax, true)}</div></div>
            <div className="kpi-card"><div className="kpi-label">Vergi Avantajı (Tasarruf)</div><div className="kpi-value mono text-green">{fmtTL(kvCalc.saving, true)}</div></div>
            <div className="kpi-card"><div className="kpi-label">Efektif Vergi Oranı</div><div className="kpi-value mono text-purple">%{kvCalc.effRate.toFixed(2)}</div></div>
          </div>
        </div>
      )}
    </div>
  );
};
