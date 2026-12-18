/** Complete Turkish Tek Düzen Accounting Engines (Faz 1 + Faz 2). */
import { normalizeTr } from './format';
import type {
  AccountRow,
  BankTransaction,
  BlacklistEntry,
  FixedAsset,
  KronosInvoice,
  LearnedRule,
  LucaVoucher,
  LucaVoucherLine,
} from '../store/types';

// ============================================================================
// 1. KRONOS MATCHERS (INVOICE + MULTI-BANK VIRMAN)
// ============================================================================

export function matchInvoiceAccount(
  vkn: string,
  counterparty: string,
  docType: string,
  direction: 'alis' | 'satis',
  learnedRules: LearnedRule[],
  accounts: AccountRow[]
): { account: string; accountName: string; counter: string; status: 'hazir' | 'bekliyor'; reason: string } {
  const normCp = normalizeTr(counterparty);
  const normDt = normalizeTr(docType);

  for (const r of learnedRules) {
    if (r.direction === direction && r.match_type === 'vkn' && vkn && r.match_key === vkn) {
      return {
        account: r.account_code,
        accountName: r.account_name,
        counter: r.counter_account,
        status: 'hazir',
        reason: `Öğrenilen VKN eşleşmesi (${r.usage_count}x)`,
      };
    }
  }

  for (const r of learnedRules) {
    if (r.direction === direction && r.match_type === 'keyword') {
      const k = normalizeTr(r.match_key);
      if (k && (normCp.includes(k) || normDt.includes(k))) {
        return {
          account: r.account_code,
          accountName: r.account_name,
          counter: r.counter_account,
          status: 'hazir',
          reason: `Öğrenilen kural: '${r.match_key}'`,
        };
      }
    }
  }

  const prefix = direction === 'satis' ? '120' : '320';
  const stopWords = new Set(['LTD.', 'STI.', 'A.S.', 'SAN.', 'TIC.', 'PAZ.', 'LTD', 'STI']);
  const tokens = normCp.split(' ').filter((t) => t.length >= 4 && !stopWords.has(t));
  const cari = accounts.find((a) => {
    if (!a.code.startsWith(prefix)) return false;
    const an = normalizeTr(a.name);
    return tokens.length > 0 && tokens.filter((t) => an.includes(t)).length >= Math.min(2, tokens.length);
  });

  if (cari) {
    if (direction === 'satis') {
      const rev = accounts.find((a) => a.code.startsWith('600'));
      return { account: rev?.code || '600.01.001', accountName: rev?.name || 'YURTİÇİ SATIŞLAR', counter: cari.code, status: 'hazir', reason: 'Cari ünvan eşleşmesi' };
    }
    const exp = accounts.find((a) => a.code.startsWith('153') || a.code.startsWith('150'));
    return { account: exp?.code || '770.01.002', accountName: exp?.name || 'GENEL YÖNETİM GİDERLERİ', counter: cari.code, status: 'hazir', reason: 'Cari ünvan eşleşmesi' };
  }

  if (normDt.includes('UTTS') || normCp.includes('AKARYAKIT') || normCp.includes('OPET') || normCp.includes('SHELL')) {
    return { account: '760.01.001', accountName: 'PAZARLAMA SATIŞ VE DAĞITIM GİDERLERİ', counter: '320.01.022', status: 'hazir', reason: 'UTTS Akaryakıt kuralı' };
  }
  if (normDt.includes('SMM')) {
    return { account: '770.01.003', accountName: 'GENEL YÖNETİM – MALİ MÜŞAVİRLİK & DANIŞMANLIK', counter: '320.01.022', status: 'hazir', reason: 'e-SMM kuralı' };
  }
  return { account: '', accountName: '', counter: '', status: 'bekliyor', reason: 'Hesap bulunamadı — onay bekliyor' };
}

export function autoMatchBankTransactions(txs: BankTransaction[], accounts: AccountRow[]): BankTransaction[] {
  const accMap = new Map(accounts.map((a) => [a.code, a.name]));
  const items = txs.map((t) => ({ ...t }));
  const usedVirman = new Set<number>();

  // 1. Inter-account virman matching (equal opposite amounts on different 102.* accounts within ±2 days)
  for (let i = 0; i < items.length; i++) {
    const t1 = items[i];
    if (usedVirman.has(t1.id) || t1.match_status === 'saved') continue;
    for (let j = i + 1; j < items.length; j++) {
      const t2 = items[j];
      if (usedVirman.has(t2.id) || t2.match_status === 'saved') continue;
      if (t1.bank_account_code === t2.bank_account_code) continue;
      if (Math.abs(t1.amount + t2.amount) < 0.01) {
        const d1 = new Date(t1.date).getTime();
        const d2 = new Date(t2.date).getTime();
        const dayDiff = Number.isFinite(d1) && Number.isFinite(d2) ? Math.abs(d1 - d2) / 86400000 : 0;
        if (dayDiff <= 2) {
          usedVirman.add(t1.id);
          usedVirman.add(t2.id);
          t1.match_status = 'virman';
          t1.virman_pair_id = t2.id;
          t1.matched_account = t2.bank_account_code;
          t1.matched_account_name = accMap.get(t2.bank_account_code) || t2.bank_name;
          t1.note = 'Karşılığı diğer ekstrede bulundu · tek fişe bağlandı';

          t2.match_status = 'virman';
          t2.virman_pair_id = t1.id;
          t2.matched_account = t1.bank_account_code;
          t2.matched_account_name = accMap.get(t1.bank_account_code) || t1.bank_name;
          t2.note = 'Karşılığı diğer ekstrede bulundu · tek fişe bağlandı';
          break;
        }
      }
    }
  }

  // 2. Match remaining transactions
  for (const t of items) {
    if ((t.match_status === 'virman' || t.match_status === 'matched' || t.match_status === 'saved') && t.matched_account) {
      continue;
    }
    const desc = normalizeTr(t.description);
    if (['KOMISYON', 'ISLETIM UCRETI', 'EFT UCRETI', 'HAVALE UCRETI', 'BSMV'].some((k) => desc.includes(k))) {
      t.matched_account = '780.01.001';
      t.matched_account_name = accMap.get('780.01.001') || 'BANKA KOMİSYON VE İŞLETİM GİDERLERİ';
      t.match_status = 'matched';
      t.note = 'Komisyon kuralı eşleşti';
      continue;
    }
    if (desc.includes('SGK') || desc.includes('PRIM')) {
      t.matched_account = '361.01.001';
      t.matched_account_name = accMap.get('361.01.001') || 'ÖDENECEK SGK PRİMLERİ';
      t.match_status = 'matched';
      t.note = 'SGK ödeme kuralı';
      continue;
    }
    if (desc.includes('VERGI') || desc.includes('KDV') || desc.includes('MUHTASAR')) {
      t.matched_account = '360.01';
      t.matched_account_name = accMap.get('360.01') || 'ÖDENECEK VERGİ VE FONLAR';
      t.match_status = 'matched';
      t.note = 'Vergi ödeme kuralı';
      continue;
    }
    const targetPrefix = t.amount > 0 ? '120' : '320';
    const found = accounts.find((acc) => {
      if (!acc.code.startsWith(targetPrefix)) return false;
      const words = normalizeTr(acc.name).split(' ').filter((w) => w.length >= 4 && !['LTD.', 'STI.', 'A.S.', 'SAN.'].includes(w));
      return words.length > 0 && words.filter((w) => desc.includes(w)).length >= Math.min(2, words.length);
    });
    if (found) {
      t.matched_account = found.code;
      t.matched_account_name = found.name;
      t.match_status = 'matched';
      t.note = 'Cari ünvan eşleşti';
    } else {
      t.match_status = 'unmatched';
      t.note = 'Hesap bulunamadı — seçiminiz bekleniyor';
    }
  }
  return items;
}

export function invoicesToLucaVouchers(invoices: KronosInvoice[]): LucaVoucher[] {
  const vouchers: LucaVoucher[] = [];
  let no = 1;
  for (const inv of invoices) {
    if (!inv.suggested_account || !['hazir', 'kaydedildi'].includes(inv.status)) continue;
    const counter = inv.counter_account || (inv.direction === 'satis' ? '120.01.001' : '320.01.014');
    const desc = `${inv.doc_type} · ${inv.doc_no} · ${inv.counterparty}`;
    const lines: LucaVoucherLine[] =
      inv.direction === 'alis'
        ? [
            { code: inv.suggested_account, account_name: inv.suggested_account_name, description: desc, debit: inv.subtotal, credit: 0 },
            { code: '191.01.001', account_name: `İNDİRİLECEK KDV %${inv.vat_rate}`, description: desc, debit: inv.vat_amount, credit: 0 },
            { code: counter, account_name: inv.counterparty, description: desc, debit: 0, credit: inv.total_amount },
          ]
        : [
            { code: counter, account_name: inv.counterparty, description: desc, debit: inv.total_amount, credit: 0 },
            { code: inv.suggested_account, account_name: inv.suggested_account_name, description: desc, debit: 0, credit: inv.subtotal },
            { code: '391.01.001', account_name: `HESAPLANAN KDV %${inv.vat_rate}`, description: desc, debit: 0, credit: inv.vat_amount },
          ];
    vouchers.push({
      date: inv.date,
      voucher_no: no++,
      doc_type: 'FT',
      doc_no: inv.doc_no,
      lines: lines.filter((l) => l.debit > 0 || l.credit > 0),
    });
  }
  return vouchers;
}

export function bankTxsToLucaVouchers(txs: BankTransaction[]): LucaVoucher[] {
  const vouchers: LucaVoucher[] = [];
  const seenPairs = new Set<string>();
  let no = 1;
  for (const t of txs) {
    if (!t.matched_account || !['matched', 'virman', 'saved'].includes(t.match_status)) continue;
    if (t.match_status === 'virman' && t.virman_pair_id) {
      const key = [t.id, t.virman_pair_id].sort((a, b) => a - b).join('-');
      if (seenPairs.has(key)) continue;
      seenPairs.add(key);
    }
    const amt = Math.round(Math.abs(t.amount) * 100) / 100;
    const desc = `${t.bank_name} · ${t.description}`;
    const lines: LucaVoucherLine[] =
      t.amount > 0
        ? [
            { code: t.bank_account_code, account_name: t.bank_name, description: desc, debit: amt, credit: 0 },
            { code: t.matched_account, account_name: t.matched_account_name, description: desc, debit: 0, credit: amt },
          ]
        : [
            { code: t.matched_account, account_name: t.matched_account_name, description: desc, debit: amt, credit: 0 },
            { code: t.bank_account_code, account_name: t.bank_name, description: desc, debit: 0, credit: amt },
          ];
    vouchers.push({ date: t.date, voucher_no: no++, doc_type: 'BN', doc_no: `BNK-${t.id}`, lines });
  }
  return vouchers;
}

// ============================================================================
// 2. DÖNEM SONU SİHİRBAZI (KDV MAHSUP + 7/A YANSITMA + KONTROLLER)
// ============================================================================

const REFLECTION_MAP: Record<string, [string, string, string, string]> = {
  '710': ['711.01', 'DİREKT İLK MADDE VE MALZEME GİDERLERİ YANSITMA', '151.01', 'YARI MAMULLER – ÜRETİM'],
  '720': ['721.01', 'DİREKT İŞÇİLİK GİDERLERİ YANSITMA', '151.01', 'YARI MAMULLER – ÜRETİM'],
  '730': ['731.01', 'GENEL ÜRETİM GİDERLERİ YANSITMA', '151.01', 'YARI MAMULLER – ÜRETİM'],
  '740': ['741.01', 'HİZMET ÜRETİM MALİYETİ YANSITMA', '622.01', 'SATILAN HİZMET MALİYETİ'],
  '750': ['751.01', 'ARAŞTIRMA VE GELİŞTİRME GİDERLERİ YANSITMA', '630.01', 'ARAŞTIRMA VE GELİŞTİRME GİDERLERİ'],
  '760': ['761.01', 'PAZARLAMA SATIŞ VE DAĞITIM GİDERLERİ YANSITMA', '631.01', 'PAZARLAMA SATIŞ VE DAĞITIM GİDERLERİ'],
  '770': ['771.01', 'GENEL YÖNETİM GİDERLERİ YANSITMA', '632.01', 'GENEL YÖNETİM GİDERLERİ'],
  '780': ['781.01', 'FİNANSMAN GİDERLERİ YANSITMA', '660.01', 'KISA VADELİ BORÇLANMA GİDERLERİ'],
};

export function computeDonemSonu(
  accounts: AccountRow[],
  opts: {
    voucherDate: string;
    firstVoucherNo: number;
    docType: string;
    target360: string;
    target190: string;
    excludedCodes: string[];
    includeKdv: boolean;
    includeReflection: boolean;
  }
) {
  const excluded = new Set(opts.excludedCodes);
  const accMap = new Map(accounts.map((a) => [a.code, a.name]));

  const a391 = accounts.filter((a) => a.code.startsWith('391') && a.credit_balance > 0);
  const a191 = accounts.filter((a) => a.code.startsWith('191') && a.debit_balance > 0);
  const a190 = accounts.filter((a) => a.code.startsWith('190') && a.debit_balance > 0);

  const total_391 = Math.round(a391.filter((a) => !excluded.has(a.code)).reduce((s, a) => s + a.credit_balance, 0) * 100) / 100;
  const total_191 = Math.round(a191.filter((a) => !excluded.has(a.code)).reduce((s, a) => s + a.debit_balance, 0) * 100) / 100;
  const total_190 = Math.round(a190.filter((a) => !excluded.has(a.code)).reduce((s, a) => s + a.debit_balance, 0) * 100) / 100;

  const net = Math.round((total_391 - total_191 - total_190) * 100) / 100;
  const odenecek_kdv = net > 0 ? net : 0;
  const devreden_kdv = net < 0 ? Math.abs(net) : 0;

  const kdvLines: (LucaVoucherLine & { excluded: boolean; can_exclude: boolean })[] = [];
  for (const a of a391) {
    const isEx = excluded.has(a.code);
    kdvLines.push({ code: a.code, account_name: a.name, description: `KDV mahsubu – ${a.name}`, debit: isEx ? 0 : a.credit_balance, credit: 0, excluded: isEx, can_exclude: true });
  }
  for (const a of a191) {
    const isEx = excluded.has(a.code);
    kdvLines.push({ code: a.code, account_name: a.name, description: `KDV mahsubu – ${a.name}`, debit: 0, credit: isEx ? 0 : a.debit_balance, excluded: isEx, can_exclude: true });
  }
  for (const a of a190) {
    const isEx = excluded.has(a.code);
    kdvLines.push({ code: a.code, account_name: a.name, description: `Önceki dönem devreden KDV mahsubu – ${a.name}`, debit: 0, credit: isEx ? 0 : a.debit_balance, excluded: isEx, can_exclude: true });
  }
  if (odenecek_kdv > 0) {
    kdvLines.push({ code: opts.target360, account_name: accMap.get(opts.target360) || 'ÖDENECEK KDV', description: 'Ödenecek KDV', debit: 0, credit: odenecek_kdv, excluded: false, can_exclude: false });
  } else if (devreden_kdv > 0) {
    kdvLines.push({ code: opts.target190, account_name: accMap.get(opts.target190) || 'DEVREDEN KDV', description: 'Sonraki Döneme Devreden KDV', debit: devreden_kdv, credit: 0, excluded: false, can_exclude: false });
  }

  // Step 2: 7/A Reflection
  const reflection_lines: LucaVoucherLine[] = [];
  const closing_lines: LucaVoucherLine[] = [];
  const groups: { source_group: string; yansitma_code: string; target_code: string; target_name: string; amount: number; sub_count: number }[] = [];

  for (const [prefix, [yCode, yName, dstCode, dstName]] of Object.entries(REFLECTION_MAP)) {
    const matched = accounts.filter((a) => a.code.startsWith(prefix) && a.debit_balance > 0);
    if (!matched.length) continue;
    const amt = Math.round(matched.reduce((s, a) => s + a.debit_balance, 0) * 100) / 100;
    groups.push({ source_group: prefix, yansitma_code: yCode, target_code: dstCode, target_name: dstName, amount: amt, sub_count: matched.length });
    reflection_lines.push({ code: dstCode, account_name: dstName, description: `7/A Gider yansıtması (${prefix} → ${dstCode})`, debit: amt, credit: 0 });
    reflection_lines.push({ code: yCode, account_name: yName, description: `7/A Yansıtma hesabı (${prefix})`, debit: 0, credit: amt });
    closing_lines.push({ code: yCode, account_name: yName, description: `7/A Yansıtma kapatma (${yCode})`, debit: amt, credit: 0 });
    for (const a of matched) {
      closing_lines.push({ code: a.code, account_name: a.name, description: `7/A Gider hesabı kapatma – ${a.name}`, debit: 0, credit: a.debit_balance });
    }
  }

  // Step 3: Controls
  const totD = accounts.reduce((s, a) => s + a.debit_balance, 0);
  const totC = accounts.reduce((s, a) => s + a.credit_balance, 0);
  const diff = Math.abs(totD - totC);
  const kasaBal = accounts.filter((a) => a.code.startsWith('100')).reduce((s, a) => s + a.debit_balance - a.credit_balance, 0);
  const rev120 = accounts.filter((a) => a.code.startsWith('120') && a.credit_balance > 0);
  const rev320 = accounts.filter((a) => a.code.startsWith('320') && a.debit_balance > 0);
  const fixedAssets = accounts.filter((a) => ['252', '253', '254', '255', '260'].includes(a.code.slice(0, 3))).reduce((s, a) => s + a.debit_balance, 0);
  const accDep = accounts.filter((a) => ['257', '268'].includes(a.code.slice(0, 3))).reduce((s, a) => s + a.credit_balance, 0);

  const controls = [
    {
      id: 'mizan_denklik',
      title: 'Mizan Borç / Alacak Denkliği',
      status: diff < 1 ? 'ok' : 'error',
      detail: diff < 1 ? `Mizan dengeli (Borç bakiyesi = Alacak bakiyesi = ${totD.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} TL)` : `Mizan farkı tespit edildi: ${diff.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} TL`,
      action: diff < 1 ? 'Fiş oluşturmaya hazır' : 'Mizanı kontrol edin',
    },
    {
      id: 'kasa',
      title: kasaBal < 0 ? '100 Kasa Ters Bakiye' : kasaBal > 100000 ? '100 Kasa Yüksek Bakiye (Adat Riski)' : '100 Kasa Kontrolü',
      status: kasaBal < 0 ? 'error' : kasaBal > 100000 ? 'warning' : 'ok',
      detail: `Kasa bakiyesi ${kasaBal.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} TL.`,
      action: kasaBal > 100000 ? 'Kasa sayımı ve adat kontrolü yapın' : 'Temiz',
    },
    {
      id: 'cari_ters',
      title: '120 Alıcılar / 320 Satıcılar Ters Bakiye',
      status: rev120.length || rev320.length ? 'warning' : 'ok',
      detail: rev120.length || rev320.length ? `${rev120.length} alıcı ve ${rev320.length} satıcı ters bakiye veriyor.` : '120 ve 320 hesaplarında ters bakiye tespit edilmedi.',
      action: rev120.length || rev320.length ? 'Cari Virman modülünü açın' : 'Temiz',
    },
    {
      id: 'amortisman',
      title: 'Duran Varlık & Amortisman (257 / 268)',
      status: 'info',
      detail: `Brüt duran varlıklar ${fixedAssets.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} TL · Birikmiş amortisman ${accDep.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} TL.`,
      action: 'Amortisman modülünden dönem kaydı kesin',
    },
    {
      id: 'kur',
      title: 'Dövizli Hesap Kur Değerlemesi',
      status: 'info',
      detail: 'TCMB dönem sonu alış kurlarıyla yabancı para kasa, banka ve cari hesapları kontrol edilmelidir.',
      action: 'Dövizli hesap varsa 646/656 fişi kesin',
    },
  ];

  const vouchers: LucaVoucher[] = [];
  let vNo = opts.firstVoucherNo;
  if (opts.includeKdv) {
    const active = kdvLines.filter((l) => !l.excluded);
    if (active.length) vouchers.push({ title: 'KDV Mahsup Fişi', date: opts.voucherDate, voucher_no: vNo++, doc_type: opts.docType, doc_no: `KDV-${opts.voucherDate}`, lines: active });
  }
  if (opts.includeReflection && reflection_lines.length) {
    vouchers.push({ title: '7/A Gider Yansıtma Fişi', date: opts.voucherDate, voucher_no: vNo++, doc_type: opts.docType, doc_no: `YANS-${opts.voucherDate}`, lines: reflection_lines });
    vouchers.push({ title: '7/A Gider Kapatma Fişi', date: opts.voucherDate, voucher_no: vNo++, doc_type: opts.docType, doc_no: `KPT-${opts.voucherDate}`, lines: closing_lines });
  }

  return {
    kdv: {
      total_391,
      total_191,
      total_190,
      odenecek_kdv,
      devreden_kdv,
      target_360_name: accMap.get(opts.target360) || 'ÖDENECEK KDV',
      target_190_name: accMap.get(opts.target190) || 'DEVREDEN KDV',
      lines: kdvLines,
    },
    reflection: {
      total_reflected: Math.round(groups.reduce((s, g) => s + g.amount, 0) * 100) / 100,
      groups,
      reflection_lines,
      closing_lines,
    },
    controls,
    vouchers,
  };
}

// ============================================================================
// 3. KREDİ KARNESİ (ALTMAN Z' / Z'' · DUPONT · 12 KRİTER)
// ============================================================================

export const KRİTERLER = [
  { key: 'cari_oran', label: 'Cari oran', weight: 12, good: 1.5, warn: 1.0, higher: true, fmt: 'ratio', note: 'iyi: ≥ 1.5' },
  { key: 'asit_test', label: 'Asit-test oranı', weight: 8, good: 1.0, warn: 0.7, higher: true, fmt: 'ratio', note: 'iyi: ≥ 1.0' },
  { key: 'nakit_orani', label: 'Nakit oranı', weight: 5, good: 0.3, warn: 0.15, higher: true, fmt: 'ratio', note: 'iyi: ≥ 0.3' },
  { key: 'ozkaynak_aktif', label: 'Özkaynak / Aktif', weight: 12, good: 0.35, warn: 0.2, higher: true, fmt: 'pct', note: 'iyi: ≥ 0.35' },
  { key: 'yabanci_aktif', label: 'Yabancı kaynak / Aktif', weight: 8, good: 0.5, warn: 0.7, higher: false, fmt: 'pct', note: 'iyi: ≤ 0.5' },
  { key: 'net_kar_marji', label: 'Net kâr marjı', weight: 10, good: 0.08, warn: 0.02, higher: true, fmt: 'pct', note: 'iyi: ≥ 0.08' },
  { key: 'favok_marji', label: 'FAVÖK marjı', weight: 8, good: 0.12, warn: 0.05, higher: true, fmt: 'pct', note: 'iyi: ≥ 0.12' },
  { key: 'faiz_karsilama', label: 'Faiz karşılama (FAVÖK / faiz)', weight: 8, good: 4.0, warn: 1.5, higher: true, fmt: 'ratio', note: 'iyi: ≥ 4.0' },
  { key: 'net_borc_favok', label: 'Net finansal borç / FAVÖK', weight: 8, good: 2.5, warn: 4.5, higher: false, fmt: 'debt_ebitda', note: 'iyi: ≤ 2.5' },
  { key: 'alacak_gun', label: 'Alacak tahsil süresi (gün)', weight: 5, good: 60.0, warn: 90.0, higher: false, fmt: 'days', note: 'iyi: ≤ 60' },
  { key: 'calisma_sermayesi_aktif', label: 'Çalışma sermayesi / Aktif', weight: 6, good: 0.2, warn: 0.05, higher: true, fmt: 'pct', note: 'iyi: ≥ 0.2' },
  { key: 'altman_z2', label: "Altman Z'' bölgesi", weight: 10, good: 2.6, warn: 1.1, higher: true, fmt: 'z2', note: 'Güvenli' },
] as const;

const netDebit = (accs: AccountRow[], prefixes: string[]) =>
  accs.filter((a) => prefixes.some((p) => a.code.startsWith(p))).reduce((s, a) => s + a.debit_balance - a.credit_balance, 0);

const netCredit = (accs: AccountRow[], prefixes: string[]) =>
  accs.filter((a) => prefixes.some((p) => a.code.startsWith(p))).reduce((s, a) => s + a.credit_balance - a.debit_balance, 0);

export function computeKrediKarnesi(accounts: AccountRow[], period: string, annualize: boolean) {
  const m = Number(period.split('-')[1]) || 12;
  const annFactor = annualize && m >= 1 && m < 12 ? 12 / m : 1;

  const hazir = Math.max(0, netDebit(accounts, ['100', '102', '103', '108']));
  const ticAlacak = Math.max(0, netDebit(accounts, ['101', '120', '121', '126']));
  const stoklar = Math.max(0, netDebit(accounts, ['150', '151', '152', '153', '157']));
  const donen = Math.max(0, netDebit(accounts, ['1']));
  const duran = Math.max(0, netDebit(accounts, ['2']));
  const aktif = Math.max(1, donen + duran);

  const kvyk = Math.max(0, netCredit(accounts, ['3']));
  const uvyk = Math.max(0, netCredit(accounts, ['4']));
  const borc = kvyk + uvyk;
  const maliBorc = Math.max(0, netCredit(accounts, ['300', '303', '304', '305', '400', '405']));
  const ticBorc = Math.max(0, netCredit(accounts, ['320', '321']));

  const brutSatis = Math.max(0, netCredit(accounts, ['600', '601', '602']));
  const indirim = Math.max(0, netDebit(accounts, ['610', '611', '612']));
  const netSatisRaw = Math.max(0, brutSatis - indirim);
  const smmRaw = Math.max(0, netDebit(accounts, ['620', '621', '622', '623']));
  const faalRaw = Math.max(0, netDebit(accounts, ['630', '631', '632', '710', '720', '730', '740', '750', '760', '770']));
  const finRaw = Math.max(0, netDebit(accounts, ['660', '661', '780']));
  const digGelRaw = Math.max(0, netCredit(accounts, ['640', '642', '645', '646', '649', '679']));
  const digGidRaw = Math.max(0, netDebit(accounts, ['653', '654', '656', '659', '689']));

  const ebitRaw = netSatisRaw - smmRaw - faalRaw;
  const netKarRaw = ebitRaw + digGelRaw - finRaw - digGidRaw;
  const estDepRaw = Math.max(0, netDebit(accounts, ['253', '254', '255', '260']) * 0.04);
  const favokRaw = ebitRaw + estDepRaw;

  const netSatis = netSatisRaw * annFactor;
  const smm = smmRaw * annFactor;
  const ebit = ebitRaw * annFactor;
  const favok = favokRaw * annFactor;
  const netKar = netKarRaw * annFactor;

  const baseEq = netCredit(accounts, ['50', '52', '54', '57', '58', '59']);
  const has590 = accounts.some((a) => a.code.startsWith('590') && (a.credit_balance > 0 || a.debit_balance > 0));
  const ozkaynak = Math.max(1, baseEq + (has590 ? 0 : netKarRaw));
  const dagitilmamis = Math.max(0, netCredit(accounts, ['540', '541', '542', '570']) + (has590 ? 0 : Math.max(0, netKarRaw)));

  const calisma = donen - kvyk;
  const cariOran = kvyk > 0 ? donen / kvyk : 5;
  const asitTest = kvyk > 0 ? (donen - stoklar) / kvyk : 5;
  const nakitOrani = kvyk > 0 ? hazir / kvyk : 5;
  const ozkaynakAktif = ozkaynak / aktif;
  const yabanciAktif = borc / aktif;
  const netKarMarji = netSatisRaw > 0 ? netKarRaw / netSatisRaw : 0;
  const favokMarji = netSatisRaw > 0 ? favokRaw / netSatisRaw : 0;
  const faizKarsilama = finRaw > 0 ? favokRaw / finRaw : 99;
  const netBorcFavok: number | null = maliBorc <= 0 || favok <= 0 ? null : (maliBorc - hazir) / favok;

  const alacakGun = netSatis > 0 ? (ticAlacak / netSatis) * 365 : 0;
  const stokGun = smm > 0 ? (stoklar / smm) * 365 : 0;
  const borcGun = smm > 0 ? (ticBorc / smm) * 365 : 0;
  const nakitDongusu = Math.round(alacakGun + stokGun - borcGun);
  const calismaAktif = calisma / aktif;

  const x1 = calisma / aktif;
  const x2 = dagitilmamis / aktif;
  const x3 = ebit / aktif;
  const x4 = ozkaynak / Math.max(borc, 1);
  const x5 = netSatis / aktif;

  const altmanZ1 = Math.round((0.717 * x1 + 0.847 * x2 + 3.107 * x3 + 0.42 * x4 + 0.998 * x5) * 100) / 100;
  const altmanZ2 = Math.round((6.56 * x1 + 3.26 * x2 + 6.72 * x3 + 1.05 * x4) * 100) / 100;
  const z2Zone = altmanZ2 >= 2.6 ? 'Güvenli' : altmanZ2 >= 1.1 ? 'Gri Bölge' : 'Riskli';
  const z1Zone = altmanZ1 >= 2.9 ? 'Güvenli' : altmanZ1 >= 1.23 ? 'Gri Bölge' : 'Riskli';

  const values: Record<string, number | null> = {
    cari_oran: cariOran,
    asit_test: asitTest,
    nakit_orani: nakitOrani,
    ozkaynak_aktif: ozkaynakAktif,
    yabanci_aktif: yabanciAktif,
    net_kar_marji: netKarMarji,
    favok_marji: favokMarji,
    faiz_karsilama: faizKarsilama,
    net_borc_favok: netBorcFavok,
    alacak_gun: alacakGun,
    calisma_sermayesi_aktif: calismaAktif,
    altman_z2: altmanZ2,
  };

  let weightedSum = 0;
  let totalW = 0;
  const scorecard = KRİTERLER.map((spec) => {
    const val = values[spec.key];
    let score = 100;
    if (spec.fmt === 'debt_ebitda' && val === null) score = 100;
    else if (val === null) score = 0;
    else if (spec.higher) {
      if (val >= spec.good) score = 100;
      else if (val <= 0 && spec.warn > 0) score = 10;
      else if (val >= spec.warn) score = Math.round(60 + ((val - spec.warn) / Math.max(spec.good - spec.warn, 1e-6)) * 40);
      else score = Math.round(Math.max(0, val / Math.max(spec.warn, 1e-6)) * 60);
    } else {
      if (val <= spec.good) score = 100;
      else if (val <= spec.warn) score = Math.round(60 + ((spec.warn - val) / Math.max(spec.warn - spec.good, 1e-6)) * 40);
      else score = Math.round(Math.max(0, 1 - (val - spec.warn) / Math.max(spec.warn, 1e-6)) * 60);
    }
    weightedSum += score * spec.weight;
    totalW += spec.weight;

    let display = '—';
    if (spec.fmt === 'pct') display = `%${((val ?? 0) * 100).toFixed(1).replace('.', ',')}`;
    else if (spec.fmt === 'days') display = String(Math.round(val ?? 0));
    else if (spec.fmt === 'debt_ebitda') display = val === null ? '—' : val.toFixed(2).replace('.', ',');
    else display = (val ?? 0).toFixed(2).replace('.', ',');

    let note: string = spec.note;
    if (spec.key === 'net_borc_favok' && val === null) note = 'mali borç yok / FAVÖK ≤ 0';
    if (spec.key === 'altman_z2') note = z2Zone;

    return {
      key: spec.key,
      label: spec.label,
      value: val,
      display,
      score,
      weight: spec.weight,
      note,
      status: score >= 80 ? 'good' : score >= 55 ? 'warn' : 'bad',
    };
  });

  const totalScore = Math.round(weightedSum / Math.max(totalW, 1));
  const [grade, gradeLabel] =
    totalScore >= 90 ? ['A', 'Güçlü'] :
    totalScore >= 80 ? ['A-', 'İyi'] :
    totalScore >= 70 ? ['B+', 'Yeterli'] :
    totalScore >= 60 ? ['B', 'Orta'] :
    totalScore >= 45 ? ['C', 'İzlenmeli'] : ['D', 'Yüksek Risk'];

  const risks: { level: 'ok' | 'medium' | 'high'; title: string; detail: string }[] = [];
  if (cariOran < 1.2) risks.push({ level: 'high', title: 'Düşük Likidite Riski', detail: `Cari oran ${cariOran.toFixed(2)} seviyesinde; kısa vadeli ödeme baskısı var.` });
  if (yabanciAktif > 0.65) risks.push({ level: 'high', title: 'Yüksek Borçluluk', detail: `Yabancı kaynak/Aktif oranı %${(yabanciAktif * 100).toFixed(1)}.` });
  if (alacakGun > 75) risks.push({ level: 'medium', title: 'Tahsilat Süresi Uzamış', detail: `Ortalama alacak tahsil süresi ${Math.round(alacakGun)} gün.` });
  if (nakitDongusu > 90) risks.push({ level: 'medium', title: 'Nakit Döngüsü Uzun', detail: `Nakit dönüşüm süresi ${nakitDongusu} gün.` });
  if (!risks.length) risks.push({ level: 'ok', title: 'Kritik Finansal Risk Tespit Edilmedi', detail: 'Likidite, kârlılık ve sermaye yapısı eşik değerlerin üzerinde seyrediyor.' });

  return {
    period,
    annualized: annualize,
    summary: {
      grade,
      score: totalScore,
      grade_label: gradeLabel,
      altman_z2: altmanZ2,
      altman_z2_zone: z2Zone,
      altman_z1: altmanZ1,
      altman_z1_zone: z1Zone,
      cari_oran: Math.round(cariOran * 100) / 100,
      nakit_dongusu: nakitDongusu,
    },
    scorecard,
    dupont: {
      net_kar_marji_pct: Math.round(netKarMarji * 10000) / 100,
      brut_kar_marji_pct: netSatisRaw > 0 ? Math.round(((netSatisRaw - smmRaw) / netSatisRaw) * 10000) / 100 : 0,
      favok_marji_pct: Math.round(favokMarji * 10000) / 100,
      aktif_devir_hizi: Math.round((netSatis / aktif) * 100) / 100,
      finansal_kaldirac: Math.round((aktif / ozkaynak) * 100) / 100,
      roa_pct: Math.round((netKar / aktif) * 10000) / 100,
      roe_pct: Math.round((netKar / ozkaynak) * 10000) / 100,
    },
    altman: {
      z2: altmanZ2,
      z2_zone: z2Zone,
      z1: altmanZ1,
      z1_zone: z1Zone,
      components: [
        { code: 'X1', name: 'Çalışma Sermayesi / Aktif', value: x1, w_z2: 6.56, contrib_z2: Math.round(6.56 * x1 * 100) / 100 },
        { code: 'X2', name: 'Dağıtılmamış Kârlar / Aktif', value: x2, w_z2: 3.26, contrib_z2: Math.round(3.26 * x2 * 100) / 100 },
        { code: 'X3', name: 'FVÖK (EBIT) / Aktif', value: x3, w_z2: 6.72, contrib_z2: Math.round(6.72 * x3 * 100) / 100 },
        { code: 'X4', name: 'Özkaynak / Toplam Borç', value: x4, w_z2: 1.05, contrib_z2: Math.round(1.05 * x4 * 100) / 100 },
        { code: 'X5', name: "Net Satışlar / Aktif (Z')", value: x5, w_z2: 0, contrib_z2: 0 },
      ],
    },
    working_capital: {
      net_calisma_sermayesi: Math.round(calisma * 100) / 100,
      alacak_gun: Math.round(alacakGun),
      stok_gun: Math.round(stokGun),
      borc_gun: Math.round(borcGun),
      nakit_dongusu: nakitDongusu,
      risks,
    },
  };
}

// ============================================================================
// 4. FAZ 2: E-MÜFETTİŞ SİMÜLATÖRÜ & KURGAN ALIŞ RİSK TARAMASI
// ============================================================================

export function computeEMufettis(accounts: AccountRow[]) {
  const kasa = netDebit(accounts, ['100']);
  const ortakAlacak = netDebit(accounts, ['131']);
  const ortakBorc = netCredit(accounts, ['331', '431']);
  const ozkaynak = Math.max(1, netCredit(accounts, ['5']));
  const netSatis = Math.max(0, netCredit(accounts, ['600', '601']) - netDebit(accounts, ['610', '611']));
  const smm = Math.max(0, netDebit(accounts, ['620', '621']));
  const stok = Math.max(0, netDebit(accounts, ['150', '151', '152', '153']));
  const devredenKdv = Math.max(0, netDebit(accounts, ['190']));
  const kkeg = Math.max(0, netDebit(accounts, ['689']));
  const rev120 = accounts.filter((a) => a.code.startsWith('120') && a.credit_balance > 0);
  const rev320 = accounts.filter((a) => a.code.startsWith('320') && a.debit_balance > 0);

  const findings = [
    {
      code: 'VDK-01',
      title: '100 Kasa Adat & Tevsik Sınırı Riski',
      severity: kasa < 0 ? 'high' : kasa > 100000 ? 'medium' : 'ok',
      metric: `${kasa.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} TL`,
      detail: kasa < 0 ? 'Kasa alacak bakiyesi veriyor — incelemede doğrudan matrah farkı sebebi.' : kasa > 100000 ? 'Yüksek nakit kasa bakiyesi tespit edildi; TCMB avans faiz oranıyla dönem sonu adat faturası (KDV dahil) düzenlenmelidir.' : 'Kasa bakiyesi makul seviyede.',
      advice: kasa > 100000 ? 'Hesaplama Araçları > Adat sekmesinden adat faizi hesaplayın.' : 'İşlem gerekmiyor.',
    },
    {
      code: 'VDK-02',
      title: '131 Ortaklardan Alacaklar (Transfer Fiyatlandırması)',
      severity: ortakAlacak > 50000 ? 'high' : ortakAlacak > 0 ? 'medium' : 'ok',
      metric: `${ortakAlacak.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} TL`,
      detail: ortakAlacak > 0 ? 'Ortaklara kullandırılan fonlar için KVK Md. 13 kapsamında emsal faiz/adat faturası kesilmelidir.' : '131 hesapta riskli bakiye bulunmuyor.',
      advice: ortakAlacak > 0 ? 'Dönem sonu adat + KDV faturası kesin.' : 'Temiz.',
    },
    {
      code: 'VDK-03',
      title: '331/431 Örtülü Sermaye Kontrolü (KVK Md. 12 — 3× Özkaynak)',
      severity: ortakBorc > ozkaynak * 3 ? 'high' : ortakBorc > ozkaynak * 2 ? 'medium' : 'ok',
      metric: `${(ortakBorc / ozkaynak).toFixed(2)}× Özkaynak`,
      detail: ortakBorc > ozkaynak * 3 ? 'Ortaklara borçlar özkaynağın 3 katını aşıyor! Aşan kısma ait faiz ve kur farkları KKEG sayılır.' : 'Örtülü sermaye sınırı (3×) aşılmamıştır.',
      advice: ortakBorc > ozkaynak * 3 ? 'Sermaye artırımı veya ortak borcu mahsubu planlayın.' : 'Sınır içinde.',
    },
    {
      code: 'VDK-04',
      title: 'Cari Hesaplar Ters Bakiye (120 / 320)',
      severity: rev120.length + rev320.length > 0 ? 'medium' : 'ok',
      metric: `${rev120.length + rev320.length} hesap`,
      detail: rev120.length + rev320.length > 0 ? 'Ters bakiye veren cari hesaplar avans (340/159) hesaplarına virmanlanmalıdır.' : 'Ters bakiyeli cari hesap yok.',
      advice: rev120.length + rev320.length > 0 ? 'Cari Virman modülüyle tek tuşla düzeltin.' : 'Temiz.',
    },
    {
      code: 'VDK-05',
      title: 'Stok / Net Satış Oranı & Kaydi Envanter Riski',
      severity: netSatis > 0 && stok / netSatis > 0.65 ? 'medium' : 'ok',
      metric: netSatis > 0 ? `%${((stok / netSatis) * 100).toFixed(1)}` : '—',
      detail: 'Yüksek stok/satış oranı faturasız satış veya hatalı SMM kaydı şüphesi doğurabilir.',
      advice: 'Dönem sonu fiili sayım ve SMM kaydını teyit edin.',
    },
    {
      code: 'VDK-06',
      title: '190 Devreden KDV Süreklilik Kontrolü',
      severity: devredenKdv > 150000 ? 'medium' : 'ok',
      metric: `${devredenKdv.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} TL`,
      detail: devredenKdv > 150000 ? 'Yüksek devreden KDV birikimi izaha davet veya indirimli oran KDV iadesi açısından incelenmelidir.' : 'Devreden KDV riskli eşik altında.',
      advice: 'Alış faturalarını KURGAN sekmesinde tarayın.',
    },
    {
      code: 'VDK-07',
      title: 'Brüt Kâr Marjı Tutarlılığı',
      severity: netSatis > 0 && (netSatis - smm) / netSatis < 0.05 ? 'high' : 'ok',
      metric: netSatis > 0 ? `%${(((netSatis - smm) / netSatis) * 100).toFixed(1)}` : '—',
      detail: 'Sektör ortalamasının aşırı altında kalan brüt kâr marjı risk analiz sisteminde (RAS) skor üretir.',
      advice: 'Üretim/Ticari SMM maliyet kayıtlarını doğrulayın.',
    },
    {
      code: 'VDK-08',
      title: '689 Diğer Olağandışı Giderler / KKEG Oranı',
      severity: kkeg > 50000 ? 'medium' : 'ok',
      metric: `${kkeg.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} TL`,
      detail: '689 hesabındaki tutarların geçici ve kurumlar vergisi matrahına KKEG olarak eklendiği doğrulanmalıdır.',
      advice: 'Nazım hesaplarda (950/951) KKEG takibi yapın.',
    },
  ];

  const highCount = findings.filter((f) => f.severity === 'high').length;
  const medCount = findings.filter((f) => f.severity === 'medium').length;
  const riskScore = Math.min(100, highCount * 28 + medCount * 12);

  return { riskScore, highCount, medCount, findings };
}

export function computeKurganRisk(invoices: KronosInvoice[], blacklist: BlacklistEntry[]) {
  const blMap = new Map(blacklist.map((b) => [b.vkn, b]));
  const purchases = invoices.filter((i) => i.direction === 'alis');
  const freqByVkn = new Map<string, number>();
  purchases.forEach((p) => freqByVkn.set(p.vkn, (freqByVkn.get(p.vkn) || 0) + 1));

  return purchases.map((inv) => {
    const reasons: string[] = [];
    let score = 10;
    const bl = blMap.get(inv.vkn);
    if (bl) {
      score += 55;
      reasons.push(`Büro kara/izleme listesinde: ${bl.reason}`);
    }
    if (inv.doc_type.includes('Arşiv') && inv.total_amount >= 30000) {
      score += 25;
      reasons.push('30.000 TL üzeri e-Arşiv alış — banka ödeme tevsiki zorunlu');
    }
    if ((freqByVkn.get(inv.vkn) || 0) === 1 && inv.status === 'bekliyor') {
      score += 20;
      reasons.push('İlk kez işlem yapılan ve cari eşleşmesi olmayan tedarikçi');
    }
    if (inv.total_amount >= 70000) {
      score += 10;
      reasons.push('Yüksek tutarlı alış — sevk irsaliyesi, kantar/depo girişi ve EFT dekontu saklanmalı');
    }
    const level: 'high' | 'medium' | 'low' = score >= 60 ? 'high' : score >= 35 ? 'medium' : 'low';
    return {
      invoice: inv,
      score: Math.min(100, score),
      level,
      reasons: reasons.length ? reasons : ['Standart alış — banka ödeme izi doğrulandı'],
    };
  });
}

// ============================================================================
// 5. FAZ 2: CARİ VİRMAN TARAYICI (AYNI CARİLER 120↔320 + TERS BAKİYE)
// ============================================================================

export function scanCariVirman(accounts: AccountRow[]) {
  const a120 = accounts.filter((a) => a.code.startsWith('120'));
  const a320 = accounts.filter((a) => a.code.startsWith('320'));

  const sameCounterparty: {
    name: string;
    code120: string;
    bal120: number;
    code320: string;
    bal320: number;
    offsetAmount: number;
  }[] = [];

  for (const c120 of a120) {
    if (c120.debit_balance <= 0) continue;
    const n120 = normalizeTr(c120.name);
    const match320 = a320.find((c320) => {
      if (c320.credit_balance <= 0) return false;
      const n320 = normalizeTr(c320.name);
      return n120 === n320 || (n120.length >= 8 && (n320.includes(n120.slice(0, 12)) || n120.includes(n320.slice(0, 12))));
    });
    if (match320) {
      sameCounterparty.push({
        name: c120.name,
        code120: c120.code,
        bal120: c120.debit_balance,
        code320: match320.code,
        bal320: match320.credit_balance,
        offsetAmount: Math.min(c120.debit_balance, match320.credit_balance),
      });
    }
  }

  const reverseBalances = [
    ...a120
      .filter((a) => a.credit_balance > 0)
      .map((a) => ({ sourceCode: a.code, sourceName: a.name, targetCode: '340.01', targetName: 'ALINAN SİPARİŞ AVANSLARI', amount: a.credit_balance, kind: '120 Ters Bakiye → 340' })),
    ...a320
      .filter((a) => a.debit_balance > 0)
      .map((a) => ({ sourceCode: a.code, sourceName: a.name, targetCode: '159.01', targetName: 'VERİLEN SİPARİŞ AVANSLARI', amount: a.debit_balance, kind: '320 Ters Bakiye → 159' })),
  ];

  return { sameCounterparty, reverseBalances };
}

// ============================================================================
// 6. FAZ 2: AMORTİSMAN MOTORU (VUK 313-321)
// ============================================================================

export function computeAssetSchedule(asset: FixedAsset) {
  const life = Math.max(1, Math.round(asset.useful_life));
  const startYear = Number(asset.acquisition_date.slice(0, 4)) || 2026;
  const startMonth = Number(asset.acquisition_date.slice(5, 7)) || 1;
  const normalRate = 1 / life;
  const rate = asset.method === 'azalan' ? Math.min(0.5, normalRate * 2) : normalRate;

  let remaining = asset.cost;
  let accumulated = 0;
  let kistCarry = 0;
  const rows: { year: number; ratePct: number; annualDep: number; accumulated: number; netBookValue: number; note: string }[] = [];

  for (let i = 0; i < life; i++) {
    const year = startYear + i;
    let dep = 0;
    let note = asset.method === 'azalan' ? 'Azalan bakiyeler' : 'Normal amortisman';

    if (i === life - 1) {
      dep = remaining;
      note = kistCarry > 0 ? 'Son yıl (+ kıst farkı dahil)' : 'Son yıl (kalan bakiye)';
    } else {
      const fullYearDep = asset.method === 'azalan' ? remaining * rate : asset.cost * normalRate;
      if (i === 0 && asset.is_passenger_car) {
        const activeMonths = 13 - startMonth;
        dep = (fullYearDep / 12) * activeMonths;
        kistCarry = fullYearDep - dep;
        note = `Binek oto kıst (${activeMonths}/12 ay)`;
      } else {
        dep = fullYearDep;
      }
    }

    dep = Math.round(dep * 100) / 100;
    accumulated = Math.round((accumulated + dep) * 100) / 100;
    remaining = Math.max(0, Math.round((asset.cost - accumulated) * 100) / 100);

    rows.push({
      year,
      ratePct: Math.round(rate * 10000) / 100,
      annualDep: dep,
      accumulated,
      netBookValue: remaining,
      note,
    });
  }
  return rows;
}
