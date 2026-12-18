import React, { useRef, useState } from 'react';
import { Building2, CheckCircle2, FileSpreadsheet, Plus, Search, Upload } from 'lucide-react';
import { exportGenericExcel, parseMizanFile } from '../engines/files';
import { fmtTL } from '../engines/format';
import { useAppStore } from '../store/AppContext';
import type { Firm } from '../store/types';

interface FirmaMerkeziPageProps {
  activeFirm: Firm | undefined;
  period: string;
  onSelectFirm: (id: number) => void;
  onToast: (msg: string) => void;
}

export const FirmaMerkeziPage: React.FC<FirmaMerkeziPageProps> = ({
  activeFirm,
  period,
  onSelectFirm,
  onToast,
}) => {
  const { state, getFirmAccounts, addFirm, replaceMizan, upsertAccount } = useAppStore();
  const [search, setSearch] = useState('');
  const [showNewFirm, setShowNewFirm] = useState(false);
  const [showNewAcc, setShowNewAcc] = useState(false);
  const [newFirm, setNewFirm] = useState({
    name: '',
    vkn: '',
    tax_office: '',
    firm_type: 'LTD' as Firm['firm_type'],
    sector: '',
    phone: '',
    email: '',
    address: '',
    monthly_fee: 4500,
  });
  const [newAcc, setNewAcc] = useState({ code: '', name: '', debit: 0, credit: 0 });
  const fileRef = useRef<HTMLInputElement>(null);

  const accounts = activeFirm ? getFirmAccounts(activeFirm.id, period) : [];
  const filtered = accounts.filter(
    (a) => a.code.toLowerCase().includes(search.toLowerCase()) || a.name.toLowerCase().includes(search.toLowerCase())
  );

  const totals = accounts.reduce(
    (acc, a) => ({
      debit: acc.debit + a.debit,
      credit: acc.credit + a.credit,
      dbal: acc.dbal + a.debit_balance,
      cbal: acc.cbal + a.credit_balance,
    }),
    { debit: 0, credit: 0, dbal: 0, cbal: 0 }
  );

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeFirm) return;
    try {
      const rows = await parseMizanFile(file, activeFirm.id, period);
      if (!rows.length) {
        onToast('Hata: Dosyada geçerli Tek Düzen hesap satırı bulunamadı.');
        return;
      }
      replaceMizan(activeFirm.id, period, rows);
      onToast(`${rows.length} Tek Düzen hesabı başarıyla yüklendi (${file.name}).`);
    } catch (err: any) {
      onToast(`Hata: ${err.message}`);
    } finally {
      e.target.value = '';
    }
  };

  const handleCreateFirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFirm.name.trim()) return;
    const id = addFirm({
      ...newFirm,
      short_name: newFirm.name.slice(0, 32),
      responsibilities: ['KDV 1', 'MuhSGK', 'Geçici Vergi'],
    });
    setShowNewFirm(false);
    setNewFirm({ name: '', vkn: '', tax_office: '', firm_type: 'LTD', sector: '', phone: '', email: '', address: '', monthly_fee: 4500 });
    onSelectFirm(id);
    onToast('Yeni mükellef firması eklendi.');
  };

  const handleSaveAcc = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFirm || !newAcc.code.trim()) return;
    upsertAccount(activeFirm.id, period, newAcc.code, newAcc.name, newAcc.debit, newAcc.credit);
    setShowNewAcc(false);
    setNewAcc({ code: '', name: '', debit: 0, credit: 0 });
    onToast('Hesap bakiyesi kaydedildi.');
  };

  const handleExportMizanExcel = () => {
    if (!activeFirm) return;
    exportGenericExcel(
      [
        {
          name: 'Mizan',
          rows: [
            ['Hesap Kodu', 'Hesap Adı', 'Borç Toplamı', 'Alacak Toplamı', 'Borç Bakiyesi', 'Alacak Bakiyesi'],
            ...accounts.map((a) => [a.code, a.name, a.debit, a.credit, a.debit_balance, a.credit_balance]),
          ],
        },
      ],
      `mizan_${activeFirm.short_name.replace(/\s+/g, '_')}_${period}.xlsx`
    );
  };

  return (
    <div className="page-stack">
      <div className="card">
        <div className="toolbar-row">
          <Building2 size={20} className="text-purple" />
          <div>
            <h1 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>Firma Merkezi &amp; Tek Düzen Mizan</h1>
            <div className="helper-note">
              Excel (.xlsx / .xls) veya CSV mizanınızı yükleyin; Kronos, Dönem Sonu, Kredi Karnesi, E-Müfettiş ve Cari Virman anında güncellenir.
            </div>
          </div>
          <div className="spacer" />
          <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" style={{ display: 'none' }} onChange={handleUpload} />
          <button className="btn btn-primary" onClick={() => fileRef.current?.click()}>
            <Upload size={14} /> Mizan Yükle (Excel / CSV)
          </button>
          <button className="btn" onClick={handleExportMizanExcel} disabled={!accounts.length}>
            <FileSpreadsheet size={14} /> Mizanı İndir
          </button>
          <button className="btn btn-green" onClick={() => setShowNewAcc(true)}>
            <Plus size={14} /> Hesap Ekle
          </button>
          <button className="btn" onClick={() => setShowNewFirm(true)}>
            <Plus size={14} /> Yeni Firma
          </button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 10 }}>
        {state.firms.map((f) => {
          const isAct = f.id === activeFirm?.id;
          const cnt = state.accounts.filter((a) => a.firm_id === f.id).length;
          return (
            <div
              key={f.id}
              className="card card-compact"
              onClick={() => onSelectFirm(f.id)}
              style={{
                cursor: 'pointer',
                borderColor: isAct ? 'var(--accent)' : undefined,
                background: isAct ? 'var(--accent-soft)' : undefined,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                <span className="pill pill-slate">{f.firm_type}</span>
                {isAct && <CheckCircle2 size={15} className="text-green" />}
              </div>
              <div style={{ fontWeight: 700, fontSize: 13 }}>{f.short_name}</div>
              <div className="mono helper-note" style={{ marginTop: 2 }}>VKN: {f.vkn || '—'} · {cnt} hesap</div>
            </div>
          );
        })}
      </div>

      <div className="card">
        <div className="toolbar-row" style={{ marginBottom: 12 }}>
          <FileSpreadsheet size={17} className="text-cyan" />
          <div style={{ fontWeight: 700 }}>{activeFirm?.name} — Hesap Planı &amp; Mizan ({accounts.length} hesap)</div>
          <div className="spacer" />
          <div style={{ position: 'relative' }}>
            <Search size={14} className="vkn-search-icon" />
            <input className="input" style={{ paddingLeft: 30, width: 240 }} placeholder="Hesap kodu veya adı ara..." value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
        </div>

        <div className="table-wrap" style={{ maxHeight: 460, overflowY: 'auto' }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Hesap Kodu</th>
                <th>Hesap Adı</th>
                <th className="num-col">Borç Toplamı</th>
                <th className="num-col">Alacak Toplamı</th>
                <th className="num-col">Borç Bakiyesi</th>
                <th className="num-col">Alacak Bakiyesi</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((a) => (
                <tr key={a.code}>
                  <td className="mono" style={{ fontWeight: 600 }}>{a.code}</td>
                  <td>{a.name}</td>
                  <td className="num-col">{fmtTL(a.debit)}</td>
                  <td className="num-col">{fmtTL(a.credit)}</td>
                  <td className="num-col text-cyan">{a.debit_balance > 0 ? fmtTL(a.debit_balance) : '—'}</td>
                  <td className="num-col text-purple">{a.credit_balance > 0 ? fmtTL(a.credit_balance) : '—'}</td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="center-col helper-note" style={{ padding: 24 }}>
                    Bu firma için hesap kaydı yok. Yukarıdan Mizan Yükle veya Hesap Ekle butonunu kullanın.
                  </td>
                </tr>
              )}
            </tbody>
            {filtered.length > 0 && (
              <tfoot>
                <tr style={{ background: 'var(--bg-table-head)', fontWeight: 700 }}>
                  <td colSpan={2} style={{ padding: '10px 12px' }}>MİZAN TOPLAMI ({filtered.length} hesap)</td>
                  <td className="num-col" style={{ padding: '10px 12px' }}>{fmtTL(totals.debit)}</td>
                  <td className="num-col" style={{ padding: '10px 12px' }}>{fmtTL(totals.credit)}</td>
                  <td className="num-col" style={{ padding: '10px 12px' }}>{fmtTL(totals.dbal)}</td>
                  <td className="num-col" style={{ padding: '10px 12px' }}>{fmtTL(totals.cbal)}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {showNewFirm && (
        <div className="modal-backdrop" onClick={() => setShowNewFirm(false)}>
          <form className="modal-card" onClick={(e) => e.stopPropagation()} onSubmit={handleCreateFirm}>
            <h2 style={{ margin: '0 0 12px', fontSize: 16 }}>Yeni Mükellef Firması Ekle</h2>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div style={{ gridColumn: 'span 2' }}>
                <label className="helper-note">Firma Ünvanı *</label>
                <input className="input" style={{ width: '100%' }} required value={newFirm.name} onChange={(e) => setNewFirm({ ...newFirm, name: e.target.value })} placeholder="Örn: YILDIZ TEKSTİL LTD. ŞTİ." />
              </div>
              <div>
                <label className="helper-note">VKN / TCKN</label>
                <input className="input mono" style={{ width: '100%' }} value={newFirm.vkn} onChange={(e) => setNewFirm({ ...newFirm, vkn: e.target.value })} />
              </div>
              <div>
                <label className="helper-note">Vergi Dairesi</label>
                <input className="input" style={{ width: '100%' }} value={newFirm.tax_office} onChange={(e) => setNewFirm({ ...newFirm, tax_office: e.target.value })} />
              </div>
              <div>
                <label className="helper-note">Tür</label>
                <select className="select" style={{ width: '100%' }} value={newFirm.firm_type} onChange={(e) => setNewFirm({ ...newFirm, firm_type: e.target.value as Firm['firm_type'] })}>
                  <option value="LTD">LTD. ŞTİ.</option>
                  <option value="AS">A.Ş.</option>
                  <option value="SAHIS">Şahıs İşletmesi</option>
                  <option value="BASIT_USUL">Basit Usul</option>
                </select>
              </div>
              <div>
                <label className="helper-note">Aylık Müşavirlik Ücreti (TL)</label>
                <input className="input mono" type="number" style={{ width: '100%' }} value={newFirm.monthly_fee} onChange={(e) => setNewFirm({ ...newFirm, monthly_fee: Number(e.target.value) })} />
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
              <button type="button" className="btn" onClick={() => setShowNewFirm(false)}>İptal</button>
              <button type="submit" className="btn btn-primary">Kaydet</button>
            </div>
          </form>
        </div>
      )}

      {showNewAcc && (
        <div className="modal-backdrop" onClick={() => setShowNewAcc(false)}>
          <form className="modal-card" onClick={(e) => e.stopPropagation()} onSubmit={handleSaveAcc}>
            <h2 style={{ margin: '0 0 12px', fontSize: 16 }}>Tek Düzen Hesap Ekle / Güncelle</h2>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 10 }}>
              <div>
                <label className="helper-note">Hesap Kodu *</label>
                <input className="input mono" style={{ width: '100%' }} required value={newAcc.code} onChange={(e) => setNewAcc({ ...newAcc, code: e.target.value })} placeholder="391.01.001" />
              </div>
              <div>
                <label className="helper-note">Hesap Adı *</label>
                <input className="input" style={{ width: '100%' }} required value={newAcc.name} onChange={(e) => setNewAcc({ ...newAcc, name: e.target.value })} placeholder="HESAPLANAN KDV %20" />
              </div>
              <div>
                <label className="helper-note">Borç Toplamı (TL)</label>
                <input className="input mono" type="number" step="0.01" style={{ width: '100%' }} value={newAcc.debit} onChange={(e) => setNewAcc({ ...newAcc, debit: Number(e.target.value) })} />
              </div>
              <div>
                <label className="helper-note">Alacak Toplamı (TL)</label>
                <input className="input mono" type="number" step="0.01" style={{ width: '100%' }} value={newAcc.credit} onChange={(e) => setNewAcc({ ...newAcc, credit: Number(e.target.value) })} />
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
              <button type="button" className="btn" onClick={() => setShowNewAcc(false)}>İptal</button>
              <button type="submit" className="btn btn-green">Hesabı Kaydet</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
