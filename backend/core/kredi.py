"""Kredi Karnesi (Altman Z'/Z'', DuPont, Working Capital, 12-Criterion Scorecard & Excel Report)."""
from __future__ import annotations

import io
from typing import Any

import openpyxl
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side


# Eşikler bu KRİTERLER listesinden düzenlenebilir (Müşavir Masası standart 12 kriter)
KRİTERLER = [
    {"key": "cari_oran", "label": "Cari oran", "weight": 12, "good": 1.5, "warn": 1.0, "higher_is_better": True, "fmt": "ratio", "note": "iyi: ≥ 1.5"},
    {"key": "asit_test", "label": "Asit-test oranı", "weight": 8, "good": 1.0, "warn": 0.7, "higher_is_better": True, "fmt": "ratio", "note": "iyi: ≥ 1.0"},
    {"key": "nakit_orani", "label": "Nakit oranı", "weight": 5, "good": 0.3, "warn": 0.15, "higher_is_better": True, "fmt": "ratio", "note": "iyi: ≥ 0.3"},
    {"key": "ozkaynak_aktif", "label": "Özkaynak / Aktif", "weight": 12, "good": 0.35, "warn": 0.20, "higher_is_better": True, "fmt": "pct", "note": "iyi: ≥ 0.35"},
    {"key": "yabanci_aktif", "label": "Yabancı kaynak / Aktif", "weight": 8, "good": 0.50, "warn": 0.70, "higher_is_better": False, "fmt": "pct", "note": "iyi: ≤ 0.5"},
    {"key": "net_kar_marji", "label": "Net kâr marjı", "weight": 10, "good": 0.08, "warn": 0.02, "higher_is_better": True, "fmt": "pct", "note": "iyi: ≥ 0.08"},
    {"key": "favok_marji", "label": "FAVÖK marjı", "weight": 8, "good": 0.12, "warn": 0.05, "higher_is_better": True, "fmt": "pct", "note": "iyi: ≥ 0.12"},
    {"key": "faiz_karsilama", "label": "Faiz karşılama (FAVÖK / faiz)", "weight": 8, "good": 4.0, "warn": 1.5, "higher_is_better": True, "fmt": "ratio", "note": "iyi: ≥ 4.0"},
    {"key": "net_borc_favok", "label": "Net finansal borç / FAVÖK", "weight": 8, "good": 2.5, "warn": 4.5, "higher_is_better": False, "fmt": "debt_ebitda", "note": "iyi: ≤ 2.5"},
    {"key": "alacak_gun", "label": "Alacak tahsil süresi (gün)", "weight": 5, "good": 60.0, "warn": 90.0, "higher_is_better": False, "fmt": "days", "note": "iyi: ≤ 60"},
    {"key": "calisma_sermayesi_aktif", "label": "Çalışma sermayesi / Aktif", "weight": 6, "good": 0.20, "warn": 0.05, "higher_is_better": True, "fmt": "pct", "note": "iyi: ≥ 0.2"},
    {"key": "altman_z2", "label": "Altman Z'' bölgesi", "weight": 10, "good": 2.60, "warn": 1.10, "higher_is_better": True, "fmt": "z2", "note": "Güvenli"},
]


def _net_debit(accounts: list[dict[str, Any]], prefixes: tuple[str, ...]) -> float:
    return sum(
        (a["debit_balance"] - a["credit_balance"])
        for a in accounts
        if any(a["code"].startswith(p) for p in prefixes)
    )


def _net_credit(accounts: list[dict[str, Any]], prefixes: tuple[str, ...]) -> float:
    return sum(
        (a["credit_balance"] - a["debit_balance"])
        for a in accounts
        if any(a["code"].startswith(p) for p in prefixes)
    )


def _score_criterion(val: float | None, spec: dict[str, Any]) -> int:
    if spec["fmt"] == "debt_ebitda" and val is None:
        return 100
    if val is None:
        return 0
    good = spec["good"]
    warn = spec["warn"]
    if spec["higher_is_better"]:
        if val >= good:
            return 100
        if val <= 0 and warn > 0:
            return 10
        if val >= warn:
            ratio = (val - warn) / max(good - warn, 1e-6)
            return int(round(60 + ratio * 40))
        ratio = max(0.0, val / max(warn, 1e-6))
        return int(round(ratio * 60))
    else:
        if val <= good:
            return 100
        if val <= warn:
            ratio = (warn - val) / max(warn - good, 1e-6)
            return int(round(60 + ratio * 40))
        overshoot = max(0.0, 1.0 - (val - warn) / max(warn, 1e-6))
        return int(round(overshoot * 60))


def _grade_from_score(score: float) -> tuple[str, str]:
    if score >= 90:
        return "A", "Güçlü"
    if score >= 80:
        return "A-", "İyi"
    if score >= 70:
        return "B+", "Yeterli"
    if score >= 60:
        return "B", "Orta"
    if score >= 45:
        return "C", "İzlenmeli"
    return "D", "Yüksek Risk"


def compute_kredi_karnesi(
    accounts: list[dict[str, Any]],
    period: str = "2026-09",
    annualize: bool = True,
) -> dict[str, Any]:
    """Calculate full financial scorecard, Altman Z'/Z'', DuPont & Working Capital from Tek Düzen mizan."""
    month = 12
    if "-" in period:
        try:
            m = int(period.split("-")[1])
            if 1 <= m <= 12:
                month = m
        except ValueError:
            pass
    ann_factor = (12.0 / month) if (annualize and month < 12) else 1.0

    # --- BALANCE SHEET ---
    hazir_degerler = max(0.0, _net_debit(accounts, ("100", "102", "103", "108")))
    ticari_alacaklar = max(0.0, _net_debit(accounts, ("101", "120", "121", "126")))
    stoklar = max(0.0, _net_debit(accounts, ("150", "151", "152", "153", "157")))
    donen_varliklar = max(0.0, _net_debit(accounts, ("1",)))
    duran_varliklar = max(0.0, _net_debit(accounts, ("2",)))
    toplam_aktif = max(1.0, donen_varliklar + duran_varliklar)

    kvyk = max(0.0, _net_credit(accounts, ("3",)))
    uvyk = max(0.0, _net_credit(accounts, ("4",)))
    toplam_borc = kvyk + uvyk
    mali_borclar = max(0.0, _net_credit(accounts, ("300", "303", "304", "305", "400", "405")))
    ticari_borclar = max(0.0, _net_credit(accounts, ("320", "321")))

    # --- INCOME STATEMENT ---
    brut_satislar = max(0.0, _net_credit(accounts, ("600", "601", "602")))
    satis_indirimleri = max(0.0, _net_debit(accounts, ("610", "611", "612")))
    net_satislar_raw = max(0.0, brut_satislar - satis_indirimleri)
    smm_raw = max(0.0, _net_debit(accounts, ("620", "621", "622", "623")))
    faaliyet_gider_raw = max(0.0, _net_debit(accounts, ("630", "631", "632", "710", "720", "730", "740", "750", "760", "770")))
    finansman_gider_raw = max(0.0, _net_debit(accounts, ("660", "661", "780")))
    diger_gelirler_raw = max(0.0, _net_credit(accounts, ("640", "642", "645", "646", "649", "679")))
    diger_giderler_raw = max(0.0, _net_debit(accounts, ("653", "654", "656", "659", "689")))

    ebit_raw = net_satislar_raw - smm_raw - faaliyet_gider_raw
    net_kar_raw = ebit_raw + diger_gelirler_raw - finansman_gider_raw - diger_giderler_raw

    # Estimated period depreciation (approx 10% of fixed asset cost if not separately booked in 730/770)
    est_dep_raw = max(0.0, _net_debit(accounts, ("253", "254", "255", "260")) * 0.04)
    favok_raw = ebit_raw + est_dep_raw

    # Annualized flows for turnover & Altman calculations
    net_satislar = net_satislar_raw * ann_factor
    smm = smm_raw * ann_factor
    ebit = ebit_raw * ann_factor
    favok = favok_raw * ann_factor
    finansman_gider = finansman_gider_raw * ann_factor
    net_kar = net_kar_raw * ann_factor

    # Equity (5xx + current period net profit if 590 not yet closed)
    base_equity = _net_credit(accounts, ("50", "52", "54", "57", "58", "59"))
    has_590 = any(a["code"].startswith("590") and (a["credit_balance"] > 0 or a["debit_balance"] > 0) for a in accounts)
    ozkaynak = max(1.0, base_equity + (0.0 if has_590 else net_kar_raw))
    dagitilmamis_karlar = max(0.0, _net_credit(accounts, ("540", "541", "542", "570")) + (0.0 if has_590 else max(0.0, net_kar_raw)))

    # --- CORE RATIOS ---
    calisma_sermayesi = donen_varliklar - kvyk
    cari_oran = donen_varliklar / kvyk if kvyk > 0 else 5.0
    asit_test = (donen_varliklar - stoklar) / kvyk if kvyk > 0 else 5.0
    nakit_orani = hazir_degerler / kvyk if kvyk > 0 else 5.0
    ozkaynak_aktif = ozkaynak / toplam_aktif
    yabanci_aktif = toplam_borc / toplam_aktif
    net_kar_marji = (net_kar_raw / net_satislar_raw) if net_satislar_raw > 0 else 0.0
    favok_marji = (favok_raw / net_satislar_raw) if net_satislar_raw > 0 else 0.0
    faiz_karsilama = (favok_raw / finansman_gider_raw) if finansman_gider_raw > 0 else 99.0

    net_finansal_borc = mali_borclar - hazir_degerler
    net_borc_favok: float | None = None
    if mali_borclar <= 0 or favok <= 0:
        net_borc_favok = None
    else:
        net_borc_favok = net_finansal_borc / favok

    # Cash conversion cycle (annualized flows)
    alacak_gun = (ticari_alacaklar / net_satislar * 365.0) if net_satislar > 0 else 0.0
    stok_gun = (stoklar / max(smm, 1.0) * 365.0) if smm > 0 else 0.0
    borc_gun = (ticari_borclar / max(smm, 1.0) * 365.0) if smm > 0 else 0.0
    nakit_dongusu = round(alacak_gun + stok_gun - borc_gun)
    calisma_sermayesi_aktif = calisma_sermayesi / toplam_aktif

    # --- ALTMAN Z' (Private Manufacturing) & Z'' (Non-Manufacturing / KOBİ) ---
    x1 = calisma_sermayesi / toplam_aktif
    x2 = dagitilmamis_karlar / toplam_aktif
    x3 = ebit / toplam_aktif
    x4 = ozkaynak / max(toplam_borc, 1.0)
    x5 = net_satislar / toplam_aktif

    altman_z_prime = round(0.717 * x1 + 0.847 * x2 + 3.107 * x3 + 0.420 * x4 + 0.998 * x5, 2)
    altman_z_double = round(6.56 * x1 + 3.26 * x2 + 6.72 * x3 + 1.05 * x4, 2)

    z2_zone = "Güvenli" if altman_z_double >= 2.60 else ("Gri Bölge" if altman_z_double >= 1.10 else "Riskli")
    z1_zone = "Güvenli" if altman_z_prime >= 2.90 else ("Gri Bölge" if altman_z_prime >= 1.23 else "Riskli")

    # --- DUPONT ANALYSIS ---
    aktif_devir_hizi = net_satislar / toplam_aktif
    finansal_kaldirac = toplam_aktif / ozkaynak
    roa = net_kar / toplam_aktif
    roe = net_kar / ozkaynak

    metric_values = {
        "cari_oran": cari_oran,
        "asit_test": asit_test,
        "nakit_orani": nakit_orani,
        "ozkaynak_aktif": ozkaynak_aktif,
        "yabanci_aktif": yabanci_aktif,
        "net_kar_marji": net_kar_marji,
        "favok_marji": favok_marji,
        "faiz_karsilama": faiz_karsilama,
        "net_borc_favok": net_borc_favok,
        "alacak_gun": alacak_gun,
        "calisma_sermayesi_aktif": calisma_sermayesi_aktif,
        "altman_z2": altman_z_double,
    }

    scorecard_rows = []
    weighted_sum = 0.0
    total_weight = 0
    for spec in KRİTERLER:
        val = metric_values[spec["key"]]
        score = _score_criterion(val, spec)
        weighted_sum += score * spec["weight"]
        total_weight += spec["weight"]

        if spec["fmt"] == "pct":
            display = f"%{(val or 0.0) * 100:.1f}".replace(".", ",")
        elif spec["fmt"] == "days":
            display = f"{int(round(val or 0.0))}"
        elif spec["fmt"] == "debt_ebitda":
            display = "—" if val is None else f"{val:.2f}".replace(".", ",")
        elif spec["fmt"] == "z2":
            display = f"{(val or 0.0):.2f}".replace(".", ",")
        else:
            display = f"{(val or 0.0):.2f}".replace(".", ",")

        note = spec["note"]
        if spec["key"] == "net_borc_favok" and val is None:
            note = "mali borç yok / FAVÖK ≤ 0"
        elif spec["key"] == "altman_z2":
            note = z2_zone

        scorecard_rows.append(
            {
                "key": spec["key"],
                "label": spec["label"],
                "value": round(val, 4) if val is not None else None,
                "display": display,
                "score": score,
                "weight": spec["weight"],
                "note": note,
                "status": "good" if score >= 80 else ("warn" if score >= 55 else "bad"),
            }
        )

    total_score = int(round(weighted_sum / max(total_weight, 1)))
    grade, grade_label = _grade_from_score(total_score)

    # Risk signals
    risks: list[dict[str, str]] = []
    if cari_oran < 1.2:
        risks.append({"level": "high", "title": "Düşük Likidite Riski", "detail": f"Cari oran {cari_oran:.2f} seviyesinde; kısa vadeli borç ödeme baskısı var."})
    if yabanci_aktif > 0.65:
        risks.append({"level": "high", "title": "Yüksek Borçluluk", "detail": f"Yabancı kaynak/Aktif oranı %{yabanci_aktif*100:.1f} ile yüksek kaldıraç gösteriyor."})
    if alacak_gun > 75:
        risks.append({"level": "medium", "title": "Tahsilat Süresi Uzamış", "detail": f"Ortalama alacak tahsil süresi {int(round(alacak_gun))} gün."})
    if nakit_dongusu > 90:
        risks.append({"level": "medium", "title": "Nakit Döngüsü Uzun", "detail": f"Nakit dönüşüm süresi {nakit_dongusu} gün; işletme sermayesi ihtiyacı artabilir."})
    if not risks:
        risks.append({"level": "ok", "title": "Kritik Finansal Risk Tespit Edilmedi", "detail": "Likidite, kârlılık ve sermaye yapısı eşik değerlerin üzerinde seyrediyor."})

    return {
        "period": period,
        "annualized": annualize,
        "annualization_factor": round(ann_factor, 3),
        "summary": {
            "grade": grade,
            "score": total_score,
            "grade_label": grade_label,
            "altman_z2": altman_z_double,
            "altman_z2_zone": z2_zone,
            "altman_z1": altman_z_prime,
            "altman_z1_zone": z1_zone,
            "cari_oran": round(cari_oran, 2),
            "nakit_dongusu": nakit_dongusu,
        },
        "scorecard": scorecard_rows,
        "dupont": {
            "net_kar_marji_pct": round(net_kar_marji * 100, 2),
            "aktif_devir_hizi": round(aktif_devir_hizi, 2),
            "finansal_kaldirac": round(finansal_kaldirac, 2),
            "roa_pct": round(roa * 100, 2),
            "roe_pct": round(roe * 100, 2),
            "brut_kar_marji_pct": round(((net_satislar_raw - smm_raw) / net_satislar_raw * 100) if net_satislar_raw > 0 else 0.0, 2),
            "favok_marji_pct": round(favok_marji * 100, 2),
        },
        "altman": {
            "z2": altman_z_double,
            "z2_zone": z2_zone,
            "z1": altman_z_prime,
            "z1_zone": z1_zone,
            "components": [
                {"code": "X1", "name": "Çalışma Sermayesi / Aktif", "value": round(x1, 4), "w_z2": 6.56, "contrib_z2": round(6.56 * x1, 2)},
                {"code": "X2", "name": "Dağıtılmamış Kârlar / Aktif", "value": round(x2, 4), "w_z2": 3.26, "contrib_z2": round(3.26 * x2, 2)},
                {"code": "X3", "name": "FVÖK (EBIT) / Aktif", "value": round(x3, 4), "w_z2": 6.72, "contrib_z2": round(6.72 * x3, 2)},
                {"code": "X4", "name": "Özkaynak / Toplam Borç", "value": round(x4, 4), "w_z2": 1.05, "contrib_z2": round(1.05 * x4, 2)},
                {"code": "X5", "name": "Net Satışlar / Aktif (Z')", "value": round(x5, 4), "w_z2": 0.0, "contrib_z2": 0.0},
            ],
        },
        "working_capital": {
            "donen_varliklar": round(donen_varliklar, 2),
            "kvyk": round(kvyk, 2),
            "net_calisma_sermayesi": round(calisma_sermayesi, 2),
            "hazir_degerler": round(hazir_degerler, 2),
            "ticari_alacaklar": round(ticari_alacaklar, 2),
            "stoklar": round(stoklar, 2),
            "ticari_borclar": round(ticari_borclar, 2),
            "alacak_gun": int(round(alacak_gun)),
            "stok_gun": int(round(stok_gun)),
            "borc_gun": int(round(borc_gun)),
            "nakit_dongusu": nakit_dongusu,
            "risks": risks,
        },
        "aggregates": {
            "toplam_aktif": round(toplam_aktif, 2),
            "ozkaynak": round(ozkaynak, 2),
            "toplam_borc": round(toplam_borc, 2),
            "net_satislar": round(net_satislar, 2),
            "favok": round(favok, 2),
            "net_kar": round(net_kar, 2),
        },
    }


def build_kredi_excel(firm_name: str, report: dict[str, Any]) -> bytes:
    """Export Kredi Karnesi (Scorecard, DuPont & Altman) to styled Excel workbook."""
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Finansal Karne"

    header_fill = PatternFill("solid", fgColor="1E1B4B")
    sub_fill = PatternFill("solid", fgColor="EDE9FE")
    good_fill = PatternFill("solid", fgColor="DCFCE7")
    warn_fill = PatternFill("solid", fgColor="FEF3C7")
    thin = Side(style="thin", color="CBD5E1")
    border = Border(left=thin, right=thin, top=thin, bottom=thin)

    ws.merge_cells("A1:E1")
    ws["A1"] = f"KREDİ KARNESİ (ALTMAN · DUPONT) — {firm_name} ({report['period']})"
    ws["A1"].font = Font(name="Calibri", size=12, bold=True, color="FFFFFF")
    ws["A1"].fill = header_fill
    ws.row_dimensions[1].height = 26

    s = report["summary"]
    ws.append(["Kredi Notu", f"{s['grade']} ({s['score']}/100) — {s['grade_label']}", "Altman Z''", s["altman_z2"], s["altman_z2_zone"]])
    ws.append(["Altman Z'", f"{s['altman_z1']} ({s['altman_z1_zone']})", "Cari Oran / Nakit Döngüsü", s["cari_oran"], f"{s['nakit_dongusu']} gün"])
    ws.append([])

    ws.append(["Kriter", "Değer", "Puan", "Ağırlık", "Not"])
    for c in range(1, 6):
        cell = ws.cell(row=5, column=c)
        cell.font = Font(bold=True)
        cell.fill = sub_fill
        cell.border = border

    row_i = 6
    for item in report["scorecard"]:
        ws.append([item["label"], item["display"], item["score"], item["weight"], item["note"]])
        fill = good_fill if item["status"] == "good" else (warn_fill if item["status"] == "warn" else None)
        for c in range(1, 6):
            cell = ws.cell(row=row_i, column=c)
            cell.border = border
            if fill:
                cell.fill = fill
            if c in (2, 3, 4):
                cell.alignment = Alignment(horizontal="right")
        row_i += 1

    for col, w in zip("ABCDE", [34, 16, 10, 10, 26]):
        ws.column_dimensions[col].width = w

    # Sheet 2: DuPont & Altman
    ws2 = wb.create_sheet("DuPont ve Altman")
    ws2.append(["DuPont Analizi", "Değer"])
    for k, label in [
        ("net_kar_marji_pct", "Net Kâr Marjı (%)"),
        ("brut_kar_marji_pct", "Brüt Kâr Marjı (%)"),
        ("favok_marji_pct", "FAVÖK Marjı (%)"),
        ("aktif_devir_hizi", "Aktif Devir Hızı"),
        ("finansal_kaldirac", "Finansal Kaldıraç"),
        ("roa_pct", "Aktif Kârlılığı — ROA (%)"),
        ("roe_pct", "Özkaynak Kârlılığı — ROE (%)"),
    ]:
        ws2.append([label, report["dupont"][k]])

    ws2.append([])
    ws2.append(["Altman Bileşeni", "Açıklama", "Değer", "Z'' Ağırlık", "Z'' Katkı"])
    for comp in report["altman"]["components"]:
        ws2.append([comp["code"], comp["name"], comp["value"], comp["w_z2"], comp["contrib_z2"]])
    for col, w in zip("ABCDE", [26, 30, 14, 14, 14]):
        ws2.column_dimensions[col].width = w

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()
