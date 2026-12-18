/** Reactive browser-persisted (localStorage) store replacing separate backend calls — zero connection errors. */
import React, { createContext, useContext, useEffect, useState } from 'react';
import { createInitialState } from './seed';
import type {
  AccountRow,
  AppState,
  BankTransaction,
  BlacklistEntry,
  BuroFee,
  Firm,
  FixedAsset,
  KronosInvoice,
} from './types';
import { autoMatchBankTransactions, matchInvoiceAccount } from '../engines/accounting';
import type { ParsedInvoiceInput } from '../engines/files';

const STORAGE_KEY = 'musavir_masasi_unified_v2';

function loadState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AppState>;
      const fallback = createInitialState();
      return { ...fallback, ...parsed };
    }
  } catch {
    // ignore corrupt storage
  }
  return createInitialState();
}

interface StoreContextValue {
  state: AppState;
  getFirmAccounts: (firmId: number, period: string) => AccountRow[];
  updateSettings: (patch: Partial<AppState['settings']>) => void;
  addFirm: (firm: Omit<Firm, 'id' | 'is_demo' | 'doc_expiries'>) => number;
  replaceMizan: (firmId: number, period: string, rows: AccountRow[]) => void;
  upsertAccount: (firmId: number, period: string, code: string, name: string, debit: number, credit: number) => void;
  importInvoices: (firmId: number, period: string, items: ParsedInvoiceInput[]) => number;
  simulateKronosFetch: (firmId: number, period: string) => number;
  assignInvoice: (invoiceId: number, suggestedAccount: string, counterAccount: string, learnRule: boolean) => void;
  processReadyInvoices: (firmId: number, period: string) => number;
  deleteLearnedRule: (ruleId: number) => void;
  importBankTransactions: (
    firmId: number,
    period: string,
    rows: { bank_name: string; bank_account_code: string; date: string; description: string; counterparty: string; amount: number }[]
  ) => number;
  rematchBankTransactions: (firmId: number, period: string) => void;
  assignBankTransaction: (txId: number, matchedAccount: string) => void;
  toggleBuroTracking: (firmId: number, period: string, field: 'docs_received' | 'entries_done' | 'kdv_filed' | 'muhs_filed' | 'accrual_sent') => void;
  setAllBuroTracking: (firmId: number, period: string, value: boolean) => void;
  updateBuroFee: (fee: BuroFee) => void;
  addMukellefRequest: (firmId: number, title: string, description: string, dueDate: string) => void;
  uploadMukellefDocument: (firmId: number, requestId: number | null, title: string, fileName: string, period: string) => void;
  sendMukellefMessage: (firmId: number, sender: 'office' | 'client', body: string) => void;
  addFixedAsset: (asset: Omit<FixedAsset, 'id'>) => void;
  deleteFixedAsset: (id: number) => void;
  addBlacklist: (entry: Omit<BlacklistEntry, 'id'>) => void;
  deleteBlacklist: (id: number) => void;
  importFullBackup: (jsonText: string) => void;
  resetDemoData: () => void;
}

const StoreContext = createContext<StoreContextValue | null>(null);

export const StoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<AppState>(() => loadState());

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore quota errors
    }
  }, [state]);

  const getFirmAccounts = (firmId: number, period: string): AccountRow[] => {
    const exact = state.accounts.filter((a) => a.firm_id === firmId && a.period === period);
    if (exact.length > 0) return exact.sort((a, b) => a.code.localeCompare(b.code));
    return state.accounts
      .filter((a) => a.firm_id === firmId)
      .sort((a, b) => a.code.localeCompare(b.code));
  };

  const updateSettings = (patch: Partial<AppState['settings']>) => {
    setState((s) => ({ ...s, settings: { ...s.settings, ...patch } }));
  };

  const addFirm = (firm: Omit<Firm, 'id' | 'is_demo' | 'doc_expiries'>): number => {
    const nextId = Math.max(0, ...state.firms.map((f) => f.id)) + 1;
    setState((s) => ({
      ...s,
      firms: [...s.firms, { ...firm, id: nextId, is_demo: false, doc_expiries: [] }],
      buroTracking: [
        ...s.buroTracking,
        { firm_id: nextId, period: '2026-09', docs_received: false, entries_done: false, kdv_filed: false, muhs_filed: false, accrual_sent: false, notes: '' },
      ],
      buroFees: [
        ...s.buroFees,
        { firm_id: nextId, period: '2026-09', amount: firm.monthly_fee, paid_amount: 0, status: 'odenmedi', paid_date: '', note: '' },
      ],
    }));
    return nextId;
  };

  const replaceMizan = (firmId: number, period: string, rows: AccountRow[]) => {
    setState((s) => ({
      ...s,
      accounts: [
        ...s.accounts.filter((a) => !(a.firm_id === firmId && a.period === period)),
        ...rows,
      ],
    }));
  };

  const upsertAccount = (firmId: number, period: string, code: string, name: string, debit: number, credit: number) => {
    const row: AccountRow = {
      firm_id: firmId,
      period,
      code: code.trim(),
      name: name.trim(),
      debit: Math.round(debit * 100) / 100,
      credit: Math.round(credit * 100) / 100,
      debit_balance: Math.max(0, Math.round((debit - credit) * 100) / 100),
      credit_balance: Math.max(0, Math.round((credit - debit) * 100) / 100),
      is_sub: code.includes('.'),
      source: 'manual',
    };
    setState((s) => ({
      ...s,
      accounts: [
        ...s.accounts.filter((a) => !(a.firm_id === firmId && a.period === period && a.code === row.code)),
        row,
      ],
    }));
  };

  const importInvoices = (firmId: number, period: string, items: ParsedInvoiceInput[]): number => {
    const accounts = getFirmAccounts(firmId, period);
    const rules = state.learnedRules.filter((r) => r.firm_id === firmId);
    const existingDocNos = new Set(state.invoices.filter((i) => i.firm_id === firmId).map((i) => i.doc_no));
    let nextId = Math.max(0, ...state.invoices.map((i) => i.id)) + 1;
    const toAdd: KronosInvoice[] = [];

    for (const item of items) {
      if (existingDocNos.has(item.doc_no)) continue;
      existingDocNos.add(item.doc_no);
      const m = matchInvoiceAccount(item.vkn, item.counterparty, item.doc_type, item.direction, rules, accounts);
      toAdd.push({
        id: nextId++,
        firm_id: firmId,
        period,
        ...item,
        suggested_account: m.account,
        suggested_account_name: m.accountName,
        counter_account: m.counter,
        status: m.status,
        match_reason: m.reason,
      });
    }

    if (toAdd.length > 0) {
      setState((s) => ({ ...s, invoices: [...toAdd, ...s.invoices] }));
    }
    return toAdd.length;
  };

  const simulateKronosFetch = (firmId: number, period: string): number => {
    const pCode = period.replace('-', '');
    const batch: ParsedInvoiceInput[] = [
      { date: `${period}-28`, doc_no: `KYK${pCode}0991`, vkn: '5410098214', counterparty: 'KAYA KERESTE LTD. ŞTİ.', doc_type: 'e-Fatura Alış', direction: 'alis', subtotal: 34000, vat_rate: 20, vat_amount: 6800, total_amount: 40800 },
      { date: `${period}-29`, doc_no: `OM${pCode}0899`, vkn: '7320145690', counterparty: 'ÖRNEK MÜŞTERİ A.Ş.', doc_type: 'e-Fatura Satış', direction: 'satis', subtotal: 78500, vat_rate: 20, vat_amount: 15700, total_amount: 94200 },
      { date: `${period}-30`, doc_no: `UTT${pCode}5120`, vkn: '8110023941', counterparty: 'SHELL TURCAS PETROL A.Ş. (UTTS)', doc_type: 'UTTS Akaryakıt', direction: 'alis', subtotal: 6200, vat_rate: 20, vat_amount: 1240, total_amount: 7440 },
    ];
    return importInvoices(firmId, period, batch);
  };

  const assignInvoice = (invoiceId: number, suggestedAccount: string, counterAccount: string, learnRule: boolean) => {
    setState((s) => {
      const inv = s.invoices.find((i) => i.id === invoiceId);
      if (!inv) return s;
      const acc = s.accounts.find((a) => a.firm_id === inv.firm_id && a.code === suggestedAccount);
      const accName = acc?.name || suggestedAccount;
      const counter = counterAccount || inv.counter_account || (inv.direction === 'satis' ? '120.01.001' : '320.01.014');

      const nextInvoices = s.invoices.map((i) =>
        i.id === invoiceId
          ? { ...i, suggested_account: suggestedAccount, suggested_account_name: accName, counter_account: counter, status: 'hazir' as const, match_reason: 'Manuel eşleştirildi & hafızaya alındı' }
          : i
      );

      let nextRules = s.learnedRules;
      if (learnRule && inv.vkn) {
        const existing = s.learnedRules.find((r) => r.firm_id === inv.firm_id && r.match_key === inv.vkn && r.direction === inv.direction);
        if (existing) {
          nextRules = s.learnedRules.map((r) =>
            r.id === existing.id
              ? { ...r, account_code: suggestedAccount, account_name: accName, counter_account: counter, usage_count: r.usage_count + 1 }
              : r
          );
        } else {
          const rid = Math.max(0, ...s.learnedRules.map((r) => r.id)) + 1;
          nextRules = [
            { id: rid, firm_id: inv.firm_id, match_key: inv.vkn, match_type: 'vkn', account_code: suggestedAccount, account_name: accName, counter_account: counter, direction: inv.direction, usage_count: 1 },
            ...s.learnedRules,
          ];
        }
      }
      return { ...s, invoices: nextInvoices, learnedRules: nextRules };
    });
  };

  const processReadyInvoices = (firmId: number, period: string): number => {
    const count = state.invoices.filter((i) => i.firm_id === firmId && i.period === period && i.status === 'hazir').length;
    setState((s) => ({
      ...s,
      invoices: s.invoices.map((i) =>
        i.firm_id === firmId && i.period === period && i.status === 'hazir'
          ? { ...i, status: 'kaydedildi', match_reason: 'Tek tuşla fişlendi · Luca aktarıma hazır' }
          : i
      ),
    }));
    return count;
  };

  const deleteLearnedRule = (ruleId: number) => {
    setState((s) => ({ ...s, learnedRules: s.learnedRules.filter((r) => r.id !== ruleId) }));
  };

  const importBankTransactions = (
    firmId: number,
    period: string,
    rows: { bank_name: string; bank_account_code: string; date: string; description: string; counterparty: string; amount: number }[]
  ): number => {
    setState((s) => {
      let nextId = Math.max(0, ...s.bankTransactions.map((b) => b.id)) + 1;
      const added: BankTransaction[] = rows.map((r) => ({
        id: nextId++,
        firm_id: firmId,
        period,
        ...r,
        matched_account: '',
        matched_account_name: '',
        match_status: 'unmatched',
        virman_pair_id: null,
        note: '',
      }));
      const others = s.bankTransactions.filter((b) => !(b.firm_id === firmId && b.period === period));
      const periodTxs = [...s.bankTransactions.filter((b) => b.firm_id === firmId && b.period === period), ...added];
      const accounts = s.accounts.filter((a) => a.firm_id === firmId);
      const matched = autoMatchBankTransactions(periodTxs, accounts);
      return { ...s, bankTransactions: [...others, ...matched] };
    });
    return rows.length;
  };

  const rematchBankTransactions = (firmId: number, period: string) => {
    setState((s) => {
      const others = s.bankTransactions.filter((b) => !(b.firm_id === firmId && b.period === period));
      const periodTxs = s.bankTransactions.filter((b) => b.firm_id === firmId && b.period === period);
      const accounts = s.accounts.filter((a) => a.firm_id === firmId);
      const matched = autoMatchBankTransactions(periodTxs, accounts);
      return { ...s, bankTransactions: [...others, ...matched] };
    });
  };

  const assignBankTransaction = (txId: number, matchedAccount: string) => {
    setState((s) => {
      const tx = s.bankTransactions.find((b) => b.id === txId);
      if (!tx) return s;
      const acc = s.accounts.find((a) => a.firm_id === tx.firm_id && a.code === matchedAccount);
      return {
        ...s,
        bankTransactions: s.bankTransactions.map((b) =>
          b.id === txId
            ? { ...b, matched_account: matchedAccount, matched_account_name: acc?.name || matchedAccount, match_status: 'matched', note: 'Kullanıcı tarafından eşleştirildi' }
            : b
        ),
      };
    });
  };

  const toggleBuroTracking = (
    firmId: number,
    period: string,
    field: 'docs_received' | 'entries_done' | 'kdv_filed' | 'muhs_filed' | 'accrual_sent'
  ) => {
    setState((s) => {
      const exists = s.buroTracking.find((t) => t.firm_id === firmId && t.period === period);
      if (exists) {
        return {
          ...s,
          buroTracking: s.buroTracking.map((t) =>
            t.firm_id === firmId && t.period === period ? { ...t, [field]: !t[field] } : t
          ),
        };
      }
      return {
        ...s,
        buroTracking: [
          ...s.buroTracking,
          { firm_id: firmId, period, docs_received: false, entries_done: false, kdv_filed: false, muhs_filed: false, accrual_sent: false, notes: '', [field]: true },
        ],
      };
    });
  };

  const setAllBuroTracking = (firmId: number, period: string, value: boolean) => {
    setState((s) => {
      const filtered = s.buroTracking.filter((t) => !(t.firm_id === firmId && t.period === period));
      return {
        ...s,
        buroTracking: [
          ...filtered,
          { firm_id: firmId, period, docs_received: value, entries_done: value, kdv_filed: value, muhs_filed: value, accrual_sent: value, notes: '' },
        ],
      };
    });
  };

  const updateBuroFee = (fee: BuroFee) => {
    setState((s) => ({
      ...s,
      buroFees: [
        ...s.buroFees.filter((f) => !(f.firm_id === fee.firm_id && f.period === fee.period)),
        fee,
      ],
    }));
  };

  const addMukellefRequest = (firmId: number, title: string, description: string, dueDate: string) => {
    const now = new Date();
    const ts = `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    setState((s) => {
      const id = Math.max(0, ...s.mukellefRequests.map((r) => r.id)) + 1;
      return {
        ...s,
        mukellefRequests: [
          { id, firm_id: firmId, title, description, due_date: dueDate, status: 'bekliyor', uploaded_file_name: '', uploaded_at: '', created_at: ts },
          ...s.mukellefRequests,
        ],
      };
    });
  };

  const uploadMukellefDocument = (firmId: number, requestId: number | null, title: string, fileName: string, period: string) => {
    const now = new Date();
    const ts = `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    setState((s) => {
      let nextReqs = s.mukellefRequests;
      if (requestId) {
        nextReqs = s.mukellefRequests.map((r) =>
          r.id === requestId ? { ...r, status: 'gonderildi' as const, uploaded_file_name: fileName, uploaded_at: ts } : r
        );
      } else {
        const id = Math.max(0, ...s.mukellefRequests.map((r) => r.id)) + 1;
        nextReqs = [
          { id, firm_id: firmId, title, description: 'Mükellef tarafından doğrudan gönderildi', due_date: '-', status: 'gonderildi', uploaded_file_name: fileName, uploaded_at: ts, created_at: ts },
          ...s.mukellefRequests,
        ];
      }
      // Auto-check docs_received on Büro Panosu!
      const exists = s.buroTracking.find((t) => t.firm_id === firmId && t.period === period);
      const nextTrack = exists
        ? s.buroTracking.map((t) => (t.firm_id === firmId && t.period === period ? { ...t, docs_received: true } : t))
        : [...s.buroTracking, { firm_id: firmId, period, docs_received: true, entries_done: false, kdv_filed: false, muhs_filed: false, accrual_sent: false, notes: '' }];

      return { ...s, mukellefRequests: nextReqs, buroTracking: nextTrack };
    });
  };

  const sendMukellefMessage = (firmId: number, sender: 'office' | 'client', body: string) => {
    const now = new Date();
    const ts = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    setState((s) => {
      const id = Math.max(0, ...s.mukellefMessages.map((m) => m.id)) + 1;
      return {
        ...s,
        mukellefMessages: [...s.mukellefMessages, { id, firm_id: firmId, sender, body: body.trim(), sent_at: ts, seen: true }],
      };
    });
  };

  const addFixedAsset = (asset: Omit<FixedAsset, 'id'>) => {
    setState((s) => ({
      ...s,
      fixedAssets: [...s.fixedAssets, { ...asset, id: Math.max(0, ...s.fixedAssets.map((a) => a.id)) + 1 }],
    }));
  };

  const deleteFixedAsset = (id: number) => {
    setState((s) => ({ ...s, fixedAssets: s.fixedAssets.filter((a) => a.id !== id) }));
  };

  const addBlacklist = (entry: Omit<BlacklistEntry, 'id'>) => {
    setState((s) => ({
      ...s,
      blacklist: [{ ...entry, id: Math.max(0, ...s.blacklist.map((b) => b.id)) + 1 }, ...s.blacklist],
    }));
  };

  const deleteBlacklist = (id: number) => {
    setState((s) => ({ ...s, blacklist: s.blacklist.filter((b) => b.id !== id) }));
  };

  const importFullBackup = (jsonText: string) => {
    const parsed = JSON.parse(jsonText) as Partial<AppState>;
    if (!parsed.firms || !Array.isArray(parsed.firms)) {
      throw new Error('Geçersiz buro.json yedek dosyası.');
    }
    const base = createInitialState();
    setState({ ...base, ...parsed });
  };

  const resetDemoData = () => {
    const fresh = createInitialState();
    setState(fresh);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
  };

  return (
    <StoreContext.Provider
      value={{
        state,
        getFirmAccounts,
        updateSettings,
        addFirm,
        replaceMizan,
        upsertAccount,
        importInvoices,
        simulateKronosFetch,
        assignInvoice,
        processReadyInvoices,
        deleteLearnedRule,
        importBankTransactions,
        rematchBankTransactions,
        assignBankTransaction,
        toggleBuroTracking,
        setAllBuroTracking,
        updateBuroFee,
        addMukellefRequest,
        uploadMukellefDocument,
        sendMukellefMessage,
        addFixedAsset,
        deleteFixedAsset,
        addBlacklist,
        deleteBlacklist,
        importFullBackup,
        resetDemoData,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
};

export function useAppStore(): StoreContextValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useAppStore must be used inside StoreProvider');
  return ctx;
}
