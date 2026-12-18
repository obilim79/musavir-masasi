/** Typed API client and Turkish currency/date formatters for Müşavir Masası. */

export interface Firm {
  id: number;
  name: string;
  short_name: string;
  vkn: string;
  tax_office: string;
  firm_type: string;
  sector: string;
  phone: string;
  email: string;
  address: string;
  is_demo: number;
  responsibilities: string[];
  monthly_fee: number;
  doc_expiries: { label: string; expiry: string }[];
  account_count?: number;
  sub_account_count?: number;
}

export interface AccountRow {
  id: number;
  firm_id: number;
  period: string;
  code: string;
  name: string;
  debit: number;
  credit: number;
  debit_balance: number;
  credit_balance: number;
  is_sub: number;
  source: string;
}

export interface BootstrapResponse {
  settings: Record<string, string>;
  firms: Firm[];
}

export function fmtTL(value: number, showSuffix = false): string {
  const num = Number.isFinite(value) ? value : 0;
  const formatted = num.toLocaleString('tr-TR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return showSuffix ? `${formatted} TL` : formatted;
}

export async function apiJson<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: options?.body instanceof FormData ? undefined : { 'Content-Type': 'application/json' },
    ...options,
  });
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const err = await res.json();
      if (err?.detail) detail = String(err.detail);
    } catch {
      // ignore
    }
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

export async function downloadFile(url: string, filename: string, options?: RequestInit): Promise<void> {
  const res = await fetch(url, {
    headers: options?.body ? { 'Content-Type': 'application/json' } : undefined,
    ...options,
  });
  if (!res.ok) {
    throw new Error(`Dosya indirilemedi (HTTP ${res.status})`);
  }
  const blob = await res.blob();
  const objUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(objUrl);
}
