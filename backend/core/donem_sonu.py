"""Dönem Sonu Sihirbazı engine: KDV Mahsup, 7/A Gider Yansıtma, Kontroller & PDF Report."""
from __future__ import annotations

import io
from typing import Any

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


REFLECTION_MAP = {
    "710": ("711.01", "DİREKT İLK MADDE VE MALZEME GİDERLERİ YANSITMA", "151.01", "YARI MAMULLER – ÜRETİM"),
    "720": ("721.01", "DİREKT İŞÇİLİK GİDERLERİ YANSITMA", "151.01", "YARI MAMULLER – ÜRETİM"),
    "730": ("731.01", "GENEL ÜRETİM GİDERLERİ YANSITMA", "151.01", "YARI MAMULLER – ÜRETİM"),
    "740": ("741.01", "HİZMET ÜRETİM MALİYETİ YANSITMA", "622.01", "SATILAN HİZMET MALİYETİ"),
    "750": ("751.01", "ARAŞTIRMA VE GELİŞTİRME GİDERLERİ YANSITMA", "630.01", "ARAŞTIRMA VE GELİŞTİRME GİDERLERİ"),
    "760": ("761.01", "PAZARLAMA SATIŞ VE DAĞITIM GİDERLERİ YANSITMA", "631.01", "PAZARLAMA SATIŞ VE DAĞITIM GİDERLERİ"),
    "770": ("771.01", "GENEL YÖNETİM GİDERLERİ YANSITMA", "632.01", "GENEL YÖNETİM GİDERLERİ"),
    "780": ("781.01", "FİNANSMAN GİDERLERİ YANSITMA", "660.01", "KISA VADELİ BORÇLANMA GİDERLERİ"),
}


def compute_donem_sonu(
    accounts: list[dict[str, Any]],
    voucher_date: str = "30.09.2026",
    first_voucher_no: int = 1,
    doc_type: str = "MF",
    target_360: str = "360.01",
    target_190: str = "190.01",
    excluded_codes: list[str] | None = None,
    include_kdv: bool = True,
    include_reflection: bool = True,
) -> dict[str, Any]:
    excluded = set(excluded_codes or [])
    acc_map = {a["code"]: a["name"] for a in accounts}

    # --- STEP 1: KDV MAHSUP ---
    kdv_391_accounts = [
        a for a in accounts if a["code"].startswith("391") and a["credit_balance"] > 0
    ]
    kdv_191_accounts = [
        a for a in accounts if a["code"].startswith("191") and a["debit_balance"] > 0
    ]
    kdv_190_accounts = [
        a for a in accounts if a["code"].startswith("190") and a["debit_balance"] > 0
    ]

    total_391 = round(sum(a["credit_balance"] for a in kdv_391_accounts if a["code"] not in excluded), 2)
    total_191 = round(sum(a["debit_balance"] for a in kdv_191_accounts if a["code"] not in excluded), 2)
    total_190 = round(sum(a["debit_balance"] for a in kdv_190_accounts if a["code"] not in excluded), 2)

    net_diff = round(total_391 - total_191 - total_190, 2)
    odenecek_kdv = net_diff if net_diff > 0 else 0.0
    devreden_kdv = abs(net_diff) if net_diff < 0 else 0.0

    kdv_lines: list[dict[str, Any]] = []
    # Close 391 (debit)
    for a in kdv_391_accounts:
        is_ex = a["code"] in excluded
        kdv_lines.append(
            {
                "code": a["code"],
                "account_name": a["name"],
                "description": f"KDV mahsubu – {a['name']}",
                "debit": round(a["credit_balance"], 2) if not is_ex else 0.0,
                "credit": 0.0,
                "original_amount": round(a["credit_balance"], 2),
                "excluded": is_ex,
                "can_exclude": True,
            }
        )
    # Close 191 (credit)
    for a in kdv_191_accounts:
        is_ex = a["code"] in excluded
        kdv_lines.append(
            {
                "code": a["code"],
                "account_name": a["name"],
                "description": f"KDV mahsubu – {a['name']}",
                "debit": 0.0,
                "credit": round(a["debit_balance"], 2) if not is_ex else 0.0,
                "original_amount": round(a["debit_balance"], 2),
                "excluded": is_ex,
                "can_exclude": True,
            }
        )
    # Previous 190 if any
    if total_190 > 0:
        for a in kdv_190_accounts:
            if a["code"] in excluded:
                continue
            kdv_lines.append(
                {
                    "code": a["code"],
                    "account_name": a["name"],
                    "description": f"Önceki dönem devreden KDV mahsubu – {a['name']}",
                    "debit": 0.0,
                    "credit": round(a["debit_balance"], 2),
                    "original_amount": round(a["debit_balance"], 2),
                    "excluded": False,
                    "can_exclude": True,
                }
            )

    if odenecek_kdv > 0:
        kdv_lines.append(
            {
                "code": target_360,
                "account_name": acc_map.get(target_360, "ÖDENECEK KDV"),
                "description": "Ödenecek KDV",
                "debit": 0.0,
                "credit": odenecek_kdv,
                "original_amount": odenecek_kdv,
                "excluded": False,
                "can_exclude": False,
            }
        )
    elif devreden_kdv > 0:
        kdv_lines.append(
            {
                "code": target_190,
                "account_name": acc_map.get(target_190, "DEVREDEN KDV"),
                "description": "Sonraki Döneme Devreden KDV",
                "debit": devreden_kdv,
                "credit": 0.0,
                "original_amount": devreden_kdv,
                "excluded": False,
                "can_exclude": False,
            }
        )

    # --- STEP 2: 7/A GİDER YANSITMA ---
    reflection_lines: list[dict[str, Any]] = []
    closing_lines: list[dict[str, Any]] = []
    group_totals: dict[str, float] = {}
    group_details: list[dict[str, Any]] = []

    for prefix, (y_code, y_name, dst_code, dst_name) in REFLECTION_MAP.items():
        matched = [a for a in accounts if a["code"].startswith(prefix) and a["debit_balance"] > 0]
        if not matched:
            continue
        amt = round(sum(a["debit_balance"] for a in matched), 2)
        group_totals[prefix] = amt
        group_details.append(
            {
                "source_group": prefix,
                "yansitma_code": y_code,
                "target_code": dst_code,
                "target_name": dst_name,
                "amount": amt,
                "sub_count": len(matched),
            }
        )
        # Yansıtma fişi: Borç dst_code / Alacak y_code
        reflection_lines.append(
            {
                "code": dst_code,
                "account_name": dst_name,
                "description": f"7/A Gider yansıtması ({prefix} → {dst_code})",
                "debit": amt,
                "credit": 0.0,
            }
        )
        reflection_lines.append(
            {
                "code": y_code,
                "account_name": y_name,
                "description": f"7/A Yansıtma hesabı ({prefix})",
                "debit": 0.0,
                "credit": amt,
            }
        )
        # Kapatma fişi: Borç y_code / Alacak sub-accounts
        closing_lines.append(
            {
                "code": y_code,
                "account_name": y_name,
                "description": f"7/A Yansıtma kapatma ({y_code})",
                "debit": amt,
                "credit": 0.0,
            }
        )
        for a in matched:
            closing_lines.append(
                {
                    "code": a["code"],
                    "account_name": a["name"],
                    "description": f"7/A Gider hesabı kapatma – {a['name']}",
                    "debit": 0.0,
                    "credit": round(a["debit_balance"], 2),
                }
            )

    # --- STEP 3: DÖNEM SONU KONTROLLER ---
    controls: list[dict[str, Any]] = []
    tot_debit_bal = round(sum(a["debit_balance"] for a in accounts), 2)
    tot_credit_bal = round(sum(a["credit_balance"] for a in accounts), 2)
    diff_bal = round(abs(tot_debit_bal - tot_credit_bal), 2)
    controls.append(
        {
            "id": "mizan_denklik",
            "title": "Mizan Borç / Alacak Denkliği",
            "status": "ok" if diff_bal < 1.0 else "error",
            "detail": (
                f"Mizan dengeli (Borç bakiyesi toplamı = Alacak bakiyesi toplamı = {tot_debit_bal:,.2f} TL)"
                if diff_bal < 1.0
                else f"Mizan farkı tespit edildi: {diff_bal:,.2f} TL"
            ),
            "action": "Fiş oluşturmaya hazır" if diff_bal < 1.0 else "Mizanı kontrol edin",
        }
    )

    kasa_bal = sum(a["debit_balance"] - a["credit_balance"] for a in accounts if a["code"].startswith("100"))
    if kasa_bal < 0:
        controls.append(
            {
                "id": "kasa_ters",
                "title": "100 Kasa Ters Bakiye",
                "status": "error",
                "detail": f"Kasa hesabı alacak bakiyesi veriyor ({kasa_bal:,.2f} TL).",
                "action": "Nakit giriş/çıkış kayıtlarını inceleyin",
            }
        )
    elif kasa_bal > 100000:
        controls.append(
            {
                "id": "kasa_adat",
                "title": "100 Kasa Yüksek Bakiye (Adat Riski)",
                "status": "warning",
                "detail": f"Kasa bakiyesi {kasa_bal:,.2f} TL. Dönem sonu adat hesaplaması gerekebilir.",
                "action": "Kasa sayımı ve adat kontrolü yapın",
            }
        )
    else:
        controls.append(
            {
                "id": "kasa_ok",
                "title": "100 Kasa Kontrolü",
                "status": "ok",
                "detail": f"Kasa bakiyesi normal aralıkta ({kasa_bal:,.2f} TL).",
                "action": "İşlem gerekmiyor",
            }
        )

    reverse_120 = [a for a in accounts if a["code"].startswith("120") and a["credit_balance"] > 0]
    reverse_320 = [a for a in accounts if a["code"].startswith("320") and a["debit_balance"] > 0]
    controls.append(
        {
            "id": "cari_ters",
            "title": "120 Alıcılar / 320 Satıcılar Ters Bakiye",
            "status": "warning" if (reverse_120 or reverse_320) else "ok",
            "detail": (
                f"{len(reverse_120)} alıcı ve {len(reverse_320)} satıcı ters bakiye veriyor (340/159 virman gerekebilir)."
                if (reverse_120 or reverse_320)
                else "120 ve 320 hesaplarında ters bakiye tespit edilmedi."
            ),
            "action": "Cari Virman modülünü aç" if (reverse_120 or reverse_320) else "Temiz",
        }
    )

    fixed_assets = sum(a["debit_balance"] for a in accounts if a["code"][:3] in ("252", "253", "254", "255", "260"))
    acc_dep = sum(a["credit_balance"] for a in accounts if a["code"][:3] in ("257", "268"))
    controls.append(
        {
            "id": "amortisman",
            "title": "Duran Varlık & Amortisman (257 / 268)",
            "status": "info",
            "detail": f"Brüt duran varlıklar {fixed_assets:,.2f} TL · Birikmiş amortisman {acc_dep:,.2f} TL. Dönem amortismanı ayrıca hesaplanmalıdır.",
            "action": "Amortisman modülünden dönem kaydı oluşturun",
        }
    )

    controls.append(
        {
            "id": "kur_degerleme",
            "title": "Dövizli Hesap Kur Değerlemesi",
            "status": "info",
            "detail": "TCMB dönem sonu alış kurlarıyla yabancı para kasa, banka ve cari hesapları kontrol edilmelidir.",
            "action": "Dövizli hesap varsa 646/656 kur farkı fişi kesin",
        }
    )

    # Assemble vouchers list for Luca Excel export
    vouchers: list[dict[str, Any]] = []
    v_no = first_voucher_no
    if include_kdv and kdv_lines:
        active_kdv_lines = [l for l in kdv_lines if not l.get("excluded")]
        if active_kdv_lines:
            vouchers.append(
                {
                    "title": "KDV Mahsup Fişi",
                    "date": voucher_date,
                    "voucher_no": v_no,
                    "doc_type": doc_type,
                    "doc_no": f"KDV-{voucher_date}",
                    "lines": active_kdv_lines,
                }
            )
            v_no += 1
    if include_reflection and reflection_lines:
        vouchers.append(
            {
                "title": "7/A Gider Yansıtma Fişi",
                "date": voucher_date,
                "voucher_no": v_no,
                "doc_type": doc_type,
                "doc_no": f"YANS-{voucher_date}",
                "lines": reflection_lines,
            }
        )
        v_no += 1
        vouchers.append(
            {
                "title": "7/A Gider Hesapları Kapatma Fişi",
                "date": voucher_date,
                "voucher_no": v_no,
                "doc_type": doc_type,
                "doc_no": f"KPT-{voucher_date}",
                "lines": closing_lines,
            }
        )

    return {
        "voucher_date": voucher_date,
        "first_voucher_no": first_voucher_no,
        "doc_type": doc_type,
        "kdv": {
            "total_391": total_391,
            "total_191": total_191,
            "total_190": total_190,
            "odenecek_kdv": odenecek_kdv,
            "devreden_kdv": devreden_kdv,
            "target_360": target_360,
            "target_360_name": acc_map.get(target_360, "ÖDENECEK KDV"),
            "target_190": target_190,
            "target_190_name": acc_map.get(target_190, "DEVREDEN KDV"),
            "lines": kdv_lines,
        },
        "reflection": {
            "total_reflected": round(sum(group_totals.values()), 2),
            "groups": group_details,
            "reflection_lines": reflection_lines,
            "closing_lines": closing_lines,
        },
        "controls": controls,
        "vouchers": vouchers,
    }


def _register_tr_font() -> str:
    """Try registering a Unicode TTF font for Turkish characters in ReportLab."""
    candidates = [
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
    ]
    for path in candidates:
        try:
            pdfmetrics.registerFont(TTFont("TRSans", path))
            bold_path = path.replace("DejaVuSans.ttf", "DejaVuSans-Bold.ttf").replace("Regular", "Bold")
            try:
                pdfmetrics.registerFont(TTFont("TRSansBold", bold_path))
            except Exception:
                pdfmetrics.registerFont(TTFont("TRSansBold", path))
            return "TRSans"
        except Exception:
            continue
    return "Helvetica"


def _fmt_tl(val: float) -> str:
    s = f"{val:,.2f}"
    return s.replace(",", "_").replace(".", ",").replace("_", ".") + " TL"


def generate_donem_sonu_pdf(firm: dict[str, Any], period: str, data: dict[str, Any]) -> bytes:
    """Generate a clean client-facing monthly Dönem Sonu PDF report."""
    font_regular = _register_tr_font()
    font_bold = "TRSansBold" if font_regular == "TRSans" else "Helvetica-Bold"

    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf, pagesize=A4, leftMargin=18 * mm, rightMargin=18 * mm, topMargin=18 * mm, bottomMargin=18 * mm
    )
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle("TRTitle", parent=styles["Title"], fontName=font_bold, fontSize=16, textColor=colors.HexColor("#1E1B4B"), alignment=0)
    h2_style = ParagraphStyle("TRH2", parent=styles["Heading2"], fontName=font_bold, fontSize=12, textColor=colors.HexColor("#4C1D95"), spaceBefore=10, spaceAfter=6)
    body_style = ParagraphStyle("TRBody", parent=styles["Normal"], fontName=font_regular, fontSize=9.5, leading=14, textColor=colors.HexColor("#1E293B"))

    elements: list[Any] = [
        Paragraph("MÜŞAVİR MASASI · AYLIK MÜKELLEF DÖNEM SONU RAPORU", title_style),
        Spacer(1, 4),
        Paragraph(
            f"<b>Firma:</b> {firm['name']}<br/>"
            f"<b>VKN / Vergi Dairesi:</b> {firm.get('vkn', '-')} · {firm.get('tax_office', '-')}<br/>"
            f"<b>Dönem:</b> {period} · <b>Fiş Tarihi:</b> {data['voucher_date']}",
            body_style,
        ),
        Spacer(1, 10),
        Paragraph("1. KDV Mahsup Özeti", h2_style),
    ]

    kdv = data["kdv"]
    summary_data = [
        ["Kalem", "Tutar"],
        ["Hesaplanan KDV (391)", _fmt_tl(kdv["total_391"])],
        ["İndirilecek KDV (191)", _fmt_tl(kdv["total_191"])],
        ["Önceki Dönem Devreden KDV (190)", _fmt_tl(kdv["total_190"])],
        [
            "Ödenecek KDV (360)" if kdv["odenecek_kdv"] > 0 else "Sonraki Döneme Devreden KDV (190)",
            _fmt_tl(kdv["odenecek_kdv"] if kdv["odenecek_kdv"] > 0 else kdv["devreden_kdv"]),
        ],
    ]
    t = Table(summary_data, colWidths=[115 * mm, 55 * mm])
    t.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#4C1D95")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), font_bold),
                ("FONTNAME", (0, 1), (-1, -2), font_regular),
                ("FONTNAME", (0, -1), (-1, -1), font_bold),
                ("BACKGROUND", (0, -1), (-1, -1), colors.HexColor("#F3E8FF")),
                ("ALIGN", (1, 0), (1, -1), "RIGHT"),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                ("PADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    elements.append(t)
    elements.append(Spacer(1, 10))
    elements.append(Paragraph("2. 7/A Gider Yansıtma Özeti", h2_style))

    refl_rows = [["Maliyet Grubu", "Yansıtma", "Hedef Hesap", "Tutar"]]
    for g in data["reflection"]["groups"]:
        refl_rows.append([g["source_group"], g["yansitma_code"], f"{g['target_code']} {g['target_name']}", _fmt_tl(g["amount"])])
    refl_rows.append(["TOPLAM YANSITILAN", "", "", _fmt_tl(data["reflection"]["total_reflected"])])

    t2 = Table(refl_rows, colWidths=[30 * mm, 25 * mm, 75 * mm, 40 * mm])
    t2.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1E1B4B")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), font_bold),
                ("FONTNAME", (0, 1), (-1, -2), font_regular),
                ("FONTNAME", (0, -1), (-1, -1), font_bold),
                ("BACKGROUND", (0, -1), (-1, -1), colors.HexColor("#EEF2FF")),
                ("ALIGN", (3, 0), (3, -1), "RIGHT"),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                ("PADDING", (0, 0), (-1, -1), 5),
                ("FONTSIZE", (0, 0), (-1, -1), 8.5),
            ]
        )
    )
    elements.append(t2)
    elements.append(Spacer(1, 10))
    elements.append(Paragraph("3. Dönem Sonu Kontroller", h2_style))

    for ctrl in data["controls"]:
        badge = "[OK]" if ctrl["status"] == "ok" else ("[UYARI]" if ctrl["status"] == "warning" else ("[HATA]" if ctrl["status"] == "error" else "[BİLGİ]"))
        elements.append(Paragraph(f"<b>{badge} {ctrl['title']}:</b> {ctrl['detail']}", body_style))

    doc.build(elements)
    return buf.getvalue()
