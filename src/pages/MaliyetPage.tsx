import React, { useMemo, useState } from 'react';
import { Factory, FileSpreadsheet } from 'lucide-react';
import { exportLucaVoucherExcel } from '../engines/files';
import { fmtTL } from '../engines/format';
import { useAppStore } from '../store/AppContext';
import type { Firm, LucaVoucher } from '../store/types';

interface MaliyetPageProps {
  activeFirm: Firm | undefined;
  period: string;
  onToast: (msg: string) => void;
}

export const MaliyetPage: React.FC<MaliyetPageProps> = ({ activeFirm, period, onToast }) => {
  const { getFirmAccounts } = useAppStore();
  const [mode, setMode] = useState<'uretim' | 'ticari' | 'agac'>('uretim');
  const accounts = activeFirm ? getFirmAccounts(activeFirm.id, period) : [];

  const sumPrefix = (p: string) => accounts.filter((a) => a.code.startsWith(p)).reduce((s, a) => s + a.debit_balance, 0);
  const sumSales = () => accounts.filter((a) => a.code.startsWith('600') || a.code.startsWith('601')).reduce((s, a) => s + a.credit_balance, 0);

  // Üretim maliyeti inputs seeded from live mizan
  const [d710, setD710] = useState(() => sumPrefix('710') || 540000);
  const [d720, setD720] = useState(() => sumPrefix('720') || 295000);
  const [d730, setD730] = useState(() => sumPrefix('730') || 195000);
  const [db151, setDb151] = useState(() => sumPrefix('151') || 80000);
  const [ds151, setDs151] = useState(55000);
  const [db152, setDb152] = useState(() => sumPrefix('152') || 430000);
  const [ds152, setDs152] = useState(290000);

  // Ticari Mal SMM
  const [tBas, setTBas] = useState(150000);
  const [tAlis, setTAlis] = useState(410000);
  const [tSon, setTSon] = useState(185000);
  const [tSatis, setTSatis] = useState(() => sumSales() > 0 ? 520000 : 520000);

  // Ağaç / Kereste İmalatı
  const [tomrukM3, setTomrukM3] = useState(120);
  const [tomrukFiyat, setTomrukFiyat] = useState(6400);
  const [nakliye, setNakliye] = useState(48000);
  const [firePct, setFirePct] = useState(14);
  const [talasGelir, setTalasGelir] = useState(22000);
  const [uretilenAdet, setUretilenAdet] = useState(1850);

  const uretimCalc = useMemo(() => {
    const toplamUretimGideri = d710 + d720 + d730;
    const uretilenMamul = Math.max(0, toplamUretimGideri + db151 - ds151);
    const smm620 = Math.max(0, uretilenMamul + db152 - ds152);
    const vouchers: LucaVoucher[] = [
      {
        title: '1 · 7/A Üretim Maliyeti Yansıtma (151)',
        date: '30.09.2026',
        voucher_no: 1,
        doc_type: 'MF',
        doc_no: `URT-1-${period}`,
        lines: [
          { code: '151.01.001', account_name: 'YARI MAMULLER – ÜRETİM', description: 'Üretim giderleri aktarımı', debit: toplamUretimGideri, credit: 0 },
          { code: '711.01', account_name: 'DİREKT İLK MADDE YANSITMA', description: '710 yansıtma', debit: 0, credit: d710 },
          { code: '721.01', account_name: 'DİREKT İŞÇİLİK YANSITMA', description: '720 yansıtma', debit: 0, credit: d720 },
          { code: '731.01', account_name: 'GENEL ÜRETİM YANSITMA', description: '730 yansıtma', debit: 0, credit: d730 },
        ],
      },
      {
        title: '2 · Yarı Mamulden Mamule Aktarım (151 → 152)',
        date: '30.09.2026',
        voucher_no: 2,
        doc_type: 'MF',
        doc_no: `URT-2-${period}`,
        lines: [
          { code: '152.01.001', account_name: 'MAMULLER', description: 'Tamamlanan üretim maliyeti', debit: uretilenMamul, credit: 0 },
          { code: '151.01.001', account_name: 'YARI MAMULLER – ÜRETİM', description: 'Üretimden çıkış', debit: 0, credit: uretilenMamul },
        ],
      },
      {
        title: '3 · Satılan Mamuller Maliyeti (152 → 620)',
        date: '30.09.2026',
        voucher_no: 3,
        doc_type: 'MF',
        doc_no: `URT-3-${period}`,
        lines: [
          { code: '620.01.001', account_name: 'SATILAN MAMULLER MALİYETİ', description: 'Dönem SMM kaydı', debit: smm620, credit: 0 },
          { code: '152.01.001', account_name: 'MAMULLER', description: 'Satılan mamul çıkışı', debit: 0, credit: smm620 },
        ],
      },
      {
        title: '4 · 7/A Yansıtma Kapatma Fişi',
        date: '30.09.2026',
        voucher_no: 4,
        doc_type: 'MF',
        doc_no: `URT-4-${period}`,
        lines: [
          { code: '711.01', account_name: 'DİREKT İLK MADDE YANSITMA', description: 'Kapatma', debit: d710, credit: 0 },
          { code: '721.01', account_name: 'DİREKT İŞÇİLİK YANSITMA', description: 'Kapatma', debit: d720, credit: 0 },
          { code: '731.01', account_name: 'GENEL ÜRETİM YANSITMA', description: 'Kapatma', debit: d730, credit: 0 },
          { code: '710.01.001', account_name: 'DİREKT İLK MADDE GİDERLERİ', description: 'Kapatma', debit: 0, credit: d710 },
          { code: '720.01.001', account_name: 'DİREKT İŞÇİLİK GİDERLERİ', description: 'Kapatma', debit: 0, credit: d720 },
          { code: '730.01.001', account_name: 'GENEL ÜRETİM GİDERLERİ', description: 'Kapatma', debit: 0, credit: d730 },
        ],
      },
    ];
    return { toplamUretimGideri, uretilenMamul, smm620, vouchers };
  }, [d710, d720, d730, db151, ds151, db152, ds152, period]);

  const ticariSmm = Math.max(0, tBas + tAlis - tSon);
  const ticariBrutKar = tSatis - ticariSmm;
  const ticariMarj = tSatis > 0 ? (ticariBrutKar / tSatis) * 100 : 0;

  const agacBrutMaliyet = tomrukM3 * tomrukFiyat + nakliye;
  const agacNetMaliyet = Math.max(0, agacBrutMaliyet - talasGelir);
  const agacNetM3 = tomrukM3 * (1 - firePct / 100);
  const agacBirimMaliyet = uretilenAdet > 0 ? agacNetMaliyet / uretilenAdet : 0;

  return (
    <div className="page-stack">
      <div className="card card-compact">
        <div className="toolbar-row">
          <Factory size={19} className="text-amber" />
          <div>
            <h1 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>Maliyet Hesaplama (Üretim · Ticari SMM · Ağaç İmalatı)</h1>
            <div className="helper-note">Aktif firmanın 710/720/730 ve 151/152/153 mizan bakiyeleriyle 4 ayrı dengeli üretim maliyet fişi oluşturun.</div>
          </div>
          <div className="spacer" />
          <div className="tabs-bar">
            <button className={`tab-btn ${mode === 'uretim' ? 'active' : ''}`} onClick={() => setMode('uretim')}>Üretim Maliyeti (4 Fiş)</button>
            <button className={`tab-btn ${mode === 'ticari' ? 'active' : ''}`} onClick={() => setMode('ticari')}>Ticari Mal SMM (153→621)</button>
            <button className={`tab-btn ${mode === 'agac' ? 'active' : ''}`} onClick={() => setMode('agac')}>Ağaç / Kereste İmalatı</button>
          </div>
        </div>
      </div>

      {mode === 'uretim' && (
        <>
          <div className="card card-compact">
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(155px, 1fr))', gap: 10 }}>
              {[
                ['710 İlk Madde (TL)', d710, setD710],
                ['720 Direkt İşçilik (TL)', d720, setD720],
                ['730 Genel Üretim (TL)', d730, setD730],
                ['Dönem Başı 151 (TL)', db151, setDb151],
                ['Dönem Sonu 151 (TL)', ds151, setDs151],
                ['Dönem Başı 152 (TL)', db152, setDb152],
                ['Dönem Sonu 152 (TL)', ds152, setDs152],
              ].map(([lbl, val, setter]: any) => (
                <div key={lbl}>
                  <label className="helper-note">{lbl}</label>
                  <input className="input mono" type="number" style={{ width: '100%' }} value={val} onChange={(e) => setter(Number(e.target.value))} />
                </div>
              ))}
            </div>
          </div>

          <div className="kpi-grid-4">
            <div className="kpi-card"><div className="kpi-label">Toplam Üretim Maliyeti (710+720+730)</div><div className="kpi-value mono">{fmtTL(uretimCalc.toplamUretimGideri, true)}</div></div>
            <div className="kpi-card"><div className="kpi-label">Üretilen Mamul Maliyeti (152)</div><div className="kpi-value mono text-cyan">{fmtTL(uretimCalc.uretilenMamul, true)}</div></div>
            <div className="kpi-card"><div className="kpi-label">Satılan Mamuller Maliyeti (620)</div><div className="kpi-value mono text-amber">{fmtTL(uretimCalc.smm620, true)}</div></div>
            <div className="kpi-card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <button
                className="btn btn-green"
                onClick={() => {
                  exportLucaVoucherExcel(activeFirm?.name || 'Firma', uretimCalc.vouchers, `uretim_maliyeti_4fis_${period}.xlsx`);
                  onToast('4 adet dengeli üretim maliyet fişi Luca Excel olarak indirildi.');
                }}
              >
                <FileSpreadsheet size={15} /> 4 Fişi Luca Excel İndir
              </button>
            </div>
          </div>

          <div className="card">
            <h2 style={{ margin: '0 0 10px', fontSize: 15 }}>Oluşturulan 4 Üretim Maliyet Fişi Özeti</h2>
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th>Fiş</th><th>Hesap</th><th>Açıklama</th><th className="num-col">Borç</th><th className="num-col">Alacak</th></tr></thead>
                <tbody>
                  {uretimCalc.vouchers.flatMap((v) =>
                    v.lines.map((l, idx) => (
                      <tr key={`${v.voucher_no}-${idx}`}>
                        <td style={{ fontWeight: 600 }}>{idx === 0 ? v.title : ''}</td>
                        <td className="mono">{l.code}</td>
                        <td>{l.description}</td>
                        <td className="num-col">{l.debit > 0 ? fmtTL(l.debit) : ''}</td>
                        <td className="num-col">{l.credit > 0 ? fmtTL(l.credit) : ''}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {mode === 'ticari' && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10 }}>
            <div><label className="helper-note">Dönem Başı 153 Stok</label><input className="input mono" type="number" style={{ width: '100%' }} value={tBas} onChange={(e) => setTBas(Number(e.target.value))} /></div>
            <div><label className="helper-note">Dönem İçi 153 Alışlar</label><input className="input mono" type="number" style={{ width: '100%' }} value={tAlis} onChange={(e) => setTAlis(Number(e.target.value))} /></div>
            <div><label className="helper-note">Dönem Sonu Fiili Stok</label><input className="input mono" type="number" style={{ width: '100%' }} value={tSon} onChange={(e) => setTSon(Number(e.target.value))} /></div>
            <div><label className="helper-note">Net Satışlar (600+601)</label><input className="input mono" type="number" style={{ width: '100%' }} value={tSatis} onChange={(e) => setTSatis(Number(e.target.value))} /></div>
          </div>
          <div className="kpi-grid-4">
            <div className="kpi-card"><div className="kpi-label">Hesaplanan SMM (621)</div><div className="kpi-value mono text-amber">{fmtTL(ticariSmm, true)}</div></div>
            <div className="kpi-card"><div className="kpi-label">Brüt Satış Kârı</div><div className="kpi-value mono text-green">{fmtTL(ticariBrutKar, true)}</div></div>
            <div className="kpi-card"><div className="kpi-label">Brüt Kâr Marjı</div><div className="kpi-value mono text-cyan">%{ticariMarj.toFixed(1)}</div></div>
            <div className="kpi-card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <button
                className="btn btn-green"
                onClick={() => {
                  exportLucaVoucherExcel(
                    activeFirm?.name || 'Firma',
                    [{
                      date: '30.09.2026', voucher_no: 1, doc_type: 'MF', doc_no: `SMM-${period}`,
                      lines: [
                        { code: '621.01.001', account_name: 'SATILAN TİCARİ MALLAR MALİYETİ', description: 'Ticari mal SMM', debit: ticariSmm, credit: 0 },
                        { code: '153.01.001', account_name: 'TİCARİ MALLAR', description: 'Stok çıkışı', debit: 0, credit: ticariSmm },
                      ],
                    }],
                    `ticari_smm_${period}_luca.xlsx`
                  );
                  onToast('Ticari SMM (621/153) fişi Luca Excel olarak indirildi.');
                }}
              >
                <FileSpreadsheet size={14} /> 621/153 Fiş İndir
              </button>
            </div>
          </div>
        </div>
      )}

      {mode === 'agac' && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))', gap: 10 }}>
            <div><label className="helper-note">Tomruk / Kereste (m³)</label><input className="input mono" type="number" style={{ width: '100%' }} value={tomrukM3} onChange={(e) => setTomrukM3(Number(e.target.value))} /></div>
            <div><label className="helper-note">Birim m³ Alış (TL)</label><input className="input mono" type="number" style={{ width: '100%' }} value={tomrukFiyat} onChange={(e) => setTomrukFiyat(Number(e.target.value))} /></div>
            <div><label className="helper-note">Tomruk Nakliye (TL)</label><input className="input mono" type="number" style={{ width: '100%' }} value={nakliye} onChange={(e) => setNakliye(Number(e.target.value))} /></div>
            <div><label className="helper-note">Fire Oranı (%)</label><input className="input mono" type="number" style={{ width: '100%' }} value={firePct} onChange={(e) => setFirePct(Number(e.target.value))} /></div>
            <div><label className="helper-note">Talaş / Yan Ürün Düşümü (TL)</label><input className="input mono" type="number" style={{ width: '100%' }} value={talasGelir} onChange={(e) => setTalasGelir(Number(e.target.value))} /></div>
            <div><label className="helper-note">Üretilen Palet / Ürün (Adet)</label><input className="input mono" type="number" style={{ width: '100%' }} value={uretilenAdet} onChange={(e) => setUretilenAdet(Number(e.target.value))} /></div>
          </div>
          <div className="kpi-grid-4">
            <div className="kpi-card"><div className="kpi-label">Net Hammadde + Nakliye</div><div className="kpi-value mono">{fmtTL(agacNetMaliyet, true)}</div></div>
            <div className="kpi-card"><div className="kpi-label">Fire Sonrası Net Kereste</div><div className="kpi-value mono text-cyan">{agacNetM3.toFixed(1)} m³</div></div>
            <div className="kpi-card"><div className="kpi-label">Birim m³ Net Maliyet</div><div className="kpi-value mono text-amber">{fmtTL(agacNetM3 > 0 ? agacNetMaliyet / agacNetM3 : 0, true)}</div></div>
            <div className="kpi-card"><div className="kpi-label">Adet Başı Birim Maliyet</div><div className="kpi-value mono text-green">{fmtTL(agacBirimMaliyet, true)}</div></div>
          </div>
        </div>
      )}
    </div>
  );
};
