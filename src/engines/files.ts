/** Browser-native Excel (SheetJS), UBL-TR XML, jsPDF, and pdf-lib file processing engines. */
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { PDFDocument, rgb, degrees, StandardFonts } from 'pdf-lib';
import { asciiTr, fmtTL, parseTrNumber } from './format';
import type { AccountRow, Firm, LucaVoucher } from '../store/types';

const ACCOUNT_CODE_RE = /^\d{3}(?:[.\-\s]\d{1,4})*$/;

function normalizeCode(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  let s = String(raw).trim();
  if (s.endsWith('.0') && /^\d+$/.test(s.slice(0, -2))) {
    s = s.slice(0, -2);
  }
  return s.replace(/\s+/g, '.');
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// ==================== MİZAN PARSER (Excel / CSV) ====================

export async function parseMizanFile(
  file: File,
  firmId: number,
  period: string
): Promise<AccountRow[]> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rawRows: unknown[][] = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });

  let headerIdx = -1;
  const colMap: Record<string, number> = {};

  for (let i = 0; i < Math.min(15, rawRows.length); i++) {
    const cells = rawRows[i].map((c) => String(c ?? '').trim().toLowerCase());
    const joined = cells.join(' ');
    if (
      (joined.includes('hesap') || joined.includes('kod')) &&
      (joined.includes('borç') || joined.includes('borc') || joined.includes('bakiye') || joined.includes('ad'))
    ) {
      headerIdx = i;
      cells.forEach((cell, idx) => {
        if ((cell.includes('kod') || cell === 'hesap') && colMap.code === undefined) colMap.code = idx;
        else if ((cell.includes('ad') || cell.includes('açıklama') || cell.includes('aciklama') || cell.includes('ünvan')) && colMap.name === undefined) colMap.name = idx;
        else if ((cell.includes('borç bak') || cell.includes('borc bak') || cell.includes('b.bakiye')) && colMap.dbal === undefined) colMap.dbal = idx;
        else if ((cell.includes('alacak bak') || cell.includes('a.bakiye')) && colMap.cbal === undefined) colMap.cbal = idx;
        else if ((cell.includes('borç') || cell.includes('borc')) && colMap.debit === undefined) colMap.debit = idx;
        else if (cell.includes('alacak') && colMap.credit === undefined) colMap.credit = idx;
      });
      break;
    }
  }

  const start = headerIdx >= 0 ? headerIdx + 1 : 0;
  const byCode = new Map<string, AccountRow>();

  for (let i = start; i < rawRows.length; i++) {
    const row = rawRows[i];
    if (!row || row.length === 0) continue;
    const codeIdx = colMap.code ?? 0;
    const nameIdx = colMap.name ?? 1;
    const code = normalizeCode(row[codeIdx]);
    if (!ACCOUNT_CODE_RE.test(code)) continue;

    const name = String(row[nameIdx] ?? code).trim() || code;
    let debit = colMap.debit !== undefined ? parseTrNumber(row[colMap.debit]) : parseTrNumber(row[2]);
    let credit = colMap.credit !== undefined ? parseTrNumber(row[colMap.credit]) : parseTrNumber(row[3]);
    const dbal =
      colMap.dbal !== undefined
        ? parseTrNumber(row[colMap.dbal])
        : Math.max(0, Math.round((debit - credit) * 100) / 100);
    const cbal =
      colMap.cbal !== undefined
        ? parseTrNumber(row[colMap.cbal])
        : Math.max(0, Math.round((credit - debit) * 100) / 100);

    if (debit === 0 && credit === 0 && (dbal > 0 || cbal > 0)) {
      debit = dbal;
      credit = cbal;
    }

    byCode.set(code, {
      firm_id: firmId,
      period,
      code,
      name,
      debit: Math.round(debit * 100) / 100,
      credit: Math.round(credit * 100) / 100,
      debit_balance: Math.round(dbal * 100) / 100,
      credit_balance: Math.round(cbal * 100) / 100,
      is_sub: code.includes('.') || code.includes('-'),
      source: 'upload',
    });
  }

  const codes = Array.from(byCode.keys());
  const leaves = codes
    .filter((c) => !codes.some((other) => other !== c && other.startsWith(c + '.')))
    .sort()
    .map((c) => byCode.get(c)!);

  return leaves.length > 0 ? leaves : Array.from(byCode.values());
}

// ==================== UBL-TR XML & EXCEL INVOICE PARSERS ====================

export interface ParsedInvoiceInput {
  date: string;
  doc_no: string;
  vkn: string;
  counterparty: string;
  doc_type: string;
  direction: 'alis' | 'satis';
  subtotal: number;
  vat_rate: number;
  vat_amount: number;
  total_amount: number;
}

export async function parseInvoiceFile(file: File, firmVkn = ''): Promise<ParsedInvoiceInput[]> {
  if (file.name.toLowerCase().endsWith('.xml')) {
    const text = await file.text();
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    const getByLocal = (parent: Element | Document | null, localName: string): string => {
      if (!parent) return '';
      const els = parent.getElementsByTagName('*');
      for (let i = 0; i < els.length; i++) {
        if (els[i].localName === localName) return (els[i].textContent || '').trim();
      }
      return '';
    };
    const findNode = (localName: string): Element | null => {
      const els = doc.getElementsByTagName('*');
      for (let i = 0; i < els.length; i++) {
        if (els[i].localName === localName) return els[i];
      }
      return null;
    };

    const docNo = getByLocal(doc, 'ID') || `XML-${Date.now().toString().slice(-5)}`;
    const issueDate = getByLocal(doc, 'IssueDate') || new Date().toISOString().slice(0, 10);
    const profile = getByLocal(doc, 'ProfileID').toUpperCase();
    const supplier = findNode('AccountingSupplierParty');
    const customer = findNode('AccountingCustomerParty');
    const supVkn = getByLocal(supplier, 'ID');
    const supName = getByLocal(supplier, 'Name') || getByLocal(supplier, 'FirstName');
    const custVkn = getByLocal(customer, 'ID');
    const custName = getByLocal(customer, 'Name') || getByLocal(customer, 'FirstName');

    const direction: 'alis' | 'satis' = firmVkn && supVkn === firmVkn ? 'satis' : 'alis';
    const vkn = direction === 'satis' ? custVkn : supVkn;
    const counterparty = (direction === 'satis' ? custName : supName) || 'XML Cari';
    const subtotal = parseTrNumber(getByLocal(doc, 'TaxExclusiveAmount'));
    const vatAmount = parseTrNumber(getByLocal(doc, 'TaxAmount'));
    let total = parseTrNumber(getByLocal(doc, 'PayableAmount'));
    if (total === 0 && subtotal > 0) total = Math.round((subtotal + vatAmount) * 100) / 100;
    const vatRate = subtotal > 0 ? Math.round((vatAmount / subtotal) * 100) : 20;
    const isEarsiv = profile.includes('EARSIV');
    const doc_type =
      direction === 'satis'
        ? isEarsiv ? 'e-Arşiv Satış' : 'e-Fatura Satış'
        : isEarsiv ? 'e-Arşiv Alış' : 'e-Fatura Alış';

    return [{ date: issueDate, doc_no: docNo, vkn, counterparty, doc_type, direction, subtotal, vat_rate: vatRate, vat_amount: vatAmount, total_amount: total }];
  }

  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows: unknown[][] = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
  const out: ParsedInvoiceInput[] = [];

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r || !r.some(Boolean)) continue;
    const date = String(r[0] || new Date().toISOString().slice(0, 10)).slice(0, 10);
    const doc_no = String(r[1] || `FAT-${i}`).trim();
    const vkn = String(r[2] || '').trim();
    const counterparty = String(r[3] || 'Cari Firma').trim();
    const doc_type = String(r[4] || 'e-Fatura Alış').trim();
    const direction: 'alis' | 'satis' = doc_type.toLowerCase().includes('sat') ? 'satis' : 'alis';
    const total = parseTrNumber(r[5]);
    const vatRate = r[6] !== '' && r[6] !== undefined ? parseTrNumber(r[6]) : 20;
    const subtotal = total > 0 ? Math.round((total / (1 + vatRate / 100)) * 100) / 100 : 0;
    const vat_amount = Math.round((total - subtotal) * 100) / 100;
    out.push({ date, doc_no, vkn, counterparty, doc_type, direction, subtotal, vat_rate: vatRate, vat_amount, total_amount: total });
  }
  return out;
}

// ==================== BANK STATEMENT PARSER ====================

export async function parseBankStatementFile(
  file: File,
  bankName: string,
  bankAccountCode: string
): Promise<{ bank_name: string; bank_account_code: string; date: string; description: string; counterparty: string; amount: number }[]> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows: unknown[][] = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
  const out = [];

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r || !r.some(Boolean)) continue;
    const date = String(r[0] || new Date().toISOString().slice(0, 10)).slice(0, 10);
    const description = String(r[1] || '').trim();
    if (!description) continue;
    let amount = 0;
    if (r.length >= 4 && r[3] !== '' && r[3] !== 0 && r[3] !== '0') {
      amount = Math.round((parseTrNumber(r[3]) - parseTrNumber(r[2])) * 100) / 100;
    } else {
      amount = Math.round(parseTrNumber(r[2]) * 100) / 100;
    }
    if (amount === 0) continue;
    out.push({
      bank_name: bankName,
      bank_account_code: bankAccountCode,
      date,
      description,
      counterparty: description.includes('–') ? description.split('–').pop()!.trim() : description.slice(0, 40),
      amount,
    });
  }
  return out;
}

// ==================== LUCA VOUCHER EXCEL EXPORTER ====================

export function exportLucaVoucherExcel(firmName: string, vouchers: LucaVoucher[], filename: string): void {
  const rows: (string | number)[][] = [
    [`MÜŞAVİR MASASI · LUCA FİŞ AKTARIM EXCEL'İ — ${firmName}`],
    ['Fiş Tarihi', 'Fiş No', 'Belge Türü', 'Belge No', 'Hesap Kodu', 'Hesap Adı', 'Açıklama', 'Borç (TL)', 'Alacak (TL)'],
  ];

  let totalDebit = 0;
  let totalCredit = 0;

  vouchers.forEach((v) => {
    v.lines.forEach((line) => {
      const d = Math.round((line.debit || 0) * 100) / 100;
      const c = Math.round((line.credit || 0) * 100) / 100;
      totalDebit += d;
      totalCredit += c;
      rows.push([
        v.date,
        v.voucher_no,
        v.doc_type,
        line.doc_no || v.doc_no,
        line.code,
        line.account_name,
        line.description,
        d > 0 ? d : '',
        c > 0 ? c : '',
      ]);
    });
  });

  rows.push(['', '', '', '', '', 'GENEL TOPLAM', '', Math.round(totalDebit * 100) / 100, Math.round(totalCredit * 100) / 100]);

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [
    { wch: 13 }, { wch: 9 }, { wch: 11 }, { wch: 18 },
    { wch: 16 }, { wch: 30 }, { wch: 42 }, { wch: 15 }, { wch: 15 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'Luca Fis Aktarim');
  XLSX.writeFile(wb, filename);
}

export function exportGenericExcel(sheets: { name: string; rows: (string | number)[][] }[], filename: string): void {
  const wb = XLSX.utils.book_new();
  sheets.forEach((s) => {
    const ws = XLSX.utils.aoa_to_sheet(s.rows);
    ws['!cols'] = (s.rows[1] || s.rows[0] || []).map((_, idx) => ({ wch: idx === 0 ? 32 : 18 }));
    XLSX.utils.book_append_sheet(wb, ws, s.name.slice(0, 31));
  });
  XLSX.writeFile(wb, filename);
}

// ==================== DÖNEM SONU MÜKELLEF PDF RAPORU ====================

export function exportDonemSonuPdf(firm: Firm, period: string, data: any): void {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  doc.setFillColor(30, 27, 75);
  doc.rect(0, 0, 210, 26, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.text(asciiTr('MUSAVIR MASASI - AYLIK MUKELLEF DONEM SONU RAPORU'), 14, 12);
  doc.setFontSize(9.5);
  doc.text(asciiTr(`${firm.name}  |  VKN: ${firm.vkn || '-'}  |  Donem: ${period}`), 14, 20);

  doc.setTextColor(30, 41, 59);
  doc.setFontSize(11);
  doc.text(asciiTr('1. KDV Mahsup Ozeti'), 14, 36);

  const kdv = data.kdv;
  autoTable(doc, {
    startY: 40,
    head: [['Kalem', 'Tutar (TL)']],
    body: [
      ['Hesaplanan KDV (391)', asciiTr(fmtTL(kdv.total_391, true))],
      ['Indirilecek KDV (191)', asciiTr(fmtTL(kdv.total_191, true))],
      ['Onceki Donem Devreden KDV (190)', asciiTr(fmtTL(kdv.total_190, true))],
      [
        kdv.odenecek_kdv > 0 ? 'Odenecek KDV (360)' : 'Sonraki Doneme Devreden KDV (190)',
        asciiTr(fmtTL(kdv.odenecek_kdv > 0 ? kdv.odenecek_kdv : kdv.devreden_kdv, true)),
      ],
    ],
    headStyles: { fillColor: [76, 29, 149] },
    columnStyles: { 1: { halign: 'right' } },
  });

  const afterKdv = (doc as any).lastAutoTable.finalY + 10;
  doc.setFontSize(11);
  doc.text(asciiTr('2. 7/A Gider Yansitma Ozeti'), 14, afterKdv);

  autoTable(doc, {
    startY: afterKdv + 4,
    head: [['Grup', 'Yansitma', 'Hedef Hesap', 'Tutar (TL)']],
    body: [
      ...data.reflection.groups.map((g: any) => [
        g.source_group,
        g.yansitma_code,
        asciiTr(`${g.target_code} ${g.target_name}`),
        asciiTr(fmtTL(g.amount, true)),
      ]),
      ['TOPLAM', '', '', asciiTr(fmtTL(data.reflection.total_reflected, true))],
    ],
    headStyles: { fillColor: [30, 27, 75] },
    columnStyles: { 3: { halign: 'right' } },
  });

  const afterRefl = (doc as any).lastAutoTable.finalY + 10;
  doc.setFontSize(11);
  doc.text(asciiTr('3. Donem Sonu Kontroller'), 14, afterRefl);

  autoTable(doc, {
    startY: afterRefl + 4,
    head: [['Durum', 'Kontrol', 'Aciklama']],
    body: data.controls.map((c: any) => [
      c.status.toUpperCase(),
      asciiTr(c.title),
      asciiTr(c.detail),
    ]),
    headStyles: { fillColor: [15, 118, 110] },
  });

  doc.save(`mukellef_raporu_${period}.pdf`);
}

// ==================== WORD / JSON HELPERS ====================

export function downloadTextFile(content: string, filename: string, mime = 'text/plain;charset=utf-8'): void {
  triggerBlobDownload(new Blob([content], { type: mime }), filename);
}

// ==================== REAL IN-BROWSER PDF TOOLS (pdf-lib) ====================

export async function mergePdfFiles(files: File[]): Promise<void> {
  const merged = await PDFDocument.create();
  for (const file of files) {
    const bytes = await file.arrayBuffer();
    const src = await PDFDocument.load(bytes);
    const copied = await merged.copyPages(src, src.getPageIndices());
    copied.forEach((p) => merged.addPage(p));
  }
  const out = await merged.save();
  triggerBlobDownload(new Blob([new Uint8Array(out)], { type: 'application/pdf' }), 'birlestirilmis_belge.pdf');
}

export async function getPdfPageCount(file: File): Promise<number> {
  const bytes = await file.arrayBuffer();
  const doc = await PDFDocument.load(bytes);
  return doc.getPageCount();
}

export async function extractPdfPages(file: File, keepZeroBasedIndices: number[]): Promise<void> {
  const bytes = await file.arrayBuffer();
  const src = await PDFDocument.load(bytes);
  const outDoc = await PDFDocument.create();
  const copied = await outDoc.copyPages(src, keepZeroBasedIndices);
  copied.forEach((p) => outDoc.addPage(p));
  const out = await outDoc.save();
  triggerBlobDownload(new Blob([new Uint8Array(out)], { type: 'application/pdf' }), `duzenlenmis_${file.name}`);
}

export async function watermarkPdfFile(file: File, watermarkText: string): Promise<void> {
  const bytes = await file.arrayBuffer();
  const doc = await PDFDocument.load(bytes);
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  const label = asciiTr(watermarkText || 'MUSAVIR MASASI');
  doc.getPages().forEach((page) => {
    const { width, height } = page.getSize();
    page.drawText(label, {
      x: width * 0.16,
      y: height * 0.45,
      size: 44,
      font,
      color: rgb(0.48, 0.23, 0.93),
      opacity: 0.22,
      rotate: degrees(38),
    });
  });
  const out = await doc.save();
  triggerBlobDownload(new Blob([new Uint8Array(out)], { type: 'application/pdf' }), `filigranli_${file.name}`);
}

export async function createSamplePdf(title: string, bodyLines: string[]): Promise<void> {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  doc.setFontSize(15);
  doc.text(asciiTr(title), 15, 20);
  doc.setFontSize(10.5);
  bodyLines.forEach((line, i) => doc.text(asciiTr(line), 15, 32 + i * 7));
  doc.save('ornek_belge.pdf');
}
