import React, { useMemo, useState } from 'react';
import { CheckCircle2, FileSpreadsheet, Link2 } from 'lucide-react';
import { scanCariVirman } from '../engines/accounting';
import { exportLucaVoucherExcel } from '../engines/files';
import { fmtTL } from '../engines/format';
import { useAppStore } from '../store/AppContext';
import type { Firm, LucaVoucher } from '../store/types';

interface CariVirmanPageProps {
  activeFirm: Firm | undefined;
  period: string;
  onToast: (msg: string) => void;
}

export const CariVirmanPage: React.FC<CariVirmanPageProps> = ({ activeFirm, period, onToast }) => {
  const { getFirmAccounts } = useAppStore();
  const [date, setDate] = useState('30.09.2026');
  const [manualDebit, setManualDebit] = useState('320.01.014');
  const [manualCredit, setManualCredit] = useState('120.01.014');
  const [manualAmt, setManualAmt] = useState(42000);

  const accounts = activeFirm ? getFirmAccounts(activeFirm.id, period) : [];
  const scan = useMemo(() => scanCariVirman(accounts), [accounts]);

  const exportAutoVirmans = () => {
    const vouchers: LucaVoucher[] = [];
    let no = 1;
    scan.sameCounterparty.forEach((s) => {
      vouchers.push({
        date,
        voucher_no: no++,
        doc_type: 'MF',
        doc_no: `CVR-${no}`,
        lines: [
          { code: s.code320, account_name: s.name, description: `120↔320 Aynı cari virman mahsubu – ${s.name}`, debit: s.offsetAmount, credit: 0 },
          { code: s.code120, account_name: s.name, description: `120↔320 Aynı cari virman mahsubu – ${s.name}`, debit: 0, credit: s.offsetAmount },
        ],
      });
    });
    scan.reverseBalances.forEach((r) => {
      const is120 = r.sourceCode.startsWith('120');
      vouchers.push({
        date,
        voucher_no: no++,
        doc_type: 'MF',
        doc_no: `AVN-${no}`,
        lines: is120
          ? [
              { code: r.sourceCode, account_name: r.sourceName, description: r.kind, debit: r.amount, credit: 0 },
              { code: r.targetCode, account_name: r.targetName, description: r.kind, debit: 0, credit: r.amount },
            ]
          : [
              { code: r.targetCode, account_name: r.targetName, description: r.kind, debit: r.amount, credit: 0 },
              { code: r.sourceCode, account_name: r.sourceName, description: r.kind, debit: 0, credit: r.amount },
            ],
      });
    });
    if (!vouchers.length) {
      onToast('Otomatik virman gerektiren kayıt bulunmuyor.');
      return;
    }
    exportLucaVoucherExcel(activeFirm?.name || 'Firma', vouchers, `cari_virman_${period}_luca.xlsx`);
    onToast(`${vouchers.length} adet cari virman fişi Luca Excel olarak indirildi.`);
  };

  return (
    <div className="page-stack">
      <div className="card card-compact">
        <div className="toolbar-row">
          <Link2 size={19} className="text-blue" />
          <div>
            <h1 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>Cari Virman (Aynı Cariler &amp; Ters Bakiye Düzeltme)</h1>
            <div className="helper-note">Aktif firmanın mizanını tarayarak hem 120 hem 320&apos;de açık bakiyesi bulunan aynı carileri ve ters bakiyeli hesapları otomatik tespit eder.</div>
          </div>
          <div className="spacer" />
          <input className="input mono" style={{ width: 112 }} value={date} onChange={(e) => setDate(e.target.value)} />
          <button className="btn btn-green" onClick={exportAutoVirmans}>
            <FileSpreadsheet size={14} /> Tüm Virmanları Luca Excel İndir
          </button>
        </div>
      </div>

      {/* Same counterparty matches */}
      <div className="card">
        <div className="toolbar-row" style={{ marginBottom: 10 }}>
          <h2 style={{ margin: 0, fontSize: 15 }}>1 · Hem 120 Hem 320&apos;de Bulunan Aynı Cariler ({scan.sameCounterparty.length})</h2>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr><th>Cari Ünvan</th><th>120 Hesap</th><th className="num-col">120 Borç Bakiyesi</th><th>320 Hesap</th><th className="num-col">320 Alacak Bakiyesi</th><th className="num-col">Mahsup Tutarı</th></tr>
            </thead>
            <tbody>
              {scan.sameCounterparty.map((s, idx) => (
                <tr key={idx} className="row-virman">
                  <td style={{ fontWeight: 700 }}>{s.name}</td>
                  <td className="mono">{s.code120}</td>
                  <td className="num-col">{fmtTL(s.bal120)}</td>
                  <td className="mono">{s.code320}</td>
                  <td className="num-col">{fmtTL(s.bal320)}</td>
                  <td className="num-col text-green" style={{ fontWeight: 800 }}>{fmtTL(s.offsetAmount, true)}</td>
                </tr>
              ))}
              {scan.sameCounterparty.length === 0 && (
                <tr><td colSpan={6} className="center-col helper-note" style={{ padding: 20 }}><CheckCircle2 size={15} className="text-green" style={{ verticalAlign: '-3px', marginRight: 6 }} />Aynı caride karşılıklı açık bakiye tespit edilmedi.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Reverse balance matches */}
      <div className="card">
        <h2 style={{ margin: '0 0 10px', fontSize: 15 }}>2 · Ters Bakiye Veren Cari Hesaplar (120→340 / 320→159) ({scan.reverseBalances.length})</h2>
        {scan.reverseBalances.length === 0 ? (
          <div className="alert-banner alert-green"><CheckCircle2 size={16} /> Mizanda ters bakiye veren 120 veya 320 hesabı bulunmuyor.</div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Kaynak Hesap</th><th>Ünvan</th><th>Hedef Avans Hesabı</th><th>İşlem</th><th className="num-col">Tutar</th></tr></thead>
              <tbody>
                {scan.reverseBalances.map((r, i) => (
                  <tr key={i} className="row-urgent">
                    <td className="mono" style={{ fontWeight: 700 }}>{r.sourceCode}</td>
                    <td>{r.sourceName}</td>
                    <td className="mono text-purple">{r.targetCode} · {r.targetName}</td>
                    <td><span className="pill pill-amber">{r.kind}</span></td>
                    <td className="num-col" style={{ fontWeight: 700 }}>{fmtTL(r.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Manual Virman Generator */}
      <div className="card card-compact">
        <h2 style={{ margin: '0 0 10px', fontSize: 15 }}>3 · Manuel Cari Virman Fişi</h2>
        <div className="toolbar-row">
          <div><label className="helper-note">Borçlu Hesap (Örn: 320)</label><input className="input mono" value={manualDebit} onChange={(e) => setManualDebit(e.target.value)} /></div>
          <div><label className="helper-note">Alacaklı Hesap (Örn: 120)</label><input className="input mono" value={manualCredit} onChange={(e) => setManualCredit(e.target.value)} /></div>
          <div><label className="helper-note">Tutar (TL)</label><input className="input mono" type="number" value={manualAmt} onChange={(e) => setManualAmt(Number(e.target.value))} /></div>
          <button
            className="btn btn-primary"
            style={{ marginTop: 18 }}
            onClick={() => {
              exportLucaVoucherExcel(
                activeFirm?.name || 'Firma',
                [{
                  date, voucher_no: 1, doc_type: 'MF', doc_no: `MAN-VRM`,
                  lines: [
                    { code: manualDebit, account_name: 'BORÇLU CARİ', description: 'Manuel cari virman', debit: manualAmt, credit: 0 },
                    { code: manualCredit, account_name: 'ALACAKLI CARİ', description: 'Manuel cari virman', debit: 0, credit: manualAmt },
                  ],
                }],
                `manuel_virman_${period}_luca.xlsx`
              );
              onToast('Manuel cari virman fişi Luca Excel olarak indirildi.');
            }}
          >
            <FileSpreadsheet size={14} /> Virman Fişi İndir
          </button>
        </div>
      </div>
    </div>
  );
};
