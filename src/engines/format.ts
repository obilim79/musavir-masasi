/** Turkish number, currency, string normalization, and VKN/TCKN checksum utilities. */

export function fmtTL(value: number, showSuffix = false): string {
  const num = Number.isFinite(value) ? value : 0;
  const formatted = num.toLocaleString('tr-TR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return showSuffix ? `${formatted} TL` : formatted;
}

export function parseTrNumber(value: unknown): number {
  if (value === null || value === undefined) return 0;
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  let s = String(value)
    .trim()
    .replace(/TL|₺|\s/g, '');
  if (!s || s === '-' || s === '—') return 0;
  if (s.includes(',') && s.includes('.')) {
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      s = s.replace(/,/g, '');
    }
  } else if (s.includes(',')) {
    const parts = s.split(',');
    if (parts[parts.length - 1].length <= 2) {
      s = s.replace(',', '.');
    } else {
      s = s.replace(/,/g, '');
    }
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

export function normalizeTr(text: string): string {
  const map: Record<string, string> = {
    İ: 'I',
    I: 'I',
    Ğ: 'G',
    Ü: 'U',
    Ş: 'S',
    Ö: 'O',
    Ç: 'C',
    ı: 'I',
    i: 'I',
    ğ: 'G',
    ü: 'U',
    ş: 'S',
    ö: 'O',
    ç: 'C',
  };
  return text
    .split('')
    .map((c) => map[c] ?? c.toUpperCase())
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
}

export function asciiTr(text: string): string {
  const map: Record<string, string> = {
    İ: 'I',
    ı: 'i',
    Ğ: 'G',
    ğ: 'g',
    Ü: 'U',
    ü: 'u',
    Ş: 'S',
    ş: 's',
    Ö: 'O',
    ö: 'o',
    Ç: 'C',
    ç: 'c',
    '₺': 'TL',
    '⇄': '<->',
    '→': '->',
    '−': '-',
    '–': '-',
    '—': '-',
  };
  return text.replace(/[İıĞğÜüŞşÖöÇç₺⇄→−–—]/g, (ch) => map[ch] ?? ch);
}

export function validateVknTckn(raw: string): {
  digits: string;
  kind: string;
  valid: boolean;
} {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10) {
    let sum = 0;
    for (let i = 0; i < 9; i++) {
      const d = Number(digits[i]);
      const v1 = (d + 10 - (i + 1)) % 10;
      let v2 = (v1 * Math.pow(2, 10 - (i + 1))) % 9;
      if (v1 !== 0 && v2 === 0) v2 = 9;
      sum += v2;
    }
    const check = (10 - (sum % 10)) % 10;
    return { digits, kind: 'VKN (Vergi Kimlik No)', valid: check === Number(digits[9]) };
  }
  if (digits.length === 11 && digits[0] !== '0') {
    const nums = digits.split('').map(Number);
    const oddSum = nums[0] + nums[2] + nums[4] + nums[6] + nums[8];
    const evenSum = nums[1] + nums[3] + nums[5] + nums[7];
    const d10 = ((oddSum * 7 - evenSum) % 10 + 10) % 10;
    const d11 = nums.slice(0, 10).reduce((a, b) => a + b, 0) % 10;
    return {
      digits,
      kind: 'TCKN (T.C. Kimlik No)',
      valid: d10 === nums[9] && d11 === nums[10],
    };
  }
  return { digits, kind: 'Arama', valid: false };
}

export function nextMonthLabel(period: string): string {
  const months = [
    'Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran',
    'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık',
  ];
  const m = Number(period.split('-')[1]);
  if (m >= 1 && m <= 12) return months[m % 12];
  return 'Ekim';
}
