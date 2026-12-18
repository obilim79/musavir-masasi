"""FastAPI backend for Müşavir Masası (Phase 1 — Full-Stack Web Application)."""
from __future__ import annotations

import json
import os
import re
from datetime import datetime
from pathlib import Path
from typing import Any

from fastapi import FastAPI, File, Form, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from pydantic import BaseModel

from core.donem_sonu import compute_donem_sonu, generate_donem_sonu_pdf
from core.kredi import build_kredi_excel, compute_kredi_karnesi
from core.kronos import (
    auto_match_bank_transactions,
    bank_txs_to_luca_vouchers,
    invoices_to_luca_vouchers,
    match_invoice_account,
    parse_bank_statement_file,
    parse_invoice_spreadsheet,
    parse_ubl_invoice_xml,
)
from core.mizan import build_luca_voucher_excel, parse_mizan_file
from database import DB_PATH, UPLOADS_DIR, db_session, init_db

app = FastAPI(
    title="Müşavir Masası API",
    version="1.9.14",
    description="Mali Müşavir Çalışma Masası — Faz 1 Çekirdek & Ana Modüller",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def _startup() -> None:
    init_db()


def _row_to_dict(row: Any) -> dict[str, Any]:
    return dict(row) if row is not None else {}


def _get_firm_accounts(conn: Any, firm_id: int, period: str) -> list[dict[str, Any]]:
    rows = conn.execute(
        "SELECT * FROM accounts WHERE firm_id = ? AND period = ? ORDER BY code ASC",
        (firm_id, period),
    ).fetchall()
    if not rows:
        # Fallback to latest available period for that firm
        rows = conn.execute(
            "SELECT * FROM accounts WHERE firm_id = ? ORDER BY period DESC, code ASC",
            (firm_id,),
        ).fetchall()
    return [dict(r) for r in rows]


def _next_month_label(period: str) -> str:
    months_tr = [
        "Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran",
        "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık",
    ]
    try:
        _, m = period.split("-")
        idx = int(m) % 12
        return months_tr[idx]
    except Exception:
        return "Ekim"


# ============================================================================
# HEALTH, SETTINGS & VKN/TCKN LOOKUP
# ============================================================================


@app.get("/api/health")
def health() -> dict[str, Any]:
    return {"status": "ok", "version": "v1.9.14", "db": str(DB_PATH)}


@app.get("/api/bootstrap")
def bootstrap() -> dict[str, Any]:
    with db_session() as conn:
        settings_rows = conn.execute("SELECT key, value FROM app_settings").fetchall()
        settings = {r["key"]: r["value"] for r in settings_rows}
        firms = []
        for r in conn.execute("SELECT * FROM firms ORDER BY id ASC").fetchall():
            d = dict(r)
            d["responsibilities"] = json.loads(d.pop("responsibilities_json", "[]"))
            d["doc_expiries"] = json.loads(d.pop("doc_expiries_json", "[]"))
            acc_count = conn.execute(
                "SELECT COUNT(*) FROM accounts WHERE firm_id = ?", (d["id"],)
            ).fetchone()[0]
            sub_count = conn.execute(
                "SELECT COUNT(*) FROM accounts WHERE firm_id = ? AND is_sub = 1", (d["id"],)
            ).fetchone()[0]
            d["account_count"] = acc_count
            d["sub_account_count"] = sub_count
            firms.append(d)
    return {"settings": settings, "firms": firms}


class SettingUpdate(BaseModel):
    key: str
    value: str


@app.post("/api/settings")
def update_setting(payload: SettingUpdate) -> dict[str, Any]:
    with db_session() as conn:
        conn.execute(
            "INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)",
            (payload.key, payload.value),
        )
    return {"ok": True, "key": payload.key, "value": payload.value}


@app.get("/api/vkn-lookup")
def vkn_lookup(q: str = Query(..., min_length=1)) -> dict[str, Any]:
    """Validate Turkish VKN (10 digits) or TCKN (11 digits) and search local firm & counterparty DB."""
    digits = re.sub(r"\D", "", q)
    kind = "Bilinmiyor"
    valid_checksum = False

    if len(digits) == 10:
        kind = "VKN (Vergi Kimlik No)"
        # Standard Turkish VKN checksum
        s = 0
        for i in range(9):
            d = int(digits[i])
            v1 = (d + 10 - (i + 1)) % 10
            v2 = (v1 * (2 ** (10 - (i + 1)))) % 9
            if v1 != 0 and v2 == 0:
                v2 = 9
            s += v2
        check = (10 - (s % 10)) % 10
        valid_checksum = check == int(digits[9])
    elif len(digits) == 11 and digits[0] != "0":
        kind = "TCKN (T.C. Kimlik No)"
        nums = [int(c) for c in digits]
        d10 = ((sum(nums[0:9:2]) * 7) - sum(nums[1:8:2])) % 10
        d11 = sum(nums[:10]) % 10
        valid_checksum = d10 == nums[9] and d11 == nums[10]

    with db_session() as conn:
        like = f"%{q.strip()}%"
        firms = [
            dict(r)
            for r in conn.execute(
                "SELECT id, name, vkn, tax_office, sector FROM firms WHERE vkn LIKE ? OR name LIKE ? LIMIT 5",
                (like, like),
            ).fetchall()
        ]
        invs = [
            dict(r)
            for r in conn.execute(
                "SELECT DISTINCT vkn, counterparty, suggested_account FROM kronos_invoices WHERE vkn LIKE ? OR counterparty LIKE ? LIMIT 5",
                (like, like),
            ).fetchall()
        ]
    return {
        "query": q,
        "digits": digits,
        "kind": kind,
        "valid_checksum": valid_checksum,
        "matched_firms": firms,
        "matched_counterparties": invs,
    }


# ============================================================================
# FIRMS & ACCOUNTS (FİRMA MERKEZİ + MİZAN UPLOAD)
# ============================================================================


class FirmCreate(BaseModel):
    name: str
    short_name: str | None = None
    vkn: str = ""
    tax_office: str = ""
    firm_type: str = "LTD"
    sector: str = "Genel"
    phone: str = ""
    email: str = ""
    address: str = ""
    responsibilities: list[str] = ["KDV 1", "MuhSGK"]
    monthly_fee: float = 4000.0


@app.post("/api/firms")
def create_firm(payload: FirmCreate) -> dict[str, Any]:
    now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    short = payload.short_name or payload.name[:32]
    with db_session() as conn:
        cur = conn.execute(
            """
            INSERT INTO firms (
                name, short_name, vkn, tax_office, firm_type, sector,
                phone, email, address, is_demo, responsibilities_json,
                monthly_fee, doc_expiries_json, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, '[]', ?)
            """,
            (
                payload.name,
                short,
                payload.vkn,
                payload.tax_office,
                payload.firm_type,
                payload.sector,
                payload.phone,
                payload.email,
                payload.address,
                json.dumps(payload.responsibilities, ensure_ascii=False),
                payload.monthly_fee,
                now,
            ),
        )
        fid = cur.lastrowid
        # Ensure tracking and fee row for current period
        conn.execute(
            "INSERT OR IGNORE INTO buro_tracking (firm_id, period, updated_at) VALUES (?, '2026-09', ?)",
            (fid, now),
        )
        conn.execute(
            "INSERT OR IGNORE INTO buro_fees (firm_id, period, amount, paid_amount, status) VALUES (?, '2026-09', ?, 0, 'odenmedi')",
            (fid, payload.monthly_fee),
        )
    return {"id": fid, "ok": True}


@app.put("/api/firms/{firm_id}")
def update_firm(firm_id: int, payload: FirmCreate) -> dict[str, Any]:
    with db_session() as conn:
        conn.execute(
            """
            UPDATE firms
            SET name=?, short_name=?, vkn=?, tax_office=?, firm_type=?, sector=?,
                phone=?, email=?, address=?, responsibilities_json=?, monthly_fee=?
            WHERE id=?
            """,
            (
                payload.name,
                payload.short_name or payload.name[:32],
                payload.vkn,
                payload.tax_office,
                payload.firm_type,
                payload.sector,
                payload.phone,
                payload.email,
                payload.address,
                json.dumps(payload.responsibilities, ensure_ascii=False),
                payload.monthly_fee,
                firm_id,
            ),
        )
    return {"ok": True}


@app.delete("/api/firms/{firm_id}")
def delete_firm(firm_id: int) -> dict[str, Any]:
    with db_session() as conn:
        count = conn.execute("SELECT COUNT(*) FROM firms").fetchone()[0]
        if count <= 1:
            raise HTTPException(status_code=400, detail="Sistemde en az bir firma kalmalıdır.")
        conn.execute("DELETE FROM firms WHERE id = ?", (firm_id,))
    return {"ok": True}


@app.get("/api/firms/{firm_id}/accounts")
def list_accounts(firm_id: int, period: str = "2026-09") -> dict[str, Any]:
    with db_session() as conn:
        accounts = _get_firm_accounts(conn, firm_id, period)
    tot_debit = round(sum(a["debit"] for a in accounts), 2)
    tot_credit = round(sum(a["credit"] for a in accounts), 2)
    tot_dbal = round(sum(a["debit_balance"] for a in accounts), 2)
    tot_cbal = round(sum(a["credit_balance"] for a in accounts), 2)
    return {
        "firm_id": firm_id,
        "period": period,
        "count": len(accounts),
        "sub_count": sum(1 for a in accounts if a["is_sub"]),
        "totals": {
            "debit": tot_debit,
            "credit": tot_credit,
            "debit_balance": tot_dbal,
            "credit_balance": tot_cbal,
        },
        "accounts": accounts,
    }


class AccountUpsert(BaseModel):
    code: str
    name: str
    debit: float = 0.0
    credit: float = 0.0
    period: str = "2026-09"


@app.post("/api/firms/{firm_id}/accounts")
def upsert_account(firm_id: int, payload: AccountUpsert) -> dict[str, Any]:
    dbal = max(0.0, round(payload.debit - payload.credit, 2))
    cbal = max(0.0, round(payload.credit - payload.debit, 2))
    is_sub = 1 if "." in payload.code else 0
    with db_session() as conn:
        conn.execute(
            """
            INSERT INTO accounts (
                firm_id, period, code, name, debit, credit,
                debit_balance, credit_balance, is_sub, source
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'manual')
            ON CONFLICT(firm_id, period, code) DO UPDATE SET
                name=excluded.name,
                debit=excluded.debit,
                credit=excluded.credit,
                debit_balance=excluded.debit_balance,
                credit_balance=excluded.credit_balance,
                is_sub=excluded.is_sub,
                source='manual'
            """,
            (
                firm_id,
                payload.period,
                payload.code.strip(),
                payload.name.strip(),
                round(payload.debit, 2),
                round(payload.credit, 2),
                dbal,
                cbal,
                is_sub,
            ),
        )
    return {"ok": True}


@app.post("/api/firms/{firm_id}/mizan/upload")
async def upload_mizan(
    firm_id: int,
    period: str = Form("2026-09"),
    file: UploadFile = File(...),
) -> dict[str, Any]:
    content = await file.read()
    try:
        rows = parse_mizan_file(file.filename or "mizan.xlsx", content)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Mizan okunamadı: {exc}") from exc
    if not rows:
        raise HTTPException(status_code=400, detail="Dosyada geçerli Tek Düzen hesap satırı bulunamadı.")

    with db_session() as conn:
        conn.execute("DELETE FROM accounts WHERE firm_id = ? AND period = ?", (firm_id, period))
        for r in rows:
            conn.execute(
                """
                INSERT INTO accounts (
                    firm_id, period, code, name, debit, credit,
                    debit_balance, credit_balance, is_sub, source
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'upload')
                """,
                (
                    firm_id,
                    period,
                    r["code"],
                    r["name"],
                    r["debit"],
                    r["credit"],
                    r["debit_balance"],
                    r["credit_balance"],
                    r["is_sub"],
                ),
            )
    return {"ok": True, "imported": len(rows), "period": period, "filename": file.filename}


# ============================================================================
# MODULE 1: KRONOS (FATURA İŞLEME + BANKA EKSTRESİ VİRMAN MOTORU)
# ============================================================================


@app.get("/api/kronos/{firm_id}/overview")
def kronos_overview(firm_id: int, period: str = "2026-09") -> dict[str, Any]:
    with db_session() as conn:
        firm = _row_to_dict(conn.execute("SELECT * FROM firms WHERE id = ?", (firm_id,)).fetchone())
        accounts = _get_firm_accounts(conn, firm_id, period)
        invoices = [
            dict(r)
            for r in conn.execute(
                "SELECT * FROM kronos_invoices WHERE firm_id = ? AND period = ? ORDER BY date DESC, id DESC",
                (firm_id, period),
            ).fetchall()
        ]
        rules = [
            dict(r)
            for r in conn.execute(
                "SELECT * FROM kronos_learned_rules WHERE firm_id = ? ORDER BY usage_count DESC, id DESC",
                (firm_id,),
            ).fetchall()
        ]
        bank_txs = [
            dict(r)
            for r in conn.execute(
                "SELECT * FROM bank_transactions WHERE firm_id = ? AND period = ? ORDER BY date ASC, id ASC",
                (firm_id, period),
            ).fetchall()
        ]
        total_firms = conn.execute("SELECT COUNT(*) FROM firms").fetchone()[0]

    pending_cnt = sum(1 for i in invoices if i["status"] == "bekliyor")
    ready_cnt = sum(1 for i in invoices if i["status"] == "hazir")
    saved_cnt = sum(1 for i in invoices if i["status"] == "kaydedildi")

    bank_matched = sum(1 for b in bank_txs if b["match_status"] in ("matched", "saved"))
    bank_virman_pairs = len(
        {tuple(sorted((b["id"], b["virman_pair_id"]))) for b in bank_txs if b["match_status"] == "virman" and b["virman_pair_id"]}
    )
    bank_unmatched = sum(1 for b in bank_txs if b["match_status"] == "unmatched")

    return {
        "firm": firm,
        "period": period,
        "account_count": len(accounts),
        "sub_account_count": sum(1 for a in accounts if a["is_sub"]),
        "kpis": {
            "luca_firms": total_firms,
            "period_invoices": len(invoices),
            "pending_account": pending_cnt,
            "ready_or_saved": ready_cnt + saved_cnt,
            "ready_only": ready_cnt,
            "saved_only": saved_cnt,
        },
        "bank_summary": {
            "total": len(bank_txs),
            "matched": bank_matched,
            "virman_pairs": bank_virman_pairs,
            "unmatched": bank_unmatched,
        },
        "invoices": invoices,
        "learned_rules": rules,
        "bank_transactions": bank_txs,
    }


@app.post("/api/kronos/{firm_id}/invoices/upload")
async def kronos_upload_invoices(
    firm_id: int,
    period: str = Form("2026-09"),
    file: UploadFile = File(...),
) -> dict[str, Any]:
    content = await file.read()
    fname = file.filename or "fatura.xlsx"
    with db_session() as conn:
        firm = _row_to_dict(conn.execute("SELECT * FROM firms WHERE id = ?", (firm_id,)).fetchone())
        accounts = _get_firm_accounts(conn, firm_id, period)
        rules = [
            dict(r)
            for r in conn.execute("SELECT * FROM kronos_learned_rules WHERE firm_id = ?", (firm_id,)).fetchall()
        ]
        try:
            if fname.lower().endswith(".xml"):
                parsed = parse_ubl_invoice_xml(content, firm.get("vkn", ""))
            else:
                parsed = parse_invoice_spreadsheet(fname, content)
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"Fatura dosyası okunamadı: {exc}") from exc

        if not parsed:
            raise HTTPException(status_code=400, detail="Dosyada geçerli fatura satırı bulunamadı.")

        now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        inserted = 0
        for item in parsed:
            exists = conn.execute(
                "SELECT id FROM kronos_invoices WHERE firm_id = ? AND doc_no = ?",
                (firm_id, item["doc_no"]),
            ).fetchone()
            if exists:
                continue
            acc, acc_name, counter, status, reason = match_invoice_account(
                item["vkn"], item["counterparty"], item["doc_type"], item["direction"], rules, accounts
            )
            conn.execute(
                """
                INSERT INTO kronos_invoices (
                    firm_id, period, date, doc_no, vkn, counterparty, doc_type,
                    direction, subtotal, vat_rate, vat_amount, total_amount,
                    suggested_account, suggested_account_name, counter_account,
                    status, match_reason, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    firm_id, period, item["date"], item["doc_no"], item["vkn"],
                    item["counterparty"], item["doc_type"], item["direction"],
                    item["subtotal"], item["vat_rate"], item["vat_amount"], item["total_amount"],
                    acc, acc_name, counter, status, reason, now,
                ),
            )
            inserted += 1
    return {"ok": True, "inserted": inserted, "total_parsed": len(parsed)}


class InvoiceAssign(BaseModel):
    suggested_account: str
    suggested_account_name: str = ""
    counter_account: str = ""
    learn_rule: bool = True


@app.post("/api/kronos/invoices/{invoice_id}/assign")
def kronos_assign_invoice(invoice_id: int, payload: InvoiceAssign) -> dict[str, Any]:
    now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    with db_session() as conn:
        inv = conn.execute("SELECT * FROM kronos_invoices WHERE id = ?", (invoice_id,)).fetchone()
        if not inv:
            raise HTTPException(status_code=404, detail="Fatura bulunamadı.")
        acc_name = payload.suggested_account_name
        if not acc_name:
            row = conn.execute(
                "SELECT name FROM accounts WHERE firm_id = ? AND code = ? LIMIT 1",
                (inv["firm_id"], payload.suggested_account),
            ).fetchone()
            acc_name = row["name"] if row else payload.suggested_account

        counter = payload.counter_account or inv["counter_account"] or (
            "120.01.001" if inv["direction"] == "satis" else "320.01.014"
        )
        conn.execute(
            """
            UPDATE kronos_invoices
            SET suggested_account=?, suggested_account_name=?, counter_account=?,
                status='hazir', match_reason='Manuel eşleştirildi & hafızaya alındı'
            WHERE id=?
            """,
            (payload.suggested_account, acc_name, counter, invoice_id),
        )
        if payload.learn_rule and inv["vkn"]:
            conn.execute(
                """
                INSERT INTO kronos_learned_rules (
                    firm_id, match_key, match_type, account_code, account_name,
                    counter_account, direction, usage_count, updated_at
                ) VALUES (?, ?, 'vkn', ?, ?, ?, ?, 1, ?)
                ON CONFLICT(firm_id, match_key, direction) DO UPDATE SET
                    account_code=excluded.account_code,
                    account_name=excluded.account_name,
                    counter_account=excluded.counter_account,
                    usage_count=usage_count+1,
                    updated_at=excluded.updated_at
                """,
                (inv["firm_id"], inv["vkn"], payload.suggested_account, acc_name, counter, inv["direction"], now),
            )
    return {"ok": True}


@app.post("/api/kronos/{firm_id}/invoices/process-ready")
def kronos_process_ready(firm_id: int, period: str = "2026-09") -> dict[str, Any]:
    with db_session() as conn:
        cur = conn.execute(
            """
            UPDATE kronos_invoices
            SET status='kaydedildi', match_reason='Tek tuşla fişlendi · Luca aktarıma hazır'
            WHERE firm_id = ? AND period = ? AND status = 'hazir'
            """,
            (firm_id, period),
        )
    return {"ok": True, "processed": cur.rowcount}


@app.post("/api/kronos/{firm_id}/invoices/simulate-fetch")
def kronos_simulate_fetch(firm_id: int, period: str = "2026-09") -> dict[str, Any]:
    """Simulate pulling a fresh batch of e-Fatura/e-Arşiv/UTTS documents and auto-matching them."""
    now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    batch = [
        (f"{period}-28", f"KYK{period.replace('-','')}0991", "5410098214", "KAYA KERESTE LTD. ŞTİ.", "e-Fatura Alış", "alis", 34000.0, 20, 6800.0, 40800.0),
        (f"{period}-29", f"OM{period.replace('-','')}0899", "7320145690", "ÖRNEK MÜŞTERİ A.Ş.", "e-Fatura Satış", "satis", 78500.0, 20, 15700.0, 94200.0),
        (f"{period}-30", f"UTT{period.replace('-','')}5120", "8110023941", "SHELL TURCAS PETROL A.Ş. (UTTS)", "UTTS Akaryakıt", "alis", 6200.0, 20, 1240.0, 7440.0),
    ]
    with db_session() as conn:
        accounts = _get_firm_accounts(conn, firm_id, period)
        rules = [dict(r) for r in conn.execute("SELECT * FROM kronos_learned_rules WHERE firm_id = ?", (firm_id,)).fetchall()]
        added = 0
        for date_s, doc_no, vkn, cp, dtype, dr, sub, vr, vat, tot in batch:
            exists = conn.execute("SELECT id FROM kronos_invoices WHERE firm_id=? AND doc_no=?", (firm_id, doc_no)).fetchone()
            if exists:
                continue
            acc, acc_name, counter, status, reason = match_invoice_account(vkn, cp, dtype, dr, rules, accounts)
            conn.execute(
                """
                INSERT INTO kronos_invoices (
                    firm_id, period, date, doc_no, vkn, counterparty, doc_type,
                    direction, subtotal, vat_rate, vat_amount, total_amount,
                    suggested_account, suggested_account_name, counter_account,
                    status, match_reason, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (firm_id, period, date_s, doc_no, vkn, cp, dtype, dr, sub, vr, vat, tot, acc, acc_name, counter, status, reason, now),
            )
            added += 1
    return {"ok": True, "added": added}


@app.delete("/api/kronos/rules/{rule_id}")
def delete_learned_rule(rule_id: int) -> dict[str, Any]:
    with db_session() as conn:
        conn.execute("DELETE FROM kronos_learned_rules WHERE id = ?", (rule_id,))
    return {"ok": True}


@app.get("/api/kronos/{firm_id}/invoices/export-luca")
def kronos_export_invoices_luca(firm_id: int, period: str = "2026-09") -> Response:
    with db_session() as conn:
        firm = _row_to_dict(conn.execute("SELECT * FROM firms WHERE id = ?", (firm_id,)).fetchone())
        invoices = [
            dict(r)
            for r in conn.execute(
                "SELECT * FROM kronos_invoices WHERE firm_id = ? AND period = ? AND status IN ('hazir', 'kaydedildi') ORDER BY date ASC",
                (firm_id, period),
            ).fetchall()
        ]
    vouchers = invoices_to_luca_vouchers(invoices)
    xls = build_luca_voucher_excel(firm.get("name", "Firma"), vouchers)
    return Response(
        content=xls,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="kronos_faturalar_{period}_luca.xlsx"'},
    )


# --- BANK STATEMENT & VIRMAN ENDPOINTS ---


@app.post("/api/kronos/{firm_id}/bank/upload")
async def kronos_upload_bank(
    firm_id: int,
    period: str = Form("2026-09"),
    bank_name: str = Form("Ziraat Bankası"),
    bank_account_code: str = Form("102.01.001"),
    file: UploadFile = File(...),
) -> dict[str, Any]:
    content = await file.read()
    try:
        rows = parse_bank_statement_file(file.filename or "ekstre.xlsx", content, bank_name, bank_account_code)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Banka ekstresi okunamadı: {exc}") from exc
    if not rows:
        raise HTTPException(status_code=400, detail="Ekstrede geçerli hareket satırı bulunamadı.")

    with db_session() as conn:
        for r in rows:
            conn.execute(
                """
                INSERT INTO bank_transactions (
                    firm_id, period, bank_name, bank_account_code, date,
                    description, counterparty, amount, match_status
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'unmatched')
                """,
                (firm_id, period, r["bank_name"], r["bank_account_code"], r["date"], r["description"], r["counterparty"], r["amount"]),
            )
        accounts = _get_firm_accounts(conn, firm_id, period)
        all_txs = [
            dict(x)
            for x in conn.execute(
                "SELECT * FROM bank_transactions WHERE firm_id = ? AND period = ?", (firm_id, period)
            ).fetchall()
        ]
        matched = auto_match_bank_transactions(all_txs, accounts)
        for m in matched:
            conn.execute(
                """
                UPDATE bank_transactions
                SET matched_account=?, matched_account_name=?, match_status=?, virman_pair_id=?, note=?
                WHERE id=?
                """,
                (m["matched_account"], m["matched_account_name"], m["match_status"], m["virman_pair_id"], m["note"], m["id"]),
            )
    return {"ok": True, "imported": len(rows)}


@app.post("/api/kronos/{firm_id}/bank/rematch")
def kronos_rematch_bank(firm_id: int, period: str = "2026-09") -> dict[str, Any]:
    with db_session() as conn:
        accounts = _get_firm_accounts(conn, firm_id, period)
        all_txs = [
            dict(x)
            for x in conn.execute(
                "SELECT * FROM bank_transactions WHERE firm_id = ? AND period = ?", (firm_id, period)
            ).fetchall()
        ]
        matched = auto_match_bank_transactions(all_txs, accounts)
        for m in matched:
            conn.execute(
                """
                UPDATE bank_transactions
                SET matched_account=?, matched_account_name=?, match_status=?, virman_pair_id=?, note=?
                WHERE id=?
                """,
                (m["matched_account"], m["matched_account_name"], m["match_status"], m["virman_pair_id"], m["note"], m["id"]),
            )
    return {"ok": True, "count": len(matched)}


class BankAssign(BaseModel):
    matched_account: str
    matched_account_name: str = ""


@app.post("/api/kronos/bank/{tx_id}/assign")
def kronos_assign_bank(tx_id: int, payload: BankAssign) -> dict[str, Any]:
    with db_session() as conn:
        tx = conn.execute("SELECT * FROM bank_transactions WHERE id = ?", (tx_id,)).fetchone()
        if not tx:
            raise HTTPException(status_code=404, detail="Banka hareketi bulunamadı.")
        acc_name = payload.matched_account_name
        if not acc_name:
            row = conn.execute(
                "SELECT name FROM accounts WHERE firm_id = ? AND code = ? LIMIT 1",
                (tx["firm_id"], payload.matched_account),
            ).fetchone()
            acc_name = row["name"] if row else payload.matched_account
        conn.execute(
            """
            UPDATE bank_transactions
            SET matched_account=?, matched_account_name=?, match_status='matched', note='Kullanıcı tarafından eşleştirildi'
            WHERE id=?
            """,
            (payload.matched_account, acc_name, tx_id),
        )
    return {"ok": True}


@app.get("/api/kronos/{firm_id}/bank/export-luca")
def kronos_export_bank_luca(firm_id: int, period: str = "2026-09") -> Response:
    with db_session() as conn:
        firm = _row_to_dict(conn.execute("SELECT * FROM firms WHERE id = ?", (firm_id,)).fetchone())
        txs = [
            dict(r)
            for r in conn.execute(
                "SELECT * FROM bank_transactions WHERE firm_id = ? AND period = ? AND match_status IN ('matched', 'virman', 'saved') ORDER BY date ASC",
                (firm_id, period),
            ).fetchall()
        ]
    vouchers = bank_txs_to_luca_vouchers(txs)
    xls = build_luca_voucher_excel(firm.get("name", "Firma"), vouchers)
    return Response(
        content=xls,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="banka_ekstre_{period}_luca.xlsx"'},
    )


# ============================================================================
# MODULE 2: DÖNEM SONU SİHİRBAZI (KDV MAHSUP + 7/A YANSITMA + KONTROLLER + PDF/EXCEL)
# ============================================================================


class DonemSonuRequest(BaseModel):
    period: str = "2026-09"
    voucher_date: str = "30.09.2026"
    first_voucher_no: int = 1
    doc_type: str = "MF"
    target_360: str = "360.01"
    target_190: str = "190.01"
    excluded_codes: list[str] = []
    include_kdv: bool = True
    include_reflection: bool = True


@app.post("/api/donem-sonu/{firm_id}/compute")
def donem_sonu_compute(firm_id: int, req: DonemSonuRequest) -> dict[str, Any]:
    with db_session() as conn:
        firm = _row_to_dict(conn.execute("SELECT * FROM firms WHERE id = ?", (firm_id,)).fetchone())
        if not firm:
            raise HTTPException(status_code=404, detail="Firma bulunamadı.")
        accounts = _get_firm_accounts(conn, firm_id, req.period)
    result = compute_donem_sonu(
        accounts=accounts,
        voucher_date=req.voucher_date,
        first_voucher_no=req.first_voucher_no,
        doc_type=req.doc_type,
        target_360=req.target_360,
        target_190=req.target_190,
        excluded_codes=req.excluded_codes,
        include_kdv=req.include_kdv,
        include_reflection=req.include_reflection,
    )
    result["firm_name"] = firm["name"]
    result["account_count"] = len(accounts)
    return result


@app.post("/api/donem-sonu/{firm_id}/export-luca")
def donem_sonu_export_luca(firm_id: int, req: DonemSonuRequest) -> Response:
    with db_session() as conn:
        firm = _row_to_dict(conn.execute("SELECT * FROM firms WHERE id = ?", (firm_id,)).fetchone())
        accounts = _get_firm_accounts(conn, firm_id, req.period)
    result = compute_donem_sonu(
        accounts=accounts,
        voucher_date=req.voucher_date,
        first_voucher_no=req.first_voucher_no,
        doc_type=req.doc_type,
        target_360=req.target_360,
        target_190=req.target_190,
        excluded_codes=req.excluded_codes,
        include_kdv=req.include_kdv,
        include_reflection=req.include_reflection,
    )
    xls = build_luca_voucher_excel(firm.get("name", "Firma"), result["vouchers"])
    return Response(
        content=xls,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="donem_sonu_{req.period}_luca.xlsx"'},
    )


@app.post("/api/donem-sonu/{firm_id}/export-pdf")
def donem_sonu_export_pdf(firm_id: int, req: DonemSonuRequest) -> Response:
    with db_session() as conn:
        firm = _row_to_dict(conn.execute("SELECT * FROM firms WHERE id = ?", (firm_id,)).fetchone())
        accounts = _get_firm_accounts(conn, firm_id, req.period)
    result = compute_donem_sonu(
        accounts=accounts,
        voucher_date=req.voucher_date,
        first_voucher_no=req.first_voucher_no,
        doc_type=req.doc_type,
        target_360=req.target_360,
        target_190=req.target_190,
        excluded_codes=req.excluded_codes,
        include_kdv=req.include_kdv,
        include_reflection=req.include_reflection,
    )
    pdf = generate_donem_sonu_pdf(firm, req.period, result)
    return Response(
        content=pdf,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="mukellef_raporu_{req.period}.pdf"'},
    )


# ============================================================================
# MODULE 3: BÜRO YÖNETİMİ (PANO, VERGİ KONTROL, MÜKELLEFLER, AİDAT, MESAJ, YEDEK)
# ============================================================================


@app.get("/api/buro/pano")
def buro_pano(period: str = "2026-09") -> dict[str, Any]:
    next_month_name = _next_month_label(period)
    try:
        y, m = period.split("-")
        next_m = (int(m) % 12) + 1
        deadline_date = f"26.{next_m:02d}"
    except Exception:
        deadline_date = "26.10"

    with db_session() as conn:
        firms = [dict(r) for r in conn.execute("SELECT * FROM firms ORDER BY id ASC").fetchall()]
        rows = []
        urgent_count = 0
        completed_firms = 0

        for f in firms:
            resps = json.loads(f.get("responsibilities_json", "[]"))
            tr = conn.execute(
                "SELECT * FROM buro_tracking WHERE firm_id = ? AND period = ?",
                (f["id"], period),
            ).fetchone()
            if not tr:
                now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
                conn.execute(
                    "INSERT INTO buro_tracking (firm_id, period, updated_at) VALUES (?, ?, ?)",
                    (f["id"], period, now),
                )
                tr = conn.execute(
                    "SELECT * FROM buro_tracking WHERE firm_id = ? AND period = ?",
                    (f["id"], period),
                ).fetchone()
            tr_d = dict(tr)

            done_steps = sum(
                int(bool(tr_d[k]))
                for k in ("docs_received", "entries_done", "kdv_filed", "muhs_filed", "accrual_sent")
            )
            if done_steps == 5:
                completed_firms += 1

            # Determine upcoming declaration warning (3 days window simulation matching screenshot)
            pending_decls = []
            if "KDV 2" in resps and not tr_d["kdv_filed"]:
                pending_decls.append("KDV 2")
            if "MuhSGK" in resps and not tr_d["muhs_filed"]:
                pending_decls.append("MuhSGK")
            if "KDV 1" in resps and not tr_d["kdv_filed"]:
                pending_decls.append("KDV 1")

            decl_total = len([r for r in resps if r in ("KDV 1", "KDV 2", "MuhSGK", "Geçici Vergi")])
            decl_done = (1 if (tr_d["kdv_filed"] and "KDV 1" in resps) else 0) + (
                1 if (tr_d["muhs_filed"] and "MuhSGK" in resps) else 0
            )

            is_urgent = False
            decl_summary = ""
            if decl_total > 0 and pending_decls:
                top_decl = pending_decls[0]
                decl_summary = f"{decl_done}/{decl_total} · {top_decl} {deadline_date} (3 gün)"
                is_urgent = True
                urgent_count += 1
            elif decl_total > 0:
                decl_summary = f"{decl_total}/{decl_total} · Tamamlandı"

            inv_total = conn.execute(
                "SELECT COUNT(*) FROM kronos_invoices WHERE firm_id = ? AND period = ?",
                (f["id"], period),
            ).fetchone()[0]
            inv_saved = conn.execute(
                "SELECT COUNT(*) FROM kronos_invoices WHERE firm_id = ? AND period = ? AND status = 'kaydedildi'",
                (f["id"], period),
            ).fetchone()[0]

            fee_row = conn.execute(
                "SELECT * FROM buro_fees WHERE firm_id = ? AND period = ?",
                (f["id"], period),
            ).fetchone()
            if not fee_row:
                conn.execute(
                    "INSERT INTO buro_fees (firm_id, period, amount, paid_amount, status) VALUES (?, ?, ?, 0, 'odenmedi')",
                    (f["id"], period, f["monthly_fee"]),
                )
                fee_row = conn.execute(
                    "SELECT * FROM buro_fees WHERE firm_id = ? AND period = ?",
                    (f["id"], period),
                ).fetchone()

            rows.append(
                {
                    "firm_id": f["id"],
                    "name": f["name"],
                    "short_name": f["short_name"],
                    "vkn": f["vkn"],
                    "tax_office": f["tax_office"],
                    "firm_type": f["firm_type"],
                    "sector": f["sector"],
                    "phone": f["phone"],
                    "email": f["email"],
                    "address": f["address"],
                    "responsibilities": resps,
                    "doc_expiries": json.loads(f.get("doc_expiries_json", "[]")),
                    "monthly_fee": f["monthly_fee"],
                    "docs_received": bool(tr_d["docs_received"]),
                    "entries_done": bool(tr_d["entries_done"]),
                    "kdv_filed": bool(tr_d["kdv_filed"]),
                    "muhs_filed": bool(tr_d["muhs_filed"]),
                    "accrual_sent": bool(tr_d["accrual_sent"]),
                    "notes": tr_d["notes"],
                    "completed_steps": done_steps,
                    "total_steps": 5,
                    "decl_summary": decl_summary,
                    "is_urgent": is_urgent,
                    "invoice_summary": f"{inv_total} · {inv_saved} kayıt" if inv_total > 0 else "—",
                    "fee": dict(fee_row),
                }
            )

    missing_docs_count = sum(1 for r in rows if not r["docs_received"])
    return {
        "period": period,
        "next_month_label": next_month_name,
        "completed_firms": completed_firms,
        "total_firms": len(rows),
        "urgent_count": urgent_count,
        "missing_docs_count": missing_docs_count,
        "rows": rows,
    }


class TrackingToggle(BaseModel):
    period: str = "2026-09"
    field: str | None = None
    value: bool | None = None
    set_all: bool | None = None


@app.post("/api/buro/tracking/{firm_id}")
def buro_update_tracking(firm_id: int, payload: TrackingToggle) -> dict[str, Any]:
    valid_fields = {"docs_received", "entries_done", "kdv_filed", "muhs_filed", "accrual_sent"}
    now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    with db_session() as conn:
        conn.execute(
            "INSERT OR IGNORE INTO buro_tracking (firm_id, period, updated_at) VALUES (?, ?, ?)",
            (firm_id, payload.period, now),
        )
        if payload.set_all is not None:
            v = 1 if payload.set_all else 0
            conn.execute(
                """
                UPDATE buro_tracking
                SET docs_received=?, entries_done=?, kdv_filed=?, muhs_filed=?, accrual_sent=?, updated_at=?
                WHERE firm_id=? AND period=?
                """,
                (v, v, v, v, v, now, firm_id, payload.period),
            )
        elif payload.field in valid_fields and payload.value is not None:
            v = 1 if payload.value else 0
            conn.execute(
                f"UPDATE buro_tracking SET {payload.field}=?, updated_at=? WHERE firm_id=? AND period=?",
                (v, now, firm_id, payload.period),
            )
        else:
            raise HTTPException(status_code=400, detail="Geçersiz takip alanı.")
    return {"ok": True}


class FeeUpdate(BaseModel):
    period: str = "2026-09"
    amount: float
    paid_amount: float
    status: str
    paid_date: str = ""
    note: str = ""


@app.post("/api/buro/fees/{firm_id}")
def buro_update_fee(firm_id: int, payload: FeeUpdate) -> dict[str, Any]:
    with db_session() as conn:
        conn.execute(
            """
            INSERT INTO buro_fees (firm_id, period, amount, paid_amount, status, paid_date, note)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(firm_id, period) DO UPDATE SET
                amount=excluded.amount,
                paid_amount=excluded.paid_amount,
                status=excluded.status,
                paid_date=excluded.paid_date,
                note=excluded.note
            """,
            (firm_id, payload.period, payload.amount, payload.paid_amount, payload.status, payload.paid_date, payload.note),
        )
    return {"ok": True}


@app.get("/api/buro/backup")
def buro_export_json() -> Response:
    """Export complete buro.json backup matching Müşavir Masası local backup workflow."""
    with db_session() as conn:
        data = {
            "exported_at": datetime.now().isoformat(),
            "version": "v1.9.14",
            "firms": [dict(r) for r in conn.execute("SELECT * FROM firms").fetchall()],
            "tracking": [dict(r) for r in conn.execute("SELECT * FROM buro_tracking").fetchall()],
            "fees": [dict(r) for r in conn.execute("SELECT * FROM buro_fees").fetchall()],
            "mukellef_requests": [dict(r) for r in conn.execute("SELECT * FROM mukellef_requests").fetchall()],
        }
    return Response(
        content=json.dumps(data, ensure_ascii=False, indent=2).encode("utf-8"),
        media_type="application/json",
        headers={"Content-Disposition": 'attachment; filename="buro.json"'},
    )


# ============================================================================
# MODULE 4: KREDİ KARNESİ (ALTMAN · DUPONT · EXCEL RAPORU)
# ============================================================================


@app.get("/api/kredi/{firm_id}")
def kredi_report(
    firm_id: int,
    period: str = "2026-09",
    annualize: bool = True,
) -> dict[str, Any]:
    with db_session() as conn:
        firm = _row_to_dict(conn.execute("SELECT * FROM firms WHERE id = ?", (firm_id,)).fetchone())
        if not firm:
            raise HTTPException(status_code=404, detail="Firma bulunamadı.")
        accounts = _get_firm_accounts(conn, firm_id, period)
    if not accounts:
        raise HTTPException(status_code=400, detail="Bu firma için mizan bulunamadı. Lütfen mizan yükleyin.")
    result = compute_kredi_karnesi(accounts, period=period, annualize=annualize)
    result["firm_name"] = firm["name"]
    result["account_count"] = len(accounts)
    return result


@app.get("/api/kredi/{firm_id}/export-excel")
def kredi_export_excel(
    firm_id: int,
    period: str = "2026-09",
    annualize: bool = True,
) -> Response:
    with db_session() as conn:
        firm = _row_to_dict(conn.execute("SELECT * FROM firms WHERE id = ?", (firm_id,)).fetchone())
        accounts = _get_firm_accounts(conn, firm_id, period)
    report = compute_kredi_karnesi(accounts, period=period, annualize=annualize)
    xls = build_kredi_excel(firm.get("name", "Firma"), report)
    return Response(
        content=xls,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="kredi_karnesi_{period}.xlsx"'},
    )


# ============================================================================
# MODULE 5: MÜKELLEF MOBİL UYGULAMASI (TWO-WAY LIVE SYNC)
# ============================================================================


@app.get("/api/mukellef/{firm_id}")
def mukellef_state(firm_id: int) -> dict[str, Any]:
    with db_session() as conn:
        office = conn.execute("SELECT value FROM app_settings WHERE key='office_name'").fetchone()
        firm = _row_to_dict(conn.execute("SELECT * FROM firms WHERE id = ?", (firm_id,)).fetchone())
        if not firm:
            raise HTTPException(status_code=404, detail="Mükellef bulunamadı.")

        requests = [
            dict(r)
            for r in conn.execute(
                "SELECT * FROM mukellef_requests WHERE firm_id = ? ORDER BY id DESC",
                (firm_id,),
            ).fetchall()
        ]
        summaries = []
        for s in conn.execute(
            "SELECT * FROM mukellef_summaries WHERE firm_id = ? ORDER BY id DESC",
            (firm_id,),
        ).fetchall():
            sd = dict(s)
            sd["groups"] = json.loads(sd.pop("items_json", "[]"))
            sd["total_amount"] = round(
                sum(it["amount"] for g in sd["groups"] for it in g.get("items", [])), 2
            )
            summaries.append(sd)

        messages = [
            dict(m)
            for m in conn.execute(
                "SELECT * FROM mukellef_messages WHERE firm_id = ? ORDER BY id ASC",
                (firm_id,),
            ).fetchall()
        ]
    return {
        "office_name": office["value"] if office else "Özdemir Mali Müşavirlik",
        "firm": firm,
        "requests": requests,
        "summaries": summaries,
        "messages": messages,
    }


class RequestCreate(BaseModel):
    title: str
    description: str = ""
    due_date: str = "10.11.2026"


@app.post("/api/mukellef/{firm_id}/requests")
def mukellef_create_request(firm_id: int, payload: RequestCreate) -> dict[str, Any]:
    now = datetime.now().strftime("%d/%m %H:%M")
    with db_session() as conn:
        cur = conn.execute(
            """
            INSERT INTO mukellef_requests (firm_id, title, description, due_date, status, created_at)
            VALUES (?, ?, ?, ?, 'bekliyor', ?)
            """,
            (firm_id, payload.title, payload.description, payload.due_date, now),
        )
    return {"ok": True, "id": cur.lastrowid}


@app.post("/api/mukellef/{firm_id}/upload")
async def mukellef_upload_document(
    firm_id: int,
    request_id: int | None = Form(None),
    title: str = Form("Mükellef Belgesi"),
    file: UploadFile = File(...),
) -> dict[str, Any]:
    safe_name = re.sub(r"[^A-Za-z0-9._-]", "_", file.filename or "belge.pdf")
    ts = datetime.now().strftime("%Y%m%d_%H%M%S")
    dest = UPLOADS_DIR / f"f{firm_id}_{ts}_{safe_name}"
    data = await file.read()
    dest.write_bytes(data)
    now = datetime.now().strftime("%d/%m %H:%M")

    with db_session() as conn:
        if request_id:
            conn.execute(
                """
                UPDATE mukellef_requests
                SET status='gonderildi', uploaded_file_name=?, uploaded_file_path=?, uploaded_at=?
                WHERE id=? AND firm_id=?
                """,
                (file.filename or safe_name, str(dest), now, request_id, firm_id),
            )
        else:
            conn.execute(
                """
                INSERT INTO mukellef_requests (
                    firm_id, title, description, due_date, status,
                    uploaded_file_name, uploaded_file_path, uploaded_at, created_at
                ) VALUES (?, ?, 'Mükellef tarafından doğrudan gönderildi', '-', 'gonderildi', ?, ?, ?, ?)
                """,
                (firm_id, title, file.filename or safe_name, str(dest), now, now),
            )
        # Also auto-mark docs_received on Büro Panosu!
        conn.execute(
            "UPDATE buro_tracking SET docs_received=1, updated_at=? WHERE firm_id=? AND period='2026-09'",
            (datetime.now().strftime("%Y-%m-%d %H:%M:%S"), firm_id),
        )
    return {"ok": True, "filename": file.filename or safe_name}


class MessageCreate(BaseModel):
    sender: str = "client"  # "client" | "office"
    body: str


@app.post("/api/mukellef/{firm_id}/messages")
def mukellef_send_message(firm_id: int, payload: MessageCreate) -> dict[str, Any]:
    if not payload.body.strip():
        raise HTTPException(status_code=400, detail="Mesaj boş olamaz.")
    now = datetime.now().strftime("%H:%M")
    with db_session() as conn:
        cur = conn.execute(
            "INSERT INTO mukellef_messages (firm_id, sender, body, sent_at, seen) VALUES (?, ?, ?, ?, 1)",
            (firm_id, payload.sender, payload.body.strip(), now),
        )
    return {"ok": True, "id": cur.lastrowid, "sent_at": now}


# ============================================================================
# STATIC FRONTEND SPA SERVING (Single-Origin Full-Stack Deployment)
# ============================================================================

FRONTEND_DIST = Path(__file__).resolve().parent.parent / "frontend" / "dist"


@app.get("/favicon.ico")
def favicon_ico() -> Response:
    svg_path = FRONTEND_DIST / "favicon.svg"
    if svg_path.exists():
        return FileResponse(str(svg_path), media_type="image/svg+xml")
    return Response(status_code=204)


@app.get("/{full_path:path}")
def serve_spa(full_path: str) -> Response:
    if full_path.startswith("api/"):
        raise HTTPException(status_code=404, detail="API endpoint bulunamadı.")
    candidate = FRONTEND_DIST / full_path
    if full_path and candidate.is_file():
        return FileResponse(str(candidate))
    index_file = FRONTEND_DIST / "index.html"
    if index_file.is_file():
        return FileResponse(str(index_file))
    return JSONResponse({"status": "ok", "message": "Müşavir Masası API çalışıyor."})

