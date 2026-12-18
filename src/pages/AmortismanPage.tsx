import React, { useMemo, useState } from 'react';
import { FileSpreadsheet, Plus, Trash2, TrendingDown } from 'lucide-react';
import { computeAssetSchedule } from '../engines/accounting';
import { exportGenericExcel, exportLucaVoucherExcel } from '../engines/files';
import { fmtTL } from '../engines/format';
import { useAppStore } from '../store/AppContext';
import type { Firm, FixedAsset, LucaVoucherLine } from '../store/types';

interface AmortismanPageProps {
  activeFirm: Firm | undefined;
  onToast: (msg: string) => void;
}

export const AmortismanPage: React.FC<AmortismanPageProps> = ({ activeFirm, onToast }) => {
  const { state, addFixedAsset, deleteFixedAsset } = useAppStore();
  const [targetYear, setTargetYear] = useState(2026);
  const [selectedAssetId, setSelectedAssetId] = useState<number | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({
    account_code: '254.01.002',
    acc_dep_code: '257.01.001',
    expense_code: '770.01.002',
    name: '',
    acquisition_date: '2026-04-10',
    cost: 850000,
    useful_life: 5,
    method: 'normal' as FixedAsset['method'],
    is_passenger_car: true,
  });

  const assets = state.fixedAssets.filter((a) => a.firm_id === activeFirm?.id);
  const selected = assets.find((a) => a.id === selectedAssetId) || assets[0];

  const yearSummary = useMemo(() => {
    return assets.map((a) => {
      const sched = computeAssetSchedule(a);
      const cur = sched.find((s) => s.year === targetYear);
      return {
        asset: a,
        schedule: sched,
        yearDep: cur?.annualDep || 0,
        accumulated: cur?.accumulated || (sched[sched.length - 1]?.accumulated ?? 0),
        netBook: cur?.netBookValue ?? 0,
      };
    });
  }, [assets, targetYear]);

  const totalYearDep = Math.round(yearSummary.reduce((s, r) => s + r.yearDep, 0) * 100) / 100;

  const handleExportLuca = () => {
    const lines: LucaVoucherLine[] = [];
    yearSummary.forEach((r) => {
      if (r.yearDep <= 0) return;
      lines.push({
        code: r.asset.expense_code,
        account_name: 'AMORTİSMAN GİDERİ',
        description: `${targetYear} Amortisman – ${r.asset.name}`,
        debit: r.yearDep,
        credit: 0,
      });
      lines.push({
        code: r.asset.acc_dep_code,
        account_name: r.asset.acc_dep_code.startsWith('268') ? 'MADDİ OLMAYAN DURAN VARLIK AMORT.' : 'BİRİKMİŞ AMORTİSMANLAR',
        description: `${targetYear} Amortisman – ${r.asset.name}`,
        debit: 0,
        credit: r.yearDep,
      });
    });
    if (!lines.length) {
      onToast(`${targetYear} yılı için amortisman tutarı bulunmuyor.`);
      return;
    }
    exportLucaVoucherExcel(
      activeFirm?.name || 'Firma',
      [{ date: `31.12.${targetYear}`, voucher_no: 1, doc_type: 'MF', doc_no: `AMR-${targetYear}`, lines }],
      `amortisman_${targetYear}_luca.xlsx`
    );
    onToast(`${targetYear} amortisman fişi (257/268) Luca Excel olarak indirildi.`);
  };

  return (
    <div className="page-stack">
      <div className="card card-compact">
        <div className="toolbar-row">
          <TrendingDown size={19} className="text-cyan" />
          <div>
            <h1 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>Amortisman (VUK 313–321)</h1>
            <div className="helper-note">Normal, Azalan Bakiyeler (çift katlı) ve Binek Oto Kıst amortisman hesabı + otomatik 257/268 Luca fişi.</div>
          </div>
          <div className="spacer" />
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5 }}>
            <span className="helper-note">Dönem Yılı:</span>
            <input className="input mono" type="number" style={{ width: 84 }} value={targetYear} onChange={(e) => setTargetYear(Number(e.target.value) || 2026)} />
          </label>
          <button className="btn btn-primary" onClick={() => setShowAdd(true)}>
            <Plus size={14} /> Sabit Kıymet Ekle
          </button>
          <button className="btn btn-green" onClick={handleExportLuca}>
            <FileSpreadsheet size={14} /> {targetYear} Luca Fişi ({fmtTL(totalYearDep, true)})
          </button>
        </div>
      </div>

      <div className="card">
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Hesap</th>
                <th>İktisadi Kıymet</th>
                <th>Alım Tarihi</th>
                <th>Yöntem / Ömür</th>
                <th className="num-col">Maliyet</th>
                <th className="num-col">{targetYear} Amortismanı</th>
                <th className="num-col">Net Defter Değeri</th>
                <th>Sil</th>
              </tr>
            </thead>
            <tbody>
              {yearSummary.map((r) => (
                <tr
                  key={r.asset.id}
                  className={selected?.id === r.asset.id ? 'row-virman' : ''}
                  style={{ cursor: 'pointer' }}
                  onClick={() => setSelectedAssetId(r.asset.id)}
                >
                  <td className="mono" style={{ fontWeight: 700 }}>{r.asset.account_code}</td>
                  <td>
                    <div style={{ fontWeight: 600 }}>{r.asset.name}</div>
                    <div className="helper-note mono">{r.asset.expense_code} → {r.asset.acc_dep_code}</div>
                  </td>
                  <td className="mono">{r.asset.acquisition_date}</td>
                  <td>
                    <span className="pill pill-slate">
                      {r.asset.method === 'azalan' ? 'Azalan' : 'Normal'} · {r.asset.useful_life} yıl {r.asset.is_passenger_car ? '· Kıst' : ''}
                    </span>
                  </td>
                  <td className="num-col">{fmtTL(r.asset.cost)}</td>
                  <td className="num-col text-amber" style={{ fontWeight: 700 }}>{fmtTL(r.yearDep)}</td>
                  <td className="num-col text-green">{fmtTL(r.netBook)}</td>
                  <td>
                    <button
                      className="btn btn-sm btn-danger"
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteFixedAsset(r.asset.id);
                        onToast('Sabit kıymet kaydı silindi.');
                      }}
                    >
                      <Trash2 size={12} />
                    </button>
                  </td>
                </tr>
              ))}
              {yearSummary.length === 0 && (
                <tr><td colSpan={8} className="center-col helper-note" style={{ padding: 24 }}>Bu firma için kayıtlı sabit kıymet yok. &ldquo;Sabit Kıymet Ekle&rdquo; butonunu kullanın.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {selected && (
        <div className="card">
          <div className="toolbar-row" style={{ marginBottom: 10 }}>
            <div style={{ fontWeight: 700 }}>Yıllık Amortisman Tablosu — {selected.name}</div>
            <div className="spacer" />
            <button
              className="btn btn-sm"
              onClick={() => {
                const sched = computeAssetSchedule(selected);
                exportGenericExcel(
                  [{ name: 'Amortisman Tablosu', rows: [['Yıl', 'Oran (%)', 'Yıllık Amortisman', 'Birikmiş Amortisman', 'Net Defter Değeri', 'Not'], ...sched.map((s) => [s.year, s.ratePct, s.annualDep, s.accumulated, s.netBookValue, s.note])] }],
                  `amortisman_tablosu_${selected.id}.xlsx`
                );
              }}
            >
              <FileSpreadsheet size={13} /> Tabloyu Excel İndir
            </button>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr><th>Yıl</th><th className="num-col">Oran</th><th className="num-col">Yıllık Amortisman</th><th className="num-col">Birikmiş Amortisman</th><th className="num-col">Net Defter Değeri</th><th>Açıklama</th></tr>
              </thead>
              <tbody>
                {computeAssetSchedule(selected).map((row) => (
                  <tr key={row.year} className={row.year === targetYear ? 'row-good' : ''}>
                    <td className="mono" style={{ fontWeight: 700 }}>{row.year}</td>
                    <td className="num-col">%{row.ratePct}</td>
                    <td className="num-col" style={{ fontWeight: 700 }}>{fmtTL(row.annualDep)}</td>
                    <td className="num-col">{fmtTL(row.accumulated)}</td>
                    <td className="num-col text-cyan">{fmtTL(row.netBookValue)}</td>
                    <td className="helper-note">{row.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {showAdd && (
        <div className="modal-backdrop" onClick={() => setShowAdd(false)}>
          <form
            className="modal-card"
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              if (!activeFirm || !form.name.trim()) return;
              addFixedAsset({ ...form, firm_id: activeFirm.id });
              setShowAdd(false);
              setForm({ ...form, name: '' });
              onToast('Yeni sabit kıymet amortisman listesine eklendi.');
            }}
          >
            <h2 style={{ margin: '0 0 12px', fontSize: 16 }}>Sabit Kıymet Ekle (VUK 313–321)</h2>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div style={{ gridColumn: 'span 2' }}>
                <label className="helper-note">İktisadi Kıymet Adı *</label>
                <input className="input" style={{ width: '100%' }} required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Örn: Renault Megane Binek Oto" />
              </div>
              <div><label className="helper-note">Varlık Hesabı (253/254/255/260)</label><input className="input mono" style={{ width: '100%' }} value={form.account_code} onChange={(e) => setForm({ ...form, account_code: e.target.value, acc_dep_code: e.target.value.startsWith('26') ? '268.01.001' : '257.01.001' })} /></div>
              <div><label className="helper-note">Gider Hesabı (730/760/770)</label><input className="input mono" style={{ width: '100%' }} value={form.expense_code} onChange={(e) => setForm({ ...form, expense_code: e.target.value })} /></div>
              <div><label className="helper-note">Alım Tarihi</label><input className="input mono" type="date" style={{ width: '100%' }} value={form.acquisition_date} onChange={(e) => setForm({ ...form, acquisition_date: e.target.value })} /></div>
              <div><label className="helper-note">Maliyet Bedeli (TL)</label><input className="input mono" type="number" style={{ width: '100%' }} value={form.cost} onChange={(e) => setForm({ ...form, cost: Number(e.target.value) })} /></div>
              <div><label className="helper-note">Faydalı Ömür (Yıl)</label><input className="input mono" type="number" min={1} max={50} style={{ width: '100%' }} value={form.useful_life} onChange={(e) => setForm({ ...form, useful_life: Number(e.target.value) })} /></div>
              <div>
                <label className="helper-note">Amortisman Yöntemi</label>
                <select className="select" style={{ width: '100%' }} value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value as 'normal' | 'azalan' })}>
                  <option value="normal">Normal Amortisman</option>
                  <option value="azalan">Azalan Bakiyeler (2×)</option>
                </select>
              </div>
              <label className="checkbox-label" style={{ gridColumn: 'span 2' }}>
                <input type="checkbox" checked={form.is_passenger_car} onChange={(e) => setForm({ ...form, is_passenger_car: e.target.checked })} />
                Binek otomobil (İlk yıl kıst amortisman uygula)
              </label>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
              <button type="button" className="btn" onClick={() => setShowAdd(false)}>İptal</button>
              <button type="submit" className="btn btn-primary">Kaydet</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
