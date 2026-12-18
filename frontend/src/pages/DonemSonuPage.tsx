import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Calendar,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  Info,
  Upload,
} from 'lucide-react';
import { apiJson, downloadFile, fmtTL, type Firm } from '../api/client';

interface DonemSonuPageProps {
  activeFirm: Firm | undefined;
  period: string;
  onRefreshBootstrap: () => Promise<void>;
  onToast: (msg: string) => void;
}

export const DonemSonuPage: React.FC<DonemSonuPageProps> = ({
  activeFirm,
  period,
  onRefreshBootstrap,
  onToast,
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [voucherDate, setVoucherDate] = useState('30.09.2026');
  const [firstVoucherNo, setFirstVoucherNo] = useState(1);
  const [docType, setDocType] = useState('MF');
  const [includeKdv, setIncludeKdv] = useState(true);
  const [includeReflection, setIncludeReflection] = useState(true);
  const [target360, setTarget360] = useState('360.01');
  const [target190, setTarget190] = useState('190.01');
  const [excludedCodes, setExcludedCodes] = useState<string[]>([]);
  const [data, setData] = useState<any>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const buildPayload = () => ({
    period,
    voucher_date: voucherDate,
    first_voucher_no: firstVoucherNo,
    doc_type: docType,
    target_360: target360,
    target_190: target190,
    excluded_codes: excludedCodes,
    include_kdv: includeKdv,
    include_reflection: includeReflection,
  });

  const compute = async () => {
    if (!activeFirm) return;
    try {
      const res = await apiJson<any>(`/api/donem-sonu/${activeFirm.id}/compute`, {
        method: 'POST',
        body: JSON.stringify(buildPayload()),
      });
      setData(res);
    } catch (e: any) {
      onToast(e.message);
    }
  };

  useEffect(() => {
    compute();
  }, [
    activeFirm?.id,
    period,
    voucherDate,
    firstVoucherNo,
    docType,
    target360,
    target190,
    excludedCodes,
    includeKdv,
    includeReflection,
  ]);

  const toggleExclude = (code: string, canExclude: boolean) => {
    if (!canExclude) return;
    setExcludedCodes((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const handleUploadMizan = async (e: React.ChangeEvent<HTMLInputElement>) => {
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
      onToast(`${res.imported} hesaplı yeni mizan yüklendi, dönem sonu güncellendi.`);
      await onRefreshBootstrap();
      await compute();
    } catch (err: any) {
      onToast(err.message);
    } finally {
      e.target.value = '';
    }
  };

  const kdv = data?.kdv;

  return (
    <div className="page-stack">
      {/* Top Toolbar (exact match to donem-koyu.webp) */}
      <div className="card card-compact">
        <div className="toolbar-row">
          <input ref={fileRef} type="file" accept=".xlsx,.csv,.pdf" style={{ display: 'none' }} onChange={handleUploadMizan} />
          <button className="btn btn-primary" onClick={() => fileRef.current?.click()}>
            <Upload size={14} /> Mizan Yükle
          </button>
          <span className="helper-note" style={{ fontSize: 12.5 }}>
            <strong>{activeFirm?.name}</strong> · {data?.account_count ?? 0} hesap · firma kaydından açıldı (başka mizan için yükleyin)
          </span>
          <div className="spacer" />
          <button
            className="btn btn-primary"
            onClick={() =>
              activeFirm &&
              downloadFile(
                `/api/donem-sonu/${activeFirm.id}/export-pdf`,
                `mukellef_raporu_${period}.pdf`,
                { method: 'POST', body: JSON.stringify(buildPayload()) }
              )
            }
          >
            <FileText size={14} /> Mükellef raporu (PDF)
          </button>
          <button
            className="btn btn-green"
            onClick={() =>
              activeFirm &&
              downloadFile(
                `/api/donem-sonu/${activeFirm.id}/export-luca`,
                `donem_sonu_${period}_luca.xlsx`,
                { method: 'POST', body: JSON.stringify(buildPayload()) }
              )
            }
          >
            <FileSpreadsheet size={14} /> Luca fiş Excel&apos;i oluştur
          </button>
        </div>
      </div>

      {/* Voucher Parameters Bar */}
      <div className="card card-compact">
        <div className="toolbar-row">
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5 }}>
            <span className="helper-note">Fiş tarihi</span>
            <input
              className="input mono"
              style={{ width: 112 }}
              value={voucherDate}
              onChange={(e) => setVoucherDate(e.target.value)}
            />
            <Calendar size={14} className="text-purple" />
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5 }}>
            <span className="helper-note">İlk fiş no</span>
            <input
              className="input mono"
              type="number"
              min={1}
              style={{ width: 64 }}
              value={firstVoucherNo}
              onChange={(e) => setFirstVoucherNo(Number(e.target.value) || 1)}
            />
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5 }}>
            <span className="helper-note">Belge türü</span>
            <input
              className="input mono"
              style={{ width: 58 }}
              value={docType}
              onChange={(e) => setDocType(e.target.value)}
            />
          </label>

          <label className="checkbox-label">
            <input type="checkbox" checked={includeKdv} onChange={(e) => setIncludeKdv(e.target.checked)} />
            KDV mahsup fişi
          </label>
          <label className="checkbox-label">
            <input type="checkbox" checked={includeReflection} onChange={(e) => setIncludeReflection(e.target.checked)} />
            Gider yansıtma fişi (7/A)
          </label>

          <div className="spacer" />
          <span className="helper-note">
            Yalnızca mizandan kesin hesaplananlar fişe dönüşür; amortisman ve kur değerlemesi &lsquo;Kontroller&rsquo; sekmesindedir.
          </span>
        </div>
      </div>

      {/* 3-Step Wizard Tabs */}
      <div className="card">
        <div className="tabs-bar" style={{ marginBottom: 14 }}>
          <button id="tab-kdv-mahsup" className={`tab-btn ${step === 1 ? 'active' : ''}`} onClick={() => setStep(1)}>
            1 · KDV Mahsup
          </button>
          <button id="tab-gider-yansitma" className={`tab-btn ${step === 2 ? 'active' : ''}`} onClick={() => setStep(2)}>
            2 · Gider Yansıtma
          </button>
          <button id="tab-kontroller" className={`tab-btn ${step === 3 ? 'active' : ''}`} onClick={() => setStep(3)}>
            3 · Kontroller ({data?.controls?.length ?? 0})
          </button>
        </div>

        {/* STEP 1: KDV MAHSUP */}
        {step === 1 && kdv && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="formula-banner">
              <span>Hesaplanan KDV (391)</span>
              <span className="mono text-purple">{fmtTL(kdv.total_391)}</span>
              <span>−</span>
              <span>İndirilecek KDV (191)</span>
              <span className="mono text-cyan">{fmtTL(kdv.total_191)}</span>
              <span>−</span>
              <span>Önceki devreden (190)</span>
              <span className="mono">{fmtTL(kdv.total_190)}</span>
              <span>→</span>
              {kdv.odenecek_kdv > 0 ? (
                <span className="text-amber">
                  Ödenecek KDV: <span className="mono">{fmtTL(kdv.odenecek_kdv, true)}</span>
                </span>
              ) : (
                <span className="text-green">
                  Devreden KDV: <span className="mono">{fmtTL(kdv.devreden_kdv, true)}</span>
                </span>
              )}
            </div>

            <div className="toolbar-row" style={{ gap: 20 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 12.5, fontWeight: 600 }}>Ödenecek KDV (360):</span>
                <input
                  className="input mono"
                  style={{ width: 96 }}
                  value={target360}
                  onChange={(e) => setTarget360(e.target.value)}
                />
                <span className="text-green" style={{ fontSize: 11.5, fontWeight: 700 }}>
                  {kdv.target_360_name}
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 12.5, fontWeight: 600 }}>Devreden KDV (190):</span>
                <input
                  className="input mono"
                  style={{ width: 96 }}
                  value={target190}
                  onChange={(e) => setTarget190(e.target.value)}
                />
                <span className="text-green" style={{ fontSize: 11.5, fontWeight: 700 }}>
                  {kdv.target_190_name}
                </span>
              </div>
            </div>

            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Hesap</th>
                    <th>Açıklama</th>
                    <th className="num-col">Borç</th>
                    <th className="num-col">Alacak</th>
                  </tr>
                </thead>
                <tbody>
                  {kdv.lines.map((line: any, idx: number) => (
                    <tr
                      key={`${line.code}-${idx}`}
                      className={line.excluded ? 'row-excluded' : ''}
                      onDoubleClick={() => toggleExclude(line.code, line.can_exclude)}
                      style={{ cursor: line.can_exclude ? 'pointer' : 'default' }}
                      title={line.can_exclude ? 'Mahsuptan çıkarmak / geri eklemek için çift tıklayın' : undefined}
                    >
                      <td className="mono" style={{ fontWeight: 600 }}>{line.code}</td>
                      <td>{line.description}</td>
                      <td className="num-col">{line.debit > 0 ? fmtTL(line.debit) : ''}</td>
                      <td className="num-col">{line.credit > 0 ? fmtTL(line.credit) : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="helper-note">
              391 ve 191 alt hesapları kendi bakiyeleriyle kapanır; fark önce devreden KDV&apos;den (190) karşılanır, kalanı 360&apos;a yazılır. İndirilecek KDV fazlaysa 190&apos;a devreder. Ayrı izlenen bir alt hesabı (ör. iade KDV&apos;si) mahsuptan çıkarmak için satıra çift tıklayın.
            </div>
          </div>
        )}

        {/* STEP 2: 7/A GİDER YANSITMA */}
        {step === 2 && data?.reflection && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="formula-banner">
              <span>Toplam 7/A Yansıtılan Maliyet &amp; Gider:</span>
              <span className="mono text-purple">{fmtTL(data.reflection.total_reflected, true)}</span>
              <span className="helper-note">· {data.reflection.groups.length} maliyet grubu · 2 dengeli fiş (Yansıtma + Kapatma)</span>
            </div>

            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Kaynak Grup</th>
                    <th>Yansıtma Hesabı</th>
                    <th>Gelir Tablosu / Üretim Hedefi</th>
                    <th className="num-col">Alt Hesap</th>
                    <th className="num-col">Tutar (TL)</th>
                  </tr>
                </thead>
                <tbody>
                  {data.reflection.groups.map((g: any) => (
                    <tr key={g.source_group}>
                      <td className="mono" style={{ fontWeight: 700 }}>{g.source_group}</td>
                      <td className="mono text-purple">{g.yansitma_code}</td>
                      <td>
                        <span className="mono" style={{ fontWeight: 600 }}>{g.target_code}</span> · {g.target_name}
                      </td>
                      <td className="num-col">{g.sub_count}</td>
                      <td className="num-col" style={{ fontWeight: 600 }}>{fmtTL(g.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div>
              <div style={{ fontWeight: 700, marginBottom: 6 }}>Fiş Önizleme — 7/A Gider Yansıtma Fişi</div>
              <div className="table-wrap" style={{ maxHeight: 300, overflowY: 'auto' }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Hesap</th>
                      <th>Açıklama</th>
                      <th className="num-col">Borç</th>
                      <th className="num-col">Alacak</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.reflection.reflection_lines.map((l: any, i: number) => (
                      <tr key={i}>
                        <td className="mono" style={{ fontWeight: 600 }}>{l.code}</td>
                        <td>{l.description}</td>
                        <td className="num-col">{l.debit > 0 ? fmtTL(l.debit) : ''}</td>
                        <td className="num-col">{l.credit > 0 ? fmtTL(l.credit) : ''}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* STEP 3: KONTROLLER */}
        {step === 3 && data?.controls && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {data.controls.map((c: any) => (
              <div
                key={c.id}
                className="card card-compact"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  background:
                    c.status === 'ok'
                      ? 'var(--green-row)'
                      : c.status === 'warning'
                      ? 'var(--amber-row)'
                      : 'var(--bg-card-2)',
                }}
              >
                {c.status === 'ok' && <CheckCircle2 size={20} className="text-green" />}
                {c.status === 'warning' && <AlertTriangle size={20} className="text-amber" />}
                {c.status === 'error' && <AlertCircle size={20} className="text-red" />}
                {c.status === 'info' && <Info size={20} className="text-cyan" />}
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 700, fontSize: 13.5 }}>{c.title}</div>
                  <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>{c.detail}</div>
                </div>
                <span className="pill pill-slate">{c.action}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
