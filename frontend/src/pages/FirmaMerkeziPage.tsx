import React, { useEffect, useRef, useState } from 'react';
import { Building2, Plus, Search, Upload, CheckCircle2, FileSpreadsheet } from 'lucide-react';
import { apiJson, fmtTL, type AccountRow, type Firm } from '../api/client';

interface FirmaMerkeziPageProps {
  activeFirm: Firm | undefined;
  firms: Firm[];
  period: string;
  onRefreshBootstrap: () => Promise<void>;
  onSelectFirm: (id: number) => void;
  onToast: (msg: string) => void;
}

export const FirmaMerkeziPage: React.FC<FirmaMerkeziPageProps> = ({
  activeFirm,
  firms,
  period,
  onRefreshBootstrap,
  onSelectFirm,
  onToast,
}) => {
  const [accounts, setAccounts] = useState<AccountRow[]>([]);
  const [totals, setTotals] = useState({ debit: 0, credit: 0, debit_balance: 0, credit_balance: 0 });
  const [search, setSearch] = useState('');
  const [showNewFirm, setShowNewFirm] = useState(false);
  const [showNewAcc, setShowNewAcc] = useState(false);
  const [newFirm, setNewFirm] = useState({
    name: '',
    vkn: '',
    tax_office: '',
    firm_type: 'LTD',
    sector: '',
    phone: '',
    email: '',
    monthly_fee: 4500,
  });
  const [newAcc, setNewAcc] = useState({ code: '', name: '', debit: 0, credit: 0 });
  const fileRef = useRef<HTMLInputElement>(null);

  const loadAccounts = async () => {
    if (!activeFirm) return;
    try {
      const data = await apiJson<any>(`/api/firms/${activeFirm.id}/accounts?period=${period}`);
      setAccounts(data.accounts);
      setTotals(data.totals);
    } catch (e: any) {
      onToast(e.message);
    }
  };

  useEffect(() => {
    loadAccounts();
  }, [activeFirm?.id, period]);

  const handleMizanUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeFirm) return;
    const fd = new FormData();
    fd.append('file', file);
    fd.append('period', period);
    try {
      const res = await apiJson<any>(`/api/firms/${activeFirm.id}/mizan/upload`, {
        method: 'POST',
        body: fd,
      });
      onToast(`${res.imported} Tek Düzen hesabı başarıyla yüklendi (${res.filename}).`);
      await loadAccounts();
      await onRefreshBootstrap();
    } catch (err: any) {
      onToast(err.message);
    } finally {
      e.target.value = '';
    }
  };

  const handleCreateFirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFirm.name.trim()) return;
    try {
      const res = await apiJson<{ id: number }>('/api/firms', {
        method: 'POST',
        body: JSON.stringify({
          ...newFirm,
          responsibilities: ['KDV 1', 'MuhSGK', 'Geçici Vergi'],
        }),
      });
      setShowNewFirm(false);
      setNewFirm({ name: '', vkn: '', tax_office: '', firm_type: 'LTD', sector: '', phone: '', email: '', monthly_fee: 4500 });
      await onRefreshBootstrap();
      onSelectFirm(res.id);
      onToast('Yeni mükellef firması eklendi.');
    } catch (err: any) {
      onToast(err.message);
    }
  };

  const handleUpsertAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFirm || !newAcc.code.trim()) return;
    try {
      await apiJson(`/api/firms/${activeFirm.id}/accounts`, {
        method: 'POST',
        body: JSON.stringify({ ...newAcc, period }),
      });
      setShowNewAcc(false);
      setNewAcc({ code: '', name: '', debit: 0, credit: 0 });
      await loadAccounts();
      await onRefreshBootstrap();
      onToast('Hesap bakiyesi kaydedildi.');
    } catch (err: any) {
      onToast(err.message);
    }
  };

  const filtered = accounts.filter(
    (a) =>
      a.code.toLowerCase().includes(search.toLowerCase()) ||
      a.name.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="page-stack">
      <div className="card">
        <div className="toolbar-row">
          <Building2 size={20} className="text-purple" />
          <div>
            <h1 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>Firma Merkezi &amp; Tek Düzen Mizan</h1>
            <div className="helper-note">
              Excel (.xlsx), CSV veya PDF mizanınızı bir kez yükleyin; Kronos, Dönem Sonu Sihirbazı ve Kredi Karnesi anında güncellenir.
            </div>
          </div>
          <div className="spacer" />
          <input
            ref={fileRef}
            type="file"
            accept=".xlsx,.xlsm,.csv,.pdf"
            style={{ display: 'none' }}
            onChange={handleMizanUpload}
          />
          <button className="btn btn-primary" onClick={() => fileRef.current?.click()}>
            <Upload size={14} /> Mizan Yükle (Excel / CSV / PDF)
          </button>
          <button className="btn btn-green" onClick={() => setShowNewAcc(true)}>
            <Plus size={14} /> Hesap Ekle / Güncelle
          </button>
          <button className="btn" onClick={() => setShowNewFirm(true)}>
            <Plus size={14} /> Yeni Firma
          </button>
        </div>
      </div>

      {/* Firm selector strip */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 10 }}>
        {firms.map((f) => {
          const isAct = f.id === activeFirm?.id;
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
              <div className="mono helper-note" style={{ marginTop: 2 }}>
                VKN: {f.vkn || '—'} · {f.account_count ?? 0} hesap
              </div>
            </div>
          );
        })}
      </div>

      {/* Accounts / Mizan Table */}
      <div className="card">
        <div className="toolbar-row" style={{ marginBottom: 12 }}>
          <FileSpreadsheet size={17} className="text-cyan" />
          <div style={{ fontWeight: 700 }}>
            {activeFirm?.name} — Hesap Planı &amp; Mizan ({accounts.length} hesap)
          </div>
          <div className="spacer" />
          <div style={{ position: 'relative' }}>
            <Search size={14} className="vkn-search-icon" />
            <input
              className="input"
              style={{ paddingLeft: 30, width: 240 }}
              placeholder="Hesap kodu veya adı ara..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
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
                  <td className="num-col" style={{ padding: '10px 12px' }}>{fmtTL(totals.debit_balance)}</td>
                  <td className="num-col" style={{ padding: '10px 12px' }}>{fmtTL(totals.credit_balance)}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* New Firm Modal */}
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
                <input className="input mono" style={{ width: '100%' }} value={newFirm.vkn} onChange={(e) => setNewFirm({ ...newFirm, vkn: e.target.value })} placeholder="10 veya 11 hane" />
              </div>
              <div>
                <label className="helper-note">Vergi Dairesi</label>
                <input className="input" style={{ width: '100%' }} value={newFirm.tax_office} onChange={(e) => setNewFirm({ ...newFirm, tax_office: e.target.value })} />
              </div>
              <div>
                <label className="helper-note">Tür</label>
                <select className="select" style={{ width: '100%' }} value={newFirm.firm_type} onChange={(e) => setNewFirm({ ...newFirm, firm_type: e.target.value })}>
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
              <div>
                <label className="helper-note">Telefon (WhatsApp)</label>
                <input className="input" style={{ width: '100%' }} value={newFirm.phone} onChange={(e) => setNewFirm({ ...newFirm, phone: e.target.value })} placeholder="90532..." />
              </div>
              <div>
                <label className="helper-note">Sektör</label>
                <input className="input" style={{ width: '100%' }} value={newFirm.sector} onChange={(e) => setNewFirm({ ...newFirm, sector: e.target.value })} />
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
              <button type="button" className="btn" onClick={() => setShowNewFirm(false)}>İptal</button>
              <button type="submit" className="btn btn-primary">Kaydet</button>
            </div>
          </form>
        </div>
      )}

      {/* New / Edit Account Modal */}
      {showNewAcc && (
        <div className="modal-backdrop" onClick={() => setShowNewAcc(false)}>
          <form className="modal-card" onClick={(e) => e.stopPropagation()} onSubmit={handleUpsertAccount}>
            <h2 style={{ margin: '0 0 12px', fontSize: 16 }}>Tek Düzen Hesap Ekle / Bakiye Güncelle</h2>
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
