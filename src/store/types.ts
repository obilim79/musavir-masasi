/** Core TypeScript domain types for Müşavir Masası (Unified Single-Project Faz 1 + Faz 2). */

export interface Firm {
  id: number;
  name: string;
  short_name: string;
  vkn: string;
  tax_office: string;
  firm_type: 'LTD' | 'AS' | 'SAHIS' | 'BASIT_USUL';
  sector: string;
  phone: string;
  email: string;
  address: string;
  is_demo: boolean;
  responsibilities: string[];
  monthly_fee: number;
  doc_expiries: { label: string; expiry: string }[];
}

export interface AccountRow {
  firm_id: number;
  period: string;
  code: string;
  name: string;
  debit: number;
  credit: number;
  debit_balance: number;
  credit_balance: number;
  is_sub: boolean;
  source: 'demo' | 'upload' | 'manual';
}

export interface KronosInvoice {
  id: number;
  firm_id: number;
  period: string;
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
  suggested_account: string;
  suggested_account_name: string;
  counter_account: string;
  status: 'bekliyor' | 'hazir' | 'kaydedildi' | 'atlandi' | 'hata';
  match_reason: string;
}

export interface LearnedRule {
  id: number;
  firm_id: number;
  match_key: string;
  match_type: 'vkn' | 'keyword';
  account_code: string;
  account_name: string;
  counter_account: string;
  direction: 'alis' | 'satis';
  usage_count: number;
}

export interface BankTransaction {
  id: number;
  firm_id: number;
  period: string;
  bank_name: string;
  bank_account_code: string;
  date: string;
  description: string;
  counterparty: string;
  amount: number;
  matched_account: string;
  matched_account_name: string;
  match_status: 'matched' | 'virman' | 'unmatched' | 'saved';
  virman_pair_id: number | null;
  note: string;
}

export interface BuroTracking {
  firm_id: number;
  period: string;
  docs_received: boolean;
  entries_done: boolean;
  kdv_filed: boolean;
  muhs_filed: boolean;
  accrual_sent: boolean;
  notes: string;
}

export interface BuroFee {
  firm_id: number;
  period: string;
  amount: number;
  paid_amount: number;
  status: 'odenmedi' | 'kismi' | 'odendi';
  paid_date: string;
  note: string;
}

export interface MukellefRequest {
  id: number;
  firm_id: number;
  title: string;
  description: string;
  due_date: string;
  status: 'bekliyor' | 'gonderildi' | 'onaylandi';
  uploaded_file_name: string;
  uploaded_at: string;
  created_at: string;
}

export interface MukellefSummary {
  id: number;
  firm_id: number;
  period_label: string;
  due_date: string;
  created_at: string;
  note: string;
  groups: {
    group: string;
    items: { title: string; due: string; amount: number }[];
  }[];
}

export interface MukellefMessage {
  id: number;
  firm_id: number;
  sender: 'office' | 'client';
  body: string;
  sent_at: string;
  seen: boolean;
}

export interface FixedAsset {
  id: number;
  firm_id: number;
  account_code: string;
  acc_dep_code: string;
  expense_code: string;
  name: string;
  acquisition_date: string;
  cost: number;
  useful_life: number;
  method: 'normal' | 'azalan';
  is_passenger_car: boolean;
}

export interface BlacklistEntry {
  id: number;
  vkn: string;
  name: string;
  reason: string;
}

export interface LucaVoucherLine {
  code: string;
  account_name: string;
  description: string;
  debit: number;
  credit: number;
  doc_no?: string;
}

export interface LucaVoucher {
  title?: string;
  date: string;
  voucher_no: number;
  doc_type: string;
  doc_no: string;
  lines: LucaVoucherLine[];
}

export interface AppSettings {
  office_name: string;
  advisor_name: string;
  version: string;
}

export interface AppState {
  settings: AppSettings;
  firms: Firm[];
  accounts: AccountRow[];
  invoices: KronosInvoice[];
  learnedRules: LearnedRule[];
  bankTransactions: BankTransaction[];
  buroTracking: BuroTracking[];
  buroFees: BuroFee[];
  mukellefRequests: MukellefRequest[];
  mukellefSummaries: MukellefSummary[];
  mukellefMessages: MukellefMessage[];
  fixedAssets: FixedAsset[];
  blacklist: BlacklistEntry[];
}
