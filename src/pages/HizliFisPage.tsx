import React, { useMemo, useState } from 'react';
import { FileSpreadsheet, Plus, Trash2, Zap } from 'lucide-react';
import { exportLucaVoucherExcel } from '../engines/files';
import { fmtTL } from '../engines/format';
import type { Firm, LucaVoucher, LucaVoucherLine } from '../store/types';

interface HizliFisPageProps {
  activeFirm: Firm | undefined;
  onToast: (msg: string) => void;
}

export const HizliFisPage: React.FC<HizliFisPageProps> = ({ activeFirm, onToast }) => {
  const [tab, setTab] = useState<'gider' | 'binek' | 'ticari' | 'arac' | 'serbest'>('binek');
  const [date, setDate] = useState('30.09.2026');
  const [docNo, setDocNo] = useState('FAT-2026-001');

  // Genel gider & Binek oto
  const [expenseCode, setExpenseCode] = useState('770.01.002');
  const [payCode, setPayCode] = useState('102.01.001');
  const [amount, setAmount] = useState(12000);
  const [vatRate, setVatRate] = useState(20);
  const [desc, setDesc] = useState('Binek araç akaryakıt & bakım gideri');

  // Ticari mal
  const [tradeDir, setTradeDir] = useState<'alis' | 'satis'>('satis');
  const [tradeSub, setTradeSub] = useState(50000);
  const [tradeVat, setTradeVat] = useState(20);
  const [tradeCari, setTradeCari] = useState('120.01.001');

  // Araç satışı (254 / 257 / 391 / 679-689-549)
  const [carCost, setCarCost] = useState(490000);
  const [carAccDep, setCarAccDep] = useState(196000);
  const [carSaleNet, setCarSaleNet] = useState(420000);
  const [carVatRate, setCarVatRate] = useState(20);
  const [useYenileme, setUseYenileme] = useState(false);

  // Serbest mahsup
  const [manualLines, setManualLines] = useState<LucaVoucherLine[]>([
    { code: '770.01.002', account_name: 'GENEL YÖNETİM GİDERLERİ', description: 'Ofis kırtasiye gideri', debit: 5000, credit: 0 },
    { code: '191.01.001', account_name: 'İNDİRİLECEK KDV %20', description: 'KDV %20', debit: 1000, credit: 0 },
    { code: '100.01.001', account_name: 'MERKEZ TL KASA', description: 'Nakit ödeme', debit: 0, credit: 6000 },
  ]);

  const lines = useMemo<LucaVoucherLine[]>(() => {
    const r2 = (n: number) => Math.round(n * 100) / 100;
    if (tab === 'gider') {
      const vat = r2(amount * (vatRate / 100));
      const tot = r2(amount + vat);
      return [
        { code: expenseCode, account_name: 'GİDER HESABI', description: desc, debit: amount, credit: 0 },
        ...(vat > 0 ? [{ code: '191.01.001', account_name: `İNDİRİLECEK KDV %${vatRate}`, description: desc, debit: vat, credit: 0 }] : []),
        { code: payCode, account_name: 'ÖDEME / CARİ HESAP', description: desc, debit: 0, credit: tot },
      ];
    }
    if (tab === 'binek') {
      const vat = r2(amount * (vatRate / 100));
      const tot = r2(amount + vat);
      const exp70 = r2(amount * 0.7);
      const exp30 = r2(amount - exp70);
      const vat70 = r2(vat * 0.7);
      const vat30 = r2(vat - vat70);
      return [
        { code: expenseCode, account_name: 'BİNEK OTO GİDERİ (%70 İNDİRİLEBİLİR)', description: `${desc} (%70)`, debit: exp70, credit: 0 },
        { code: '689.01.001', account_name: 'KKEG – BİNEK OTO %30 GİDER KISITLAMASI', description: `${desc} (%30 KKEG)`, debit: exp30, credit: 0 },
        { code: '191.01.001', account_name: `İNDİRİLECEK KDV (%70)`, description: `KDV %${vatRate} (%70)`, debit: vat70, credit: 0 },
        { code: '689.02.001', account_name: 'KKEG – BİNEK OTO %30 İNDİRİLEMEYEN KDV', description: `KDV %${vatRate} (%30 KKEG)`, debit: vat30, credit: 0 },
        { code: payCode, account_name: 'ÖDEME / CARİ HESAP', description: desc, debit: 0, credit: tot },
      ];
    }
    if (tab === 'ticari') {
      const vat = r2(tradeSub * (tradeVat / 100));
      const tot = r2(tradeSub + vat);
      if (tradeDir === 'alis') {
        return [
          { code: '153.01.001', account_name: 'TİCARİ MALLAR', description: `Ticari mal alışı · ${docNo}`, debit: tradeSub, credit: 0 },
          { code: '191.01.001', account_name: `İNDİRİLECEK KDV %${tradeVat}`, description: `Alış KDV · ${docNo}`, debit: vat, credit: 0 },
          { code: tradeCari, account_name: 'SATICI CARİ', description: docNo, debit: 0, credit: tot },
        ];
      }
      return [
        { code: tradeCari, account_name: 'ALICI CARİ', description: `Ticari mal satışı · ${docNo}`, debit: tot, credit: 0 },
        { code: '600.01.001', account_name: 'YURTİÇİ SATIŞLAR', description: `Satış matrahı · ${docNo}`, debit: 0, credit: tradeSub },
        { code: '391.01.001', account_name: `HESAPLANAN KDV %${tradeVat}`, description: `Satış KDV · ${docNo}`, debit: 0, credit: vat },
      ];
    }
    if (tab === 'arac') {
      const vat = r2(carSaleNet * (carVatRate / 100));
      const gross = r2(carSaleNet + vat);
      const netBook = r2(carCost - carAccDep);
      const profit = r2(carSaleNet - netBook);
      const out: LucaVoucherLine[] = [
        { code: '102.01.001', account_name: 'BANKA / ALICI TAHSİLAT', description: `Taşıt satış bedeli (KDV dahil) · ${docNo}`, debit: gross, credit: 0 },
        { code: '257.01.001', account_name: 'BİRİKMİŞ AMORTİSMANLAR', description: 'Satılan taşıt amortisman kapatma', debit: carAccDep, credit: 0 },
      ];
      if (profit < 0) {
        out.push({ code: '689.01.001', account_name: 'DİĞER OLAĞANDIŞI GİDER VE ZARARLAR', description: 'Taşıt satış zararı', debit: Math.abs(profit), credit: 0 });
      }
      out.push({ code: '254.01.001', account_name: 'TAŞITLAR', description: 'Satılan taşıt maliyet kapatma', debit: 0, credit: carCost });
      if (vat > 0) {
        out.push({ code: '391.01.001', account_name: `HESAPLANAN KDV %${carVatRate}`, description: `Taşıt satış KDV %${carVatRate}`, debit: 0, credit: vat });
      }
      if (profit > 0) {
        out.push({
          code: useYenileme ? '549.01.001' : '679.01.001',
          account_name: useYenileme ? 'ÖZEL FONLAR (VUK 328 YENİLEME FONU)' : 'DİĞER OLAĞANDIŞI GELİR VE KÂRLAR',
          description: useYenileme ? 'Taşıt satış kârı (Yenileme fonuna aktarım)' : 'Taşıt satış kârı',
          debit: 0,
          credit: profit,
        });
      }
      return out.filter((l) => l.debit > 0 || l.credit > 0);
    }
    return manualLines;
  }, [tab, amount, vatRate, expenseCode, payCode, desc, tradeDir, tradeSub, tradeVat, tradeCari, docNo, carCost, carAccDep, carSaleNet, carVatRate, useYenileme, manualLines]);

  const totDebit = Math.round(lines.reduce((s, l) => s + (l.debit || 0), 0) * 100) / 100;
  const totCredit = Math.round(lines.reduce((s, l) => s + (l.credit || 0), 0) * 100) / 100;
  const balanced = Math.abs(totDebit - totCredit) < 0.01 && totDebit > 0;

  const handleExport = () => {
    if (!balanced) {
      onToast('Hata: Borç ve Alacak toplamı eşit olmadan Luca fişi oluşturulamaz.');
      return;
    }
    const voucher: LucaVoucher = { date, voucher_no: 1, doc_type: 'MF', doc_no: docNo, lines };
    exportLucaVoucherExcel(activeFirm?.name || 'Firma', [voucher], `hizli_fis_${tab}_${docNo}.xlsx`);
    onToast('Dengeli yevmiye fişi Luca Excel olarak indirildi.');
  };

  return (
    <div className="page-stack">
      <div className="card card-compact">
        <div className="toolbar-row">
          <Zap size={19} className="text-amber" />
          <div>
            <h1 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>Hızlı Fiş / Fatura Üretici</h1>
            <div className="helper-note">Binek oto 70/30 kısıtlaması, araç satışı (254/257/679/549), genel gider ve ticari mal şablonlarıyla saniyeler içinde Luca fişi üretin.</div>
          </div>
          <div className="spacer" />
          <input className="input mono" style={{ width: 112 }} value={date} onChange={(e) => setDate(e.target.value)} />
          <input className="input mono" style={{ width: 130 }} value={docNo} onChange={(e) => setDocNo(e.target.value)} />
          <button className="btn btn-green" onClick={handleExport}>
            <FileSpreadsheet size={14} /> Luca Fiş Excel&apos;i
          </button>
        </div>

        <div className="tabs-bar" style={{ marginTop: 12 }}>
          {[
            ['binek', 'Binek Oto (70/30 Kısıtlama)'],
            ['gider', 'Genel Gider Fişi'],
            ['ticari', 'Ticari Mal Alış / Satış'],
            ['arac', 'Araç Satışı (254/257/679)'],
            ['serbest', 'Serbest Mahsup Fişi'],
          ].map(([id, label]) => (
            <button key={id} className={`tab-btn ${tab === id ? 'active' : ''}`} onClick={() => setTab(id as any)}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Inputs per mode */}
      <div className="card card-compact">
        {(tab === 'gider' || tab === 'binek') && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
            <div>
              <label className="helper-note">KDV Hariç Tutar (TL)</label>
              <input className="input mono" type="number" style={{ width: '100%' }} value={amount} onChange={(e) => setAmount(Number(e.target.value))} />
            </div>
            <div>
              <label className="helper-note">KDV Oranı (%)</label>
              <select className="select mono" style={{ width: '100%' }} value={vatRate} onChange={(e) => setVatRate(Number(e.target.value))}>
                <option value={20}>%20</option>
                <option value={10}>%10</option>
                <option value={1}>%1</option>
                <option value={0}>%0</option>
              </select>
            </div>
            <div>
              <label className="helper-note">Gider Hesabı</label>
              <input className="input mono" style={{ width: '100%' }} value={expenseCode} onChange={(e) => setExpenseCode(e.target.value)} />
            </div>
            <div>
              <label className="helper-note">Ödeme / Cari Hesap</label>
              <input className="input mono" style={{ width: '100%' }} value={payCode} onChange={(e) => setPayCode(e.target.value)} />
            </div>
            <div style={{ gridColumn: 'span 2' }}>
              <label className="helper-note">Fiş Açıklaması</label>
              <input className="input" style={{ width: '100%' }} value={desc} onChange={(e) => setDesc(e.target.value)} />
            </div>
          </div>
        )}

        {tab === 'ticari' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
            <div>
              <label className="helper-note">İşlem Türü</label>
              <select className="select" style={{ width: '100%' }} value={tradeDir} onChange={(e) => { const d = e.target.value as 'alis' | 'satis'; setTradeDir(d); setTradeCari(d === 'satis' ? '120.01.001' : '320.01.014'); }}>
                <option value="satis">Ticari Mal Satışı (600)</option>
                <option value="alis">Ticari Mal Alışı (153)</option>
              </select>
            </div>
            <div>
              <label className="helper-note">Matrah (KDV Hariç TL)</label>
              <input className="input mono" type="number" style={{ width: '100%' }} value={tradeSub} onChange={(e) => setTradeSub(Number(e.target.value))} />
            </div>
            <div>
              <label className="helper-note">KDV (%)</label>
              <select className="select mono" style={{ width: '100%' }} value={tradeVat} onChange={(e) => setTradeVat(Number(e.target.value))}>
                <option value={20}>%20</option>
                <option value={10}>%10</option>
                <option value={1}>%1</option>
              </select>
            </div>
            <div>
              <label className="helper-note">Cari Hesap (120 / 320)</label>
              <input className="input mono" style={{ width: '100%' }} value={tradeCari} onChange={(e) => setTradeCari(e.target.value)} />
            </div>
          </div>
        )}

        {tab === 'arac' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 10, alignItems: 'end' }}>
            <div>
              <label className="helper-note">254 Aktif Kayıtlı Maliyet (TL)</label>
              <input className="input mono" type="number" style={{ width: '100%' }} value={carCost} onChange={(e) => setCarCost(Number(e.target.value))} />
            </div>
            <div>
              <label className="helper-note">257 Birikmiş Amortisman (TL)</label>
              <input className="input mono" type="number" style={{ width: '100%' }} value={carAccDep} onChange={(e) => setCarAccDep(Number(e.target.value))} />
            </div>
            <div>
              <label className="helper-note">KDV Hariç Satış Bedeli (TL)</label>
              <input className="input mono" type="number" style={{ width: '100%' }} value={carSaleNet} onChange={(e) => setCarSaleNet(Number(e.target.value))} />
            </div>
            <div>
              <label className="helper-note">KDV Oranı</label>
              <select className="select mono" style={{ width: '100%' }} value={carVatRate} onChange={(e) => setCarVatRate(Number(e.target.value))}>
                <option value={20}>%20 (Ticari Araç)</option>
                <option value={1}>%1 (Binek Oto)</option>
              </select>
            </div>
            <label className="checkbox-label" style={{ paddingBottom: 8 }}>
              <input type="checkbox" checked={useYenileme} onChange={(e) => setUseYenileme(e.target.checked)} />
              Kârı 549 Yenileme Fonuna Al
            </label>
          </div>
        )}

        {tab === 'serbest' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {manualLines.map((ml, idx) => (
              <div key={idx} style={{ display: 'grid', gridTemplateColumns: '120px 1fr 130px 130px 38px', gap: 8 }}>
                <input className="input mono" value={ml.code} onChange={(e) => setManualLines(manualLines.map((x, i) => i === idx ? { ...x, code: e.target.value } : x))} placeholder="Hesap kodu" />
                <input className="input" value={ml.description} onChange={(e) => setManualLines(manualLines.map((x, i) => i === idx ? { ...x, description: e.target.value } : x))} placeholder="Açıklama" />
                <input className="input mono" type="number" value={ml.debit} onChange={(e) => setManualLines(manualLines.map((x, i) => i === idx ? { ...x, debit: Number(e.target.value) } : x))} placeholder="Borç" />
                <input className="input mono" type="number" value={ml.credit} onChange={(e) => setManualLines(manualLines.map((x, i) => i === idx ? { ...x, credit: Number(e.target.value) } : x))} placeholder="Alacak" />
                <button className="btn btn-sm btn-danger" onClick={() => setManualLines(manualLines.filter((_, i) => i !== idx))}><Trash2 size={13} /></button>
              </div>
            ))}
            <div>
              <button className="btn btn-sm" onClick={() => setManualLines([...manualLines, { code: '', account_name: '', description: '', debit: 0, credit: 0 }])}>
                <Plus size={13} /> Satır Ekle
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Live Balanced Journal Voucher Preview */}
      <div className="card">
        <div className="toolbar-row" style={{ marginBottom: 10 }}>
          <div style={{ fontWeight: 700, fontSize: 14.5 }}>Yevmiye Fişi Önizleme</div>
          <div className="spacer" />
          <span className={`pill ${balanced ? 'pill-green' : 'pill-red'}`}>
            {balanced ? 'Dengeli (Borç = Alacak)' : `Fark: ${fmtTL(Math.abs(totDebit - totCredit), true)}`}
          </span>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr><th>Hesap Kodu</th><th>Hesap Adı</th><th>Açıklama</th><th className="num-col">Borç (TL)</th><th className="num-col">Alacak (TL)</th></tr>
            </thead>
            <tbody>
              {lines.map((l, i) => (
                <tr key={i}>
                  <td className="mono" style={{ fontWeight: 700 }}>{l.code}</td>
                  <td>{l.account_name}</td>
                  <td>{l.description}</td>
                  <td className="num-col">{l.debit > 0 ? fmtTL(l.debit) : ''}</td>
                  <td className="num-col">{l.credit > 0 ? fmtTL(l.credit) : ''}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr style={{ background: 'var(--bg-table-head)', fontWeight: 800 }}>
                <td colSpan={3} style={{ padding: '9px 10px' }}>FİŞ TOPLAMI</td>
                <td className="num-col" style={{ padding: '9px 10px' }}>{fmtTL(totDebit)}</td>
                <td className="num-col" style={{ padding: '9px 10px' }}>{fmtTL(totCredit)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
};
