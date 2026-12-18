import React, { useRef, useState } from 'react';
import { Download, FileText, Layers, Scissors, Stamp, Trash2, Upload } from 'lucide-react';
import { createSamplePdf, extractPdfPages, getPdfPageCount, mergePdfFiles, watermarkPdfFile } from '../engines/files';

interface PdfAraclariPageProps {
  onToast: (msg: string) => void;
}

export const PdfAraclariPage: React.FC<PdfAraclariPageProps> = ({ onToast }) => {
  const [tab, setTab] = useState<'merge' | 'split' | 'watermark'>('merge');

  // Merge state
  const [mergeFiles, setMergeFiles] = useState<File[]>([]);
  const mergeRef = useRef<HTMLInputElement>(null);

  // Split / Page delete state
  const [splitFile, setSplitFile] = useState<File | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [selectedPages, setSelectedPages] = useState<boolean[]>([]);
  const splitRef = useRef<HTMLInputElement>(null);

  // Watermark state
  const [wmFile, setWmFile] = useState<File | null>(null);
  const [wmText, setWmText] = useState('ÖRNEKTİR · MÜŞAVİR MASASI');
  const wmRef = useRef<HTMLInputElement>(null);

  const handleLoadSplit = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const cnt = await getPdfPageCount(f);
      setSplitFile(f);
      setPageCount(cnt);
      setSelectedPages(Array.from({ length: cnt }, () => true));
      onToast(`${f.name} yüklendi (${cnt} sayfa). Silmek istediğiniz sayfalara tıklayın.`);
    } catch (err: any) {
      onToast(`Hata: PDF okunamadı (${err.message})`);
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="page-stack">
      <div className="card card-compact">
        <div className="toolbar-row">
          <FileText size={19} className="text-red" />
          <div>
            <h1 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>PDF Araçları (%100 Tarayıcıda Yerel İşleme)</h1>
            <div className="helper-note">Beyanname, tahakkuk ve ekstre PDF&apos;leriniz hiçbir sunucuya yüklenmeden doğrudan bilgisayarınızda birleştirilir, bölünür veya filigranlanır.</div>
          </div>
          <div className="spacer" />
          <button
            className="btn btn-sm"
            onClick={async () => {
              await createSamplePdf('MUSAVIR MASASI - ORNEK TEST PDF', [
                'Bu dosya PDF Birlestirme, Sayfa Silme ve Filigran araclarini test etmek icin olusturuldu.',
                'Tarih: 2026 | %100 yerel tarayici islemi.',
              ]);
              onToast('Örnek test PDF indirildi.');
            }}
          >
            <Download size={13} /> Örnek Test PDF Oluştur
          </button>
        </div>

        <div className="tabs-bar" style={{ marginTop: 12 }}>
          <button className={`tab-btn ${tab === 'merge' ? 'active' : ''}`} onClick={() => setTab('merge')}>
            <Layers size={13} style={{ verticalAlign: '-2px', marginRight: 5 }} /> PDF Birleştir
          </button>
          <button className={`tab-btn ${tab === 'split' ? 'active' : ''}`} onClick={() => setTab('split')}>
            <Scissors size={13} style={{ verticalAlign: '-2px', marginRight: 5 }} /> Böl &amp; Sayfa Sil
          </button>
          <button className={`tab-btn ${tab === 'watermark' ? 'active' : ''}`} onClick={() => setTab('watermark')}>
            <Stamp size={13} style={{ verticalAlign: '-2px', marginRight: 5 }} /> Filigran Ekle
          </button>
        </div>
      </div>

      {tab === 'merge' && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="toolbar-row">
            <input
              ref={mergeRef}
              type="file"
              accept=".pdf"
              multiple
              style={{ display: 'none' }}
              onChange={(e) => {
                const list = Array.from(e.target.files || []);
                setMergeFiles((prev) => [...prev, ...list]);
                e.target.value = '';
              }}
            />
            <button className="btn btn-primary" onClick={() => mergeRef.current?.click()}>
              <Upload size={14} /> PDF Dosyaları Ekle
            </button>
            <button
              className="btn btn-green"
              disabled={mergeFiles.length < 2}
              onClick={async () => {
                try {
                  await mergePdfFiles(mergeFiles);
                  onToast(`${mergeFiles.length} PDF dosyası başarıyla birleştirildi.`);
                } catch (err: any) {
                  onToast(`Hata: ${err.message}`);
                }
              }}
            >
              <Download size={14} /> Birleştir ve İndir ({mergeFiles.length} dosya)
            </button>
          </div>

          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Sıra</th><th>Dosya Adı</th><th className="num-col">Boyut</th><th>Kaldır</th></tr></thead>
              <tbody>
                {mergeFiles.map((f, idx) => (
                  <tr key={`${f.name}-${idx}`}>
                    <td className="mono" style={{ fontWeight: 700 }}>{idx + 1}</td>
                    <td style={{ fontWeight: 600 }}>{f.name}</td>
                    <td className="num-col">{(f.size / 1024).toFixed(1)} KB</td>
                    <td><button className="btn btn-sm btn-danger" onClick={() => setMergeFiles(mergeFiles.filter((_, i) => i !== idx))}><Trash2 size={12} /></button></td>
                  </tr>
                ))}
                {mergeFiles.length === 0 && (
                  <tr><td colSpan={4} className="center-col helper-note" style={{ padding: 24 }}>Birleştirmek için en az 2 PDF dosyası ekleyin.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'split' && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="toolbar-row">
            <input ref={splitRef} type="file" accept=".pdf" style={{ display: 'none' }} onChange={handleLoadSplit} />
            <button className="btn btn-primary" onClick={() => splitRef.current?.click()}>
              <Upload size={14} /> PDF Seç ({splitFile ? splitFile.name : 'Seçilmedi'})
            </button>
            {splitFile && (
              <button
                className="btn btn-green"
                onClick={async () => {
                  const keep = selectedPages.map((v, i) => (v ? i : -1)).filter((i) => i >= 0);
                  if (!keep.length) {
                    onToast('Hata: En az 1 sayfa seçili kalmalıdır.');
                    return;
                  }
                  await extractPdfPages(splitFile, keep);
                  onToast(`${keep.length}/${pageCount} sayfalık yeni PDF indirildi.`);
                }}
              >
                <Download size={14} /> Seçili Sayfaları İndir ({selectedPages.filter(Boolean).length}/{pageCount})
              </button>
            )}
          </div>

          {pageCount > 0 && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))', gap: 10 }}>
              {selectedPages.map((kept, idx) => (
                <button
                  key={idx}
                  className="card card-compact"
                  style={{
                    cursor: 'pointer',
                    textAlign: 'center',
                    borderColor: kept ? 'var(--green)' : 'var(--red)',
                    background: kept ? 'var(--green-row)' : 'var(--red-soft)',
                    opacity: kept ? 1 : 0.65,
                  }}
                  onClick={() => setSelectedPages(selectedPages.map((v, i) => (i === idx ? !v : v)))}
                >
                  <div className="mono" style={{ fontWeight: 800, fontSize: 16 }}>Sayfa {idx + 1}</div>
                  <div className="helper-note">{kept ? 'Tutulacak ✓' : 'Silinecek ✕'}</div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'watermark' && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="toolbar-row">
            <input
              ref={wmRef}
              type="file"
              accept=".pdf"
              style={{ display: 'none' }}
              onChange={(e) => {
                setWmFile(e.target.files?.[0] || null);
                e.target.value = '';
              }}
            />
            <button className="btn btn-primary" onClick={() => wmRef.current?.click()}>
              <Upload size={14} /> PDF Seç ({wmFile ? wmFile.name : 'Seçilmedi'})
            </button>
            <input className="input" style={{ width: 280 }} value={wmText} onChange={(e) => setWmText(e.target.value)} placeholder="Filigran metni..." />
            <button
              className="btn btn-green"
              disabled={!wmFile}
              onClick={async () => {
                if (!wmFile) return;
                await watermarkPdfFile(wmFile, wmText);
                onToast('Filigranlı PDF indirildi.');
              }}
            >
              <Download size={14} /> Filigranla ve İndir
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
