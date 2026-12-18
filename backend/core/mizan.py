"""Mizan (Trial Balance) parser for Excel/CSV/PDF and Luca voucher Excel exporter."""
from __future__ import annotations

import csv
import io
import re
from typing import Any

import openpyxl
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from pypdf import PdfReader


def parse_tr_number(value: Any) -> float:
    """Parse Turkish or standard numeric strings like '1.234.567,89' or '1234.56'."""
    if value is None:
        return 0.0
    if isinstance(value, (int, float)):
        return float(value)
    s = str(value).strip().replace("TL", "").replace("₺", "").replace(" ", "")
    if not s or s in ("-", "—"):
        return 0.0
    # Turkish format: dots as thousands, comma as decimal
    if "," in s and "." in s:
        if s.rfind(",") > s.rfind("."):
            s = s.replace(".", "").replace(",", ".")
        else:
            s = s.replace(",", "")
    elif "," in s:
        parts = s.split(",")
        if len(parts[-1]) <= 2:
            s = s.replace(",", ".")
        else:
            s = s.replace(",", "")
    try:
        return float(s)
    except ValueError:
        return 0.0


ACCOUNT_CODE_RE = re.compile(r"^\d{3}(?:[.\-\s]\d{1,4})*$")


def _normalize_code(raw: Any) -> str:
    if raw is None:
        return ""
    s = str(raw).strip()
    if s.endswith(".0") and s[:-2].isdigit():
        s = s[:-2]
    s = re.sub(r"\s+", ".", s)
    return s


def _extract_rows_from_table(raw_rows: list[list[Any]]) -> list[dict[str, Any]]:
    """Auto-detect columns in a mizan table and return normalized account dicts."""
    if not raw_rows:
        return []

    header_idx = -1
    col_map: dict[str, int] = {}

    for idx, row in enumerate(raw_rows[:15]):
        cells = [str(c or "").strip().lower() for c in row]
        joined = " ".join(cells)
        if ("hesap" in joined or "kod" in joined) and (
            "borç" in joined or "borc" in joined or "bakiye" in joined or "ad" in joined
        ):
            header_idx = idx
            for c_idx, cell in enumerate(cells):
                if ("kod" in cell or cell == "hesap") and "code" not in col_map:
                    col_map["code"] = c_idx
                elif ("ad" in cell or "açıklama" in cell or "aciklama" in cell or "ünvan" in cell) and "name" not in col_map:
                    col_map["name"] = c_idx
                elif ("borç bak" in cell or "borc bak" in cell or "b.bakiye" in cell) and "debit_balance" not in col_map:
                    col_map["debit_balance"] = c_idx
                elif ("alacak bak" in cell or "a.bakiye" in cell) and "credit_balance" not in col_map:
                    col_map["credit_balance"] = c_idx
                elif ("borç" in cell or "borc" in cell) and "debit" not in col_map:
                    col_map["debit"] = c_idx
                elif ("alacak" in cell) and "credit" not in col_map:
                    col_map["credit"] = c_idx
            break

    start_idx = header_idx + 1 if header_idx >= 0 else 0
    results: dict[str, dict[str, Any]] = {}

    for row in raw_rows[start_idx:]:
        if not row:
            continue
        code_idx = col_map.get("code", 0)
        name_idx = col_map.get("name", 1)
        if code_idx >= len(row):
            continue
        code = _normalize_code(row[code_idx])
        if not ACCOUNT_CODE_RE.match(code):
            continue

        name = str(row[name_idx]).strip() if name_idx < len(row) and row[name_idx] is not None else code
        debit = parse_tr_number(row[col_map["debit"]]) if "debit" in col_map and col_map["debit"] < len(row) else (
            parse_tr_number(row[2]) if len(row) > 2 else 0.0
        )
        credit = parse_tr_number(row[col_map["credit"]]) if "credit" in col_map and col_map["credit"] < len(row) else (
            parse_tr_number(row[3]) if len(row) > 3 else 0.0
        )

        if "debit_balance" in col_map and col_map["debit_balance"] < len(row):
            dbal = parse_tr_number(row[col_map["debit_balance"]])
        elif len(row) > 4 and "debit" not in col_map:
            dbal = parse_tr_number(row[4])
        else:
            dbal = max(0.0, round(debit - credit, 2))

        if "credit_balance" in col_map and col_map["credit_balance"] < len(row):
            cbal = parse_tr_number(row[col_map["credit_balance"]])
        elif len(row) > 5 and "credit" not in col_map:
            cbal = parse_tr_number(row[5])
        else:
            cbal = max(0.0, round(credit - debit, 2))

        if debit == 0 and credit == 0 and (dbal > 0 or cbal > 0):
            debit = dbal
            credit = cbal

        results[code] = {
            "code": code,
            "name": name or code,
            "debit": round(debit, 2),
            "credit": round(credit, 2),
            "debit_balance": round(dbal, 2),
            "credit_balance": round(cbal, 2),
            "is_sub": 1 if ("." in code or "-" in code) else 0,
        }

    # Prefer leaf/sub accounts if both parent (3-digit) and children exist, or keep all if flat
    all_codes = set(results.keys())
    filtered = []
    for code, item in sorted(results.items()):
        has_child = any(c != code and c.startswith(code + ".") for c in all_codes)
        if not has_child:
            filtered.append(item)
    return filtered or list(results.values())


def parse_mizan_file(filename: str, content: bytes) -> list[dict[str, Any]]:
    """Parse uploaded .xlsx, .csv, or .pdf mizan into normalized Tek Düzen accounts."""
    lower = filename.lower()
    if lower.endswith(".xlsx") or lower.endswith(".xlsm"):
        wb = openpyxl.load_workbook(io.BytesIO(content), data_only=True)
        ws = wb.active
        raw_rows = [list(r) for r in ws.iter_rows(values_only=True)]
        return _extract_rows_from_table(raw_rows)

    if lower.endswith(".csv") or lower.endswith(".txt"):
        text = None
        for enc in ("utf-8-sig", "cp1254", "latin-1"):
            try:
                text = content.decode(enc)
                break
            except UnicodeDecodeError:
                continue
        text = text or content.decode("utf-8", errors="ignore")
        dialect_delim = ";" if text.count(";") > text.count(",") else ","
        reader = csv.reader(io.StringIO(text), delimiter=dialect_delim)
        return _extract_rows_from_table(list(reader))

    if lower.endswith(".pdf"):
        reader = PdfReader(io.BytesIO(content))
        parsed: list[dict[str, Any]] = []
        line_re = re.compile(
            r"^(\d{3}(?:\.\d{1,4})*)\s+(.+?)\s+([\d.,]+)\s+([\d.,]+)(?:\s+([\d.,]+)\s+([\d.,]+))?$"
        )
        for page in reader.pages:
            text = page.extract_text() or ""
            for line in text.splitlines():
                m = line_re.match(line.strip())
                if m:
                    code = m.group(1)
                    name = m.group(2).strip()
                    debit = parse_tr_number(m.group(3))
                    credit = parse_tr_number(m.group(4))
                    dbal = parse_tr_number(m.group(5)) if m.group(5) else max(0.0, round(debit - credit, 2))
                    cbal = parse_tr_number(m.group(6)) if m.group(6) else max(0.0, round(credit - debit, 2))
                    parsed.append(
                        {
                            "code": code,
                            "name": name,
                            "debit": round(debit, 2),
                            "credit": round(credit, 2),
                            "debit_balance": round(dbal, 2),
                            "credit_balance": round(cbal, 2),
                            "is_sub": 1 if "." in code else 0,
                        }
                    )
        return parsed

    raise ValueError("Desteklenen mizan formatları: .xlsx, .csv veya .pdf")


def build_luca_voucher_excel(
    firm_name: str,
    vouchers: list[dict[str, Any]],
) -> bytes:
    """Create a Luca-compatible journal voucher import Excel workbook."""
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Luca Fis Aktarim"

    header_fill = PatternFill("solid", fgColor="1E1B4B")
    header_font = Font(name="Calibri", size=11, bold=True, color="FFFFFF")
    sub_fill = PatternFill("solid", fgColor="EEF2FF")
    total_fill = PatternFill("solid", fgColor="DCFCE7")
    bold_font = Font(name="Calibri", size=10, bold=True)
    regular_font = Font(name="Calibri", size=10)
    thin = Side(style="thin", color="CBD5E1")
    border = Border(left=thin, right=thin, top=thin, bottom=thin)

    ws.merge_cells("A1:I1")
    ws["A1"] = f"MÜŞAVİR MASASI · LUCA FİŞ AKTARIM EXCEL'İ — {firm_name}"
    ws["A1"].font = Font(name="Calibri", size=12, bold=True, color="FFFFFF")
    ws["A1"].fill = header_fill
    ws["A1"].alignment = Alignment(horizontal="left", vertical="center")
    ws.row_dimensions[1].height = 26

    headers = [
        "Fiş Tarihi",
        "Fiş No",
        "Belge Türü",
        "Belge No",
        "Hesap Kodu",
        "Hesap Adı",
        "Açıklama",
        "Borç (TL)",
        "Alacak (TL)",
    ]
    ws.append(headers)
    for col_idx in range(1, len(headers) + 1):
        cell = ws.cell(row=2, column=col_idx)
        cell.font = bold_font
        cell.fill = sub_fill
        cell.border = border
        cell.alignment = Alignment(horizontal="center" if col_idx <= 5 else "left")

    total_debit = 0.0
    total_credit = 0.0
    row_num = 3

    for v in vouchers:
        v_date = v.get("date", "")
        v_no = v.get("voucher_no", 1)
        v_type = v.get("doc_type", "MF")
        v_doc = v.get("doc_no", "")
        for line in v.get("lines", []):
            debit = round(float(line.get("debit", 0.0)), 2)
            credit = round(float(line.get("credit", 0.0)), 2)
            total_debit += debit
            total_credit += credit
            ws.append(
                [
                    v_date,
                    v_no,
                    v_type,
                    line.get("doc_no", v_doc),
                    line.get("code", ""),
                    line.get("account_name", ""),
                    line.get("description", ""),
                    debit if debit > 0 else None,
                    credit if credit > 0 else None,
                ]
            )
            for c in range(1, 10):
                cell = ws.cell(row=row_num, column=c)
                cell.font = regular_font
                cell.border = border
                if c in (8, 9):
                    cell.number_format = "#,##0.00"
                    cell.alignment = Alignment(horizontal="right")
            row_num += 1

    # Totals row
    ws.append(["", "", "", "", "", "GENEL TOPLAM", "", round(total_debit, 2), round(total_credit, 2)])
    for c in range(1, 10):
        cell = ws.cell(row=row_num, column=c)
        cell.font = bold_font
        cell.fill = total_fill
        cell.border = border
        if c in (8, 9):
            cell.number_format = "#,##0.00"
            cell.alignment = Alignment(horizontal="right")

    widths = [13, 9, 11, 18, 16, 30, 42, 16, 16]
    for i, w in enumerate(widths, start=1):
        ws.column_dimensions[openpyxl.utils.get_column_letter(i)].width = w

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()
