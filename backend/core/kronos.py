"""Kronos Accounting Agent: Invoice (UBL-TR XML/Excel/CSV) & Bank Statement Virman Engine."""
from __future__ import annotations

import csv
import io
import re
import xml.etree.ElementTree as ET
from datetime import datetime
from typing import Any

import openpyxl

from core.mizan import parse_tr_number


def _normalize_tr(text: str) -> str:
    tr_map = str.maketrans("İIĞÜŞÖÇıiğüşöç", "IIGUSOCiigusoc")
    return re.sub(r"\s+", " ", text.translate(tr_map).upper()).strip()


def match_invoice_account(
    vkn: str,
    counterparty: str,
    doc_type: str,
    direction: str,
    learned_rules: list[dict[str, Any]],
    accounts: list[dict[str, Any]],
) -> tuple[str, str, str, str, str]:
    """
    Match invoice to Tek Düzen expense/revenue & counter account.
    Returns: (suggested_account, suggested_account_name, counter_account, status, reason)
    """
    norm_cp = _normalize_tr(counterparty)
    norm_dt = _normalize_tr(doc_type)

    # 1. Learned rules by VKN
    for rule in learned_rules:
        if rule["direction"] == direction and rule["match_type"] == "vkn" and vkn and rule["match_key"] == vkn:
            return (
                rule["account_code"],
                rule["account_name"],
                rule["counter_account"],
                "hazir",
                f"Öğrenilen VKN eşleşmesi ({rule['usage_count']}x)",
            )

    # 2. Learned rules by keyword
    for rule in learned_rules:
        if rule["direction"] == direction and rule["match_type"] == "keyword":
            key = _normalize_tr(rule["match_key"])
            if key and (key in norm_cp or key in norm_dt):
                return (
                    rule["account_code"],
                    rule["account_name"],
                    rule["counter_account"],
                    "hazir",
                    f"Öğrenilen kural: '{rule['match_key']}'",
                )

    # 3. Chart of accounts counterparty fuzzy match (120 for satış, 320 for alış)
    prefix = "120" if direction == "satis" else "320"
    tokens = [t for t in norm_cp.split() if len(t) >= 4 and t not in ("LTD.", "STI.", "A.S.", "SAN.", "TIC.", "PAZ.")]
    matched_cari = None
    for acc in accounts:
        if acc["code"].startswith(prefix):
            acc_norm = _normalize_tr(acc["name"])
            if tokens and sum(1 for t in tokens if t in acc_norm) >= min(2, len(tokens)):
                matched_cari = acc
                break

    if matched_cari:
        if direction == "satis":
            rev_acc = next((a for a in accounts if a["code"].startswith("600")), None)
            code = rev_acc["code"] if rev_acc else "600.01.001"
            name = rev_acc["name"] if rev_acc else "YURTİÇİ SATIŞLAR"
            return code, name, matched_cari["code"], "hazir", "Cari ünvan eşleşmesi"
        else:
            exp_acc = next((a for a in accounts if a["code"].startswith("153") or a["code"].startswith("150")), None)
            code = exp_acc["code"] if exp_acc else "770.01.002"
            name = exp_acc["name"] if exp_acc else "GENEL YÖNETİM GİDERLERİ"
            return code, name, matched_cari["code"], "hazir", "Cari ünvan eşleşmesi"

    # 4. Special doc types
    if "UTTS" in norm_dt or "AKARYAKIT" in norm_cp or "OPET" in norm_cp or "SHELL" in norm_cp:
        return "760.01.001", "PAZARLAMA SATIŞ VE DAĞITIM GİDERLERİ", "320.01.022", "hazir", "UTTS Akaryakıt kuralı"
    if "SMM" in norm_dt:
        return "770.01.003", "GENEL YÖNETİM – MALİ MÜŞAVİRLİK & DANIŞMANLIK", "320.01.022", "hazir", "e-SMM kuralı"

    return "", "", "", "bekliyor", "Hesap bulunamadı — onay bekliyor"


def parse_ubl_invoice_xml(content: bytes, firm_vkn: str = "") -> list[dict[str, Any]]:
    """Parse standard Turkish GİB e-Fatura / e-Arşiv UBL-TR XML."""
    root = ET.fromstring(content)
    ns = {
        "cbc": "urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2",
        "cac": "urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2",
    }

    def txt(el: ET.Element | None, path: str) -> str:
        if el is None:
            return ""
        node = el.find(path, ns)
        return (node.text or "").strip() if node is not None else ""

    doc_no = txt(root, "cbc:ID") or "XML-BELGE"
    issue_date = txt(root, "cbc:IssueDate") or datetime.now().strftime("%Y-%m-%d")
    profile = txt(root, "cbc:ProfileID")

    sup = root.find("cac:AccountingSupplierParty/cac:Party", ns)
    cust = root.find("cac:AccountingCustomerParty/cac:Party", ns)

    sup_vkn = txt(sup, "cac:PartyIdentification/cbc:ID")
    sup_name = txt(sup, "cac:PartyName/cbc:Name") or txt(sup, "cac:Person/cbc:FirstName")
    cust_vkn = txt(cust, "cac:PartyIdentification/cbc:ID")
    cust_name = txt(cust, "cac:PartyName/cbc:Name") or txt(cust, "cac:Person/cbc:FirstName")

    direction = "satis" if (firm_vkn and sup_vkn == firm_vkn) else "alis"
    cp_vkn = cust_vkn if direction == "satis" else sup_vkn
    cp_name = (cust_name if direction == "satis" else sup_name) or "XML Cari"

    subtotal = parse_tr_number(txt(root, "cac:LegalMonetaryTotal/cbc:TaxExclusiveAmount"))
    total = parse_tr_number(txt(root, "cac:LegalMonetaryTotal/cbc:PayableAmount"))
    vat_amount = parse_tr_number(txt(root, "cac:TaxTotal/cbc:TaxAmount"))
    if total == 0 and subtotal > 0:
        total = round(subtotal + vat_amount, 2)
    vat_rate = round((vat_amount / subtotal * 100), 0) if subtotal > 0 else 20.0

    is_earsiv = "EARSIV" in profile.upper()
    doc_type = (
        ("e-Arşiv Satış" if is_earsiv else "e-Fatura Satış")
        if direction == "satis"
        else ("e-Arşiv Alış" if is_earsiv else "e-Fatura Alış")
    )

    return [
        {
            "date": issue_date,
            "doc_no": doc_no,
            "vkn": cp_vkn,
            "counterparty": cp_name,
            "doc_type": doc_type,
            "direction": direction,
            "subtotal": round(subtotal, 2),
            "vat_rate": vat_rate,
            "vat_amount": round(vat_amount, 2),
            "total_amount": round(total, 2),
        }
    ]


def parse_invoice_spreadsheet(filename: str, content: bytes) -> list[dict[str, Any]]:
    """Parse uploaded Excel or CSV invoice list."""
    rows: list[list[Any]] = []
    if filename.lower().endswith(".xlsx"):
        wb = openpyxl.load_workbook(io.BytesIO(content), data_only=True)
        rows = [list(r) for r in wb.active.iter_rows(values_only=True)]
    else:
        text = content.decode("utf-8-sig", errors="ignore")
        delim = ";" if text.count(";") > text.count(",") else ","
        rows = list(csv.reader(io.StringIO(text), delimiter=delim))

    if len(rows) < 2:
        return []

    parsed = []
    for r in rows[1:]:
        if not r or not any(r):
            continue
        date_val = str(r[0] or datetime.now().strftime("%Y-%m-%d"))[:10]
        doc_no = str(r[1] or "FAT-001").strip()
        vkn = str(r[2] or "").strip()
        cp = str(r[3] or "Cari Firma").strip()
        doc_type = str(r[4] or "e-Fatura Alış").strip()
        direction = "satis" if "sat" in doc_type.lower() else "alis"
        total = parse_tr_number(r[5] if len(r) > 5 else 0)
        vat_rate = parse_tr_number(r[6]) if len(r) > 6 and r[6] not in (None, "") else 20.0
        subtotal = round(total / (1.0 + vat_rate / 100.0), 2) if total > 0 else 0.0
        vat_amount = round(total - subtotal, 2)
        parsed.append(
            {
                "date": date_val,
                "doc_no": doc_no,
                "vkn": vkn,
                "counterparty": cp,
                "doc_type": doc_type,
                "direction": direction,
                "subtotal": subtotal,
                "vat_rate": vat_rate,
                "vat_amount": vat_amount,
                "total_amount": round(total, 2),
            }
        )
    return parsed


def parse_bank_statement_file(filename: str, content: bytes, bank_name: str, bank_account_code: str) -> list[dict[str, Any]]:
    """Parse uploaded Excel or CSV bank statement rows."""
    rows: list[list[Any]] = []
    if filename.lower().endswith(".xlsx"):
        wb = openpyxl.load_workbook(io.BytesIO(content), data_only=True)
        rows = [list(r) for r in wb.active.iter_rows(values_only=True)]
    else:
        text = content.decode("utf-8-sig", errors="ignore")
        delim = ";" if text.count(";") > text.count(",") else ","
        rows = list(csv.reader(io.StringIO(text), delimiter=delim))

    if len(rows) < 2:
        return []

    parsed = []
    for r in rows[1:]:
        if not r or not any(r):
            continue
        date_val = str(r[0] or datetime.now().strftime("%Y-%m-%d"))[:10]
        desc = str(r[1] or "").strip()
        if not desc:
            continue
        # Support either single signed amount col (r[2]) or separate Borç/Alacak cols (r[2], r[3])
        if len(r) >= 4 and r[3] not in (None, "", 0, "0"):
            out_amt = parse_tr_number(r[2])
            in_amt = parse_tr_number(r[3])
            amount = round(in_amt - out_amt, 2)
        else:
            amount = round(parse_tr_number(r[2] if len(r) > 2 else 0), 2)
        if amount == 0:
            continue
        parsed.append(
            {
                "bank_name": bank_name,
                "bank_account_code": bank_account_code,
                "date": date_val,
                "description": desc,
                "counterparty": desc.split("–")[-1].strip() if "–" in desc else desc[:40],
                "amount": amount,
            }
        )
    return parsed


def auto_match_bank_transactions(
    txs: list[dict[str, Any]],
    accounts: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """
    Run inter-account virman matching (102.01 ⇄ 102.02) and counterparty/expense matching
    across all bank transactions for a firm/period.
    """
    acc_map = {a["code"]: a["name"] for a in accounts}
    by_id = {t["id"]: dict(t) for t in txs}
    ids = list(by_id.keys())

    # 1. Detect inter-account virmans: opposite equal amounts on different 102.* accounts within ±2 days
    used_virman: set[int] = set()
    for i in range(len(ids)):
        t1 = by_id[ids[i]]
        if t1["id"] in used_virman or t1["match_status"] == "saved":
            continue
        for j in range(i + 1, len(ids)):
            t2 = by_id[ids[j]]
            if t2["id"] in used_virman or t2["match_status"] == "saved":
                continue
            if t1["bank_account_code"] == t2["bank_account_code"]:
                continue
            if abs(t1["amount"] + t2["amount"]) < 0.01:
                try:
                    d1 = datetime.strptime(t1["date"][:10], "%Y-%m-%d")
                    d2 = datetime.strptime(t2["date"][:10], "%Y-%m-%d")
                    day_diff = abs((d1 - d2).days)
                except ValueError:
                    day_diff = 0
                if day_diff <= 2:
                    used_virman.add(t1["id"])
                    used_virman.add(t2["id"])
                    t1["match_status"] = "virman"
                    t1["virman_pair_id"] = t2["id"]
                    t1["matched_account"] = t2["bank_account_code"]
                    t1["matched_account_name"] = acc_map.get(t2["bank_account_code"], t2["bank_name"])
                    t1["note"] = "Karşılığı diğer ekstrede bulundu · tek fişe bağlandı"

                    t2["match_status"] = "virman"
                    t2["virman_pair_id"] = t1["id"]
                    t2["matched_account"] = t1["bank_account_code"]
                    t2["matched_account_name"] = acc_map.get(t1["bank_account_code"], t1["bank_name"])
                    t2["note"] = "Karşılığı diğer ekstrede bulundu · tek fişe bağlandı"
                    break

    # 2. Match remaining unmatched rows against Tek Düzen accounts
    for tid in ids:
        t = by_id[tid]
        if t["match_status"] in ("virman", "matched", "saved") and t["matched_account"]:
            continue
        desc_norm = _normalize_tr(t["description"])
        if any(k in desc_norm for k in ("KOMISYON", "ISLETIM UCRETI", "EFT UCRETI", "HAVALE UCRETI", "BSMV")):
            t["matched_account"] = "780.01.001"
            t["matched_account_name"] = acc_map.get("780.01.001", "BANKA KOMİSYON VE İŞLETİM GİDERLERİ")
            t["match_status"] = "matched"
            t["note"] = "Komisyon kuralı eşleşti"
            continue
        if "SGK" in desc_norm or "PRIM" in desc_norm:
            t["matched_account"] = "361.01.001"
            t["matched_account_name"] = acc_map.get("361.01.001", "ÖDENECEK SGK PRİMLERİ")
            t["match_status"] = "matched"
            t["note"] = "SGK ödeme kuralı"
            continue
        if "VERGI" in desc_norm or "KDV" in desc_norm or "MUHTASAR" in desc_norm:
            t["matched_account"] = "360.01"
            t["matched_account_name"] = acc_map.get("360.01", "ÖDENECEK VERGİ VE FONLAR")
            t["match_status"] = "matched"
            t["note"] = "Vergi ödeme kuralı"
            continue

        # Fuzzy match 120 (incoming) or 320 (outgoing)
        target_prefix = "120" if t["amount"] > 0 else "320"
        found = None
        for acc in accounts:
            if acc["code"].startswith(target_prefix):
                acc_tokens = [w for w in _normalize_tr(acc["name"]).split() if len(w) >= 4 and w not in ("LTD.", "STI.", "A.S.", "SAN.")]
                if acc_tokens and sum(1 for w in acc_tokens if w in desc_norm) >= min(2, len(acc_tokens)):
                    found = acc
                    break
        if found:
            t["matched_account"] = found["code"]
            t["matched_account_name"] = found["name"]
            t["match_status"] = "matched"
            t["note"] = "Cari ünvan eşleşti"
        else:
            t["match_status"] = "unmatched"
            t["note"] = "Hesap bulunamadı — seçiminiz bekleniyor"

    return list(by_id.values())


def invoices_to_luca_vouchers(invoices: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Convert ready/saved invoices into balanced Luca journal vouchers."""
    vouchers = []
    for idx, inv in enumerate(invoices, start=1):
        if not inv.get("suggested_account"):
            continue
        direction = inv["direction"]
        sub = round(float(inv["subtotal"]), 2)
        vat = round(float(inv["vat_amount"]), 2)
        tot = round(float(inv["total_amount"]), 2)
        acc = inv["suggested_account"]
        acc_name = inv.get("suggested_account_name", "")
        counter = inv.get("counter_account") or ("120.01.001" if direction == "satis" else "320.01.014")
        desc = f"{inv['doc_type']} · {inv['doc_no']} · {inv['counterparty']}"

        if direction == "alis":
            lines = [
                {"code": acc, "account_name": acc_name, "description": desc, "debit": sub, "credit": 0.0},
                {"code": "191.01.001", "account_name": f"İNDİRİLECEK KDV %{int(inv.get('vat_rate', 20))}", "description": desc, "debit": vat, "credit": 0.0},
                {"code": counter, "account_name": inv["counterparty"], "description": desc, "debit": 0.0, "credit": tot},
            ]
        else:
            lines = [
                {"code": counter, "account_name": inv["counterparty"], "description": desc, "debit": tot, "credit": 0.0},
                {"code": acc, "account_name": acc_name, "description": desc, "debit": 0.0, "credit": sub},
                {"code": "391.01.001", "account_name": f"HESAPLANAN KDV %{int(inv.get('vat_rate', 20))}", "description": desc, "debit": 0.0, "credit": vat},
            ]
        vouchers.append(
            {
                "date": inv["date"],
                "voucher_no": idx,
                "doc_type": "FT",
                "doc_no": inv["doc_no"],
                "lines": [l for l in lines if l["debit"] > 0 or l["credit"] > 0],
            }
        )
    return vouchers


def bank_txs_to_luca_vouchers(txs: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Convert matched & virman bank rows into deduplicated balanced Luca vouchers."""
    vouchers = []
    seen_virman_pairs: set[tuple[int, int]] = set()
    v_no = 1
    for t in txs:
        if not t.get("matched_account"):
            continue
        if t["match_status"] == "virman" and t.get("virman_pair_id"):
            pair_key = tuple(sorted((t["id"], t["virman_pair_id"])))
            if pair_key in seen_virman_pairs:
                continue
            seen_virman_pairs.add(pair_key)

        amt = round(abs(float(t["amount"])), 2)
        bank_code = t["bank_account_code"]
        other_code = t["matched_account"]
        other_name = t.get("matched_account_name", "")
        desc = f"{t['bank_name']} · {t['description']}"

        if t["amount"] > 0:
            lines = [
                {"code": bank_code, "account_name": t["bank_name"], "description": desc, "debit": amt, "credit": 0.0},
                {"code": other_code, "account_name": other_name, "description": desc, "debit": 0.0, "credit": amt},
            ]
        else:
            lines = [
                {"code": other_code, "account_name": other_name, "description": desc, "debit": amt, "credit": 0.0},
                {"code": bank_code, "account_name": t["bank_name"], "description": desc, "debit": 0.0, "credit": amt},
            ]
        vouchers.append(
            {
                "date": t["date"],
                "voucher_no": v_no,
                "doc_type": "BN",
                "doc_no": f"BNK-{t['id']}",
                "lines": lines,
            }
        )
        v_no += 1
    return vouchers
