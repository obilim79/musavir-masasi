import React, { useMemo, useState } from 'react';
import { Calculator } from 'lucide-react';
import {
  calcAdat,
  calcGecikmeZammi,
  calcGrossToNetSchedule2026,
  calcKidemIhbar2026,
  calcReeskont,
  GECIKME_MONTHLY_2026,
  KIDEM_CAP_2026,
  solveGrossFromTargetNet2026,
  TCMB_AVANS_RATE_2026,
} from '../engines/calculators';
import { computeAssetSchedule } from '../engines/accounting';
import { fmtTL } from '../engines/format';

export const HesaplamaPage: React.FC = () => {
  const [tool, setTool] = useState<'kdv' | 'maas' | 'isveren' | 'kidem' | 'gecikme' | 'reeskont' | 'amortisman' | 'damga'>('kdv');

  // 1. KDV
  const [kdvAmt, setKdvAmt] = useState(10000);
  const [kdvRate, setKdvRate] = useState(20);
  const [kdvIncluded, setKdvIncluded] = useState(false);
  const [tevkifat, setTevkifat] = useState(0); // e.g., 0, 2, 3, 4, 5, 7, 9 (out of 10)

  // 2 & 3. Maaş & İşveren
  const [maasMode, setMaasMode] = useState<'brut' | 'net'>('brut');
  const [maasInput, setMaasInput] = useState(45000);
  const [disc5pt, setDisc5pt] = useState(true);

  // 4. Kıdem & İhbar
  const [kidemGross, setKidemGross] = useState(55000);
  const [kYears, setKYears] = useState(4);
  const [kMonths, setKMonths] = useState(6);
  const [kDays, setKDays] = useState(15);

  // 5. Gecikme Zammı & Adat
  const [gzPrincipal, setGzPrincipal] = useState(50000);
  const [gzDays, setGzDays] = useState(45);
  const [adatBal, setAdatBal] = useState(250000);
  const [adatDays, setAdatDays] = useState(90);

  // 6. Reeskont
  const [reesNominal, setReesNominal] = useState(150000);
  const [reesDays, setReesDays] = useState(60);
  const [reesRate, setReesRate] = useState(TCMB_AVANS_RATE_2026);

  // 7. Hızlı Amortisman
  const [amCost, setAmCost] = useState(600000);
  const [amLife, setAmLife] = useState(5);
  const [amMethod, setAmMethod] = useState<'normal' | 'azalan'>('normal');

  // 8. Damga Vergisi
  const [dvBase, setDvBase] = useState(500000);
  const [dvRatePermille, setDvRatePermille] = useState(9.48);

  const kdvCalc = useMemo(() => {
    const net = kdvIncluded ? kdvAmt / (1 + kdvRate / 100) : kdvAmt;
    const vat = net * (kdvRate / 100);
    const gross = net + vat;
    const withheld = vat * (tevkifat / 10);
    const payableVat = vat - withheld;
    return { net, vat, gross, withheld, payableVat, grandTotal: net + payableVat };
  }, [kdvAmt, kdvRate, kdvIncluded, tevkifat]);

  const effectiveGross = useMemo(
    () => (maasMode === 'brut' ? maasInput : solveGrossFromTargetNet2026(maasInput)),
    [maasMode, maasInput]
  );
  const payrollRows = useMemo(() => calcGrossToNetSchedule2026(effectiveGross, disc5pt), [effectiveGross, disc5pt]);
  const kidemCalc = useMemo(() => calcKidemIhbar2026(kidemGross, kYears, kMonths, kDays), [kidemGross, kYears, kMonths, kDays]);
  const gzCalc = useMemo(() => calcGecikmeZammi(gzPrincipal, gzDays, GECIKME_MONTHLY_2026), [gzPrincipal, gzDays]);
  const adatCalc = useMemo(() => calcAdat(adatBal, adatDays, TCMB_AVANS_RATE_2026), [adatBal, adatDays]);
  const reesCalc = useMemo(() => calcReeskont(reesNominal, reesDays, reesRate), [reesNominal, reesDays, reesRate]);
  const amRows = useMemo(
    () => computeAssetSchedule({ id: 0, firm_id: 0, account_code: '253', acc_dep_code: '257', expense_code: '730', name: 'Simülasyon', acquisition_date: '2026-01-01', cost: amCost, useful_life: amLife, method: amMethod, is_passenger_car: false }),
    [amCost, amLife, amMethod]
  );

  return (
    <div className="page-stack">
      <div className="card card-compact">
        <div className="toolbar-row">
          <Calculator size={19} className="text-green" />
          <div>
            <h1 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>Muhasebe Hesaplama Araçları (2026 Mevzuatı)</h1>
            <div className="helper-note">musavirmasasi.com/hesaplama/ üzerindeki 8 resmi hesaplayıcının tamamı tek ekranda, 2026 oran ve tavanlarıyla.</div>
          </div>
        </div>
        <div className="tabs-bar" style={{ marginTop: 12 }}>
          {[
            ['kdv', '1 · KDV'],
            ['maas', '2 · Net ↔ Brüt Maaş'],
            ['isveren', '3 · İşveren Maliyeti'],
            ['kidem', '4 · Kıdem & İhbar'],
            ['gecikme', '5 · Gecikme Zammı & Adat'],
            ['reeskont', '6 · Reeskont'],
            ['amortisman', '7 · Amortisman'],
            ['damga', '8 · Damga Vergisi'],
          ].map(([id, label]) => (
            <button key={id} className={`tab-btn ${tool === id ? 'active' : ''}`} onClick={() => setTool(id as any)}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {tool === 'kdv' && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10 }}>
            <div><label className="helper-note">Tutar (TL)</label><input className="input mono" type="number" style={{ width: '100%' }} value={kdvAmt} onChange={(e) => setKdvAmt(Number(e.target.value))} /></div>
            <div>
              <label className="helper-note">KDV Oranı</label>
              <select className="select mono" style={{ width: '100%' }} value={kdvRate} onChange={(e) => setKdvRate(Number(e.target.value))}>
                <option value={20}>%20</option><option value={10}>%10</option><option value={1}>%1</option>
              </select>
            </div>
            <div>
              <label className="helper-note">Hesaplama Şekli</label>
              <select className="select" style={{ width: '100%' }} value={kdvIncluded ? 'in' : 'ex'} onChange={(e) => setKdvIncluded(e.target.value === 'in')}>
                <option value="ex">KDV Hariç → Dahil</option><option value="in">KDV Dahil → Hariç</option>
              </select>
            </div>
            <div>
              <label className="helper-note">KDV Tevkifatı</label>
              <select className="select mono" style={{ width: '100%' }} value={tevkifat} onChange={(e) => setTevkifat(Number(e.target.value))}>
                <option value={0}>Tevkifat Yok</option><option value={2}>2/10</option><option value={3}>3/10</option><option value={4}>4/10</option><option value={5}>5/10</option><option value={7}>7/10</option><option value={9}>9/10</option>
              </select>
            </div>
          </div>
          <div className="kpi-grid-4">
            <div className="kpi-card"><div className="kpi-label">Matrah (KDV Hariç)</div><div className="kpi-value mono">{fmtTL(kdvCalc.net, true)}</div></div>
            <div className="kpi-card"><div className="kpi-label">Hesaplanan KDV</div><div className="kpi-value mono text-purple">{fmtTL(kdvCalc.vat, true)}</div></div>
            <div className="kpi-card"><div className="kpi-label">Tevkif Edilen KDV</div><div className="kpi-value mono text-amber">{fmtTL(kdvCalc.withheld, true)}</div></div>
            <div className="kpi-card"><div className="kpi-label">Tahsil Edilecek Toplam</div><div className="kpi-value mono text-green">{fmtTL(kdvCalc.grandTotal, true)}</div></div>
          </div>
        </div>
      )}

      {(tool === 'maas' || tool === 'isveren') && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="toolbar-row">
            <select className="select" value={maasMode} onChange={(e) => setMaasMode(e.target.value as any)}>
              <option value="brut">Brütten Nete (2026)</option>
              <option value="net">Netten Brüte (Ocak Bazlı)</option>
            </select>
            <input className="input mono" type="number" style={{ width: 150 }} value={maasInput} onChange={(e) => setMaasInput(Number(e.target.value))} />
            <label className="checkbox-label">
              <input type="checkbox" checked={disc5pt} onChange={(e) => setDisc5pt(e.target.checked)} />
              5510 5-Puan İndirimi Uygula
            </label>
            <div className="spacer" />
            <span className="pill pill-green">2026 Asgari Ücret GV/DV İstisnası Dahil</span>
          </div>

          <div className="kpi-grid-4">
            <div className="kpi-card"><div className="kpi-label">Aylık Brüt Ücret</div><div className="kpi-value mono">{fmtTL(effectiveGross, true)}</div></div>
            <div className="kpi-card"><div className="kpi-label">Ocak Net Ele Geçen</div><div className="kpi-value mono text-green">{fmtTL(payrollRows[0].net, true)}</div></div>
            <div className="kpi-card"><div className="kpi-label">12 Ay Ort. Net</div><div className="kpi-value mono text-cyan">{fmtTL(payrollRows.reduce((s, r) => s + r.net, 0) / 12, true)}</div></div>
            <div className="kpi-card"><div className="kpi-label">Toplam İşveren Maliyeti</div><div className="kpi-value mono text-amber">{fmtTL(payrollRows[0].employerCost, true)}</div></div>
          </div>

          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Ay</th><th className="num-col">Brüt</th><th className="num-col">SGK+İşsizlik</th><th className="num-col">Ödenecek GV</th><th className="num-col">Damga V.</th><th className="num-col">Net Maaş</th><th className="num-col">İşveren Maliyeti</th></tr></thead>
              <tbody>
                {payrollRows.map((r) => (
                  <tr key={r.month}>
                    <td style={{ fontWeight: 600 }}>{r.month}</td>
                    <td className="num-col">{fmtTL(r.gross)}</td>
                    <td className="num-col">{fmtTL(r.sgkEmp)}</td>
                    <td className="num-col">{fmtTL(r.gv)}</td>
                    <td className="num-col">{fmtTL(r.dv)}</td>
                    <td className="num-col text-green" style={{ fontWeight: 700 }}>{fmtTL(r.net)}</td>
                    <td className="num-col text-amber">{fmtTL(r.employerCost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tool === 'kidem' && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10 }}>
            <div><label className="helper-note">Giydirilmiş Brüt Ücret (TL)</label><input className="input mono" type="number" style={{ width: '100%' }} value={kidemGross} onChange={(e) => setKidemGross(Number(e.target.value))} /></div>
            <div><label className="helper-note">Çalışma Yılı</label><input className="input mono" type="number" min={0} style={{ width: '100%' }} value={kYears} onChange={(e) => setKYears(Number(e.target.value))} /></div>
            <div><label className="helper-note">Ay</label><input className="input mono" type="number" min={0} max={11} style={{ width: '100%' }} value={kMonths} onChange={(e) => setKMonths(Number(e.target.value))} /></div>
            <div><label className="helper-note">Gün</label><input className="input mono" type="number" min={0} max={30} style={{ width: '100%' }} value={kDays} onChange={(e) => setKDays(Number(e.target.value))} /></div>
          </div>
          <div className="helper-note">2026 Kıdem Tazminatı Tavanı: <strong className="mono">{fmtTL(KIDEM_CAP_2026, true)}</strong> · İhbar Süresi: <strong>{kidemCalc.noticeWeeks} hafta</strong></div>
          <div className="kpi-grid-4">
            <div className="kpi-card"><div className="kpi-label">Net Kıdem Tazminatı</div><div className="kpi-value mono text-green">{fmtTL(kidemCalc.netKidem, true)}</div><div className="kpi-sub">Damga V.: {fmtTL(kidemCalc.kidemDv, true)}</div></div>
            <div className="kpi-card"><div className="kpi-label">Net İhbar Tazminatı</div><div className="kpi-value mono text-cyan">{fmtTL(kidemCalc.netIhbar, true)}</div><div className="kpi-sub">GV+DV: {fmtTL(kidemCalc.ihbarGv + kidemCalc.ihbarDv, true)}</div></div>
            <div className="kpi-card"><div className="kpi-label">Brüt Toplam</div><div className="kpi-value mono">{fmtTL(kidemCalc.grossKidem + kidemCalc.grossIhbar, true)}</div></div>
            <div className="kpi-card"><div className="kpi-label">Toplam Net Ödeme</div><div className="kpi-value mono text-purple">{fmtTL(kidemCalc.totalNet, true)}</div></div>
          </div>
        </div>
      )}

      {tool === 'gecikme' && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <h2 style={{ margin: 0, fontSize: 15 }}>6183 Vergi / SGK Gecikme Zammı (Aylık %{GECIKME_MONTHLY_2026})</h2>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div><label className="helper-note">Vergi / Prim Aslı (TL)</label><input className="input mono" type="number" style={{ width: '100%' }} value={gzPrincipal} onChange={(e) => setGzPrincipal(Number(e.target.value))} /></div>
              <div><label className="helper-note">Geciken Gün Sayısı</label><input className="input mono" type="number" style={{ width: '100%' }} value={gzDays} onChange={(e) => setGzDays(Number(e.target.value))} /></div>
            </div>
            <div className="formula-banner">
              <span>Gecikme Zammı: <strong className="mono text-amber">{fmtTL(gzCalc.interest, true)}</strong></span>
              <span>· Toplam Ödenecek: <strong className="mono text-green">{fmtTL(gzCalc.total, true)}</strong></span>
            </div>
          </div>

          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <h2 style={{ margin: 0, fontSize: 15 }}>Kasa / 131 Adat Faizi (TCMB %{TCMB_AVANS_RATE_2026} + %20 KDV)</h2>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div><label className="helper-note">Ortalama Fazla Bakiye (TL)</label><input className="input mono" type="number" style={{ width: '100%' }} value={adatBal} onChange={(e) => setAdatBal(Number(e.target.value))} /></div>
              <div><label className="helper-note">Dönem Gün Sayısı</label><input className="input mono" type="number" style={{ width: '100%' }} value={adatDays} onChange={(e) => setAdatDays(Number(e.target.value))} /></div>
            </div>
            <div className="formula-banner">
              <span>Adat Faizi: <strong className="mono text-cyan">{fmtTL(adatCalc.interest, true)}</strong></span>
              <span>+ KDV: <strong className="mono">{fmtTL(adatCalc.vat, true)}</strong></span>
              <span>= Fatura: <strong className="mono text-purple">{fmtTL(adatCalc.total, true)}</strong></span>
            </div>
          </div>
        </div>
      )}

      {tool === 'reeskont' && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
            <div><label className="helper-note">Senet / Çek Nominal Tutarı (TL)</label><input className="input mono" type="number" style={{ width: '100%' }} value={reesNominal} onChange={(e) => setReesNominal(Number(e.target.value))} /></div>
            <div><label className="helper-note">Vadeye Kalan Gün</label><input className="input mono" type="number" style={{ width: '100%' }} value={reesDays} onChange={(e) => setReesDays(Number(e.target.value))} /></div>
            <div><label className="helper-note">TCMB Avans Faiz Oranı (%)</label><input className="input mono" type="number" step="0.05" style={{ width: '100%' }} value={reesRate} onChange={(e) => setReesRate(Number(e.target.value))} /></div>
          </div>
          <div className="kpi-grid-4">
            <div className="kpi-card"><div className="kpi-label">Nominal Değer</div><div className="kpi-value mono">{fmtTL(reesCalc.nominalAmount, true)}</div></div>
            <div className="kpi-card"><div className="kpi-label">Peşin (Tasarruf) Değeri</div><div className="kpi-value mono text-cyan">{fmtTL(reesCalc.presentValue, true)}</div></div>
            <div className="kpi-card"><div className="kpi-label">Reeskont Tutarı (657 / 647)</div><div className="kpi-value mono text-amber">{fmtTL(reesCalc.reeskont, true)}</div></div>
            <div className="kpi-card"><div className="kpi-label">Formül</div><div className="kpi-sub mono" style={{ marginTop: 8 }}>F = A − (A×36000)/(36000+m×t)</div></div>
          </div>
        </div>
      )}

      {tool === 'amortisman' && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
            <div><label className="helper-note">Maliyet Bedeli (TL)</label><input className="input mono" type="number" style={{ width: '100%' }} value={amCost} onChange={(e) => setAmCost(Number(e.target.value))} /></div>
            <div><label className="helper-note">Faydalı Ömür (Yıl)</label><input className="input mono" type="number" min={1} max={50} style={{ width: '100%' }} value={amLife} onChange={(e) => setAmLife(Number(e.target.value))} /></div>
            <div><label className="helper-note">Yöntem</label><select className="select" style={{ width: '100%' }} value={amMethod} onChange={(e) => setAmMethod(e.target.value as any)}><option value="normal">Normal Amortisman</option><option value="azalan">Azalan Bakiyeler (2×)</option></select></div>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Yıl</th><th className="num-col">Oran</th><th className="num-col">Yıllık Amortisman</th><th className="num-col">Birikmiş</th><th className="num-col">Net Değer</th></tr></thead>
              <tbody>
                {amRows.map((r) => (
                  <tr key={r.year}>
                    <td className="mono" style={{ fontWeight: 700 }}>{r.year}</td>
                    <td className="num-col">%{r.ratePct}</td>
                    <td className="num-col text-green" style={{ fontWeight: 700 }}>{fmtTL(r.annualDep)}</td>
                    <td className="num-col">{fmtTL(r.accumulated)}</td>
                    <td className="num-col">{fmtTL(r.netBookValue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tool === 'damga' && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div><label className="helper-note">Sözleşme / Belge Tutarı (TL)</label><input className="input mono" type="number" style={{ width: '100%' }} value={dvBase} onChange={(e) => setDvBase(Number(e.target.value))} /></div>
            <div>
              <label className="helper-note">Belge Türü (Binde Oran)</label>
              <select className="select" style={{ width: '100%' }} value={dvRatePermille} onChange={(e) => setDvRatePermille(Number(e.target.value))}>
                <option value={9.48}>Belli Parayı İhtiva Eden Sözleşmeler (‰9,48)</option>
                <option value={1.89}>Kira Mukavelenameleri (‰1,89)</option>
                <option value={5.69}>İhale Kararları (‰5,69)</option>
                <option value={7.59}>Maaş / Ücret Bordroları (‰7,59)</option>
                <option value={4.55}>Fesihnameler (‰4,55)</option>
              </select>
            </div>
          </div>
          <div className="formula-banner">
            <span>Hesaplanan Damga Vergisi (‰{dvRatePermille}):</span>
            <span className="mono text-purple" style={{ fontSize: 18 }}>{fmtTL((dvBase * dvRatePermille) / 1000, true)}</span>
          </div>
        </div>
      )}
    </div>
  );
};
