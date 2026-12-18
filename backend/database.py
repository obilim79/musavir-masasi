"""SQLite database initialization and realistic Turkish accounting seed data."""
from __future__ import annotations

import json
import os
import sqlite3
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
UPLOADS_DIR = DATA_DIR / "uploads"
DB_PATH = DATA_DIR / "musavir_masasi.db"

DATA_DIR.mkdir(parents=True, exist_ok=True)
UPLOADS_DIR.mkdir(parents=True, exist_ok=True)


def get_connection() -> sqlite3.Connection:
    conn = sqlite3.connect(str(DB_PATH), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA foreign_keys=ON;")
    return conn


@contextmanager
def db_session():
    conn = get_connection()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db() -> None:
    with db_session() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS app_settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS firms (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                short_name TEXT NOT NULL,
                vkn TEXT NOT NULL DEFAULT '',
                tax_office TEXT NOT NULL DEFAULT '',
                firm_type TEXT NOT NULL DEFAULT 'LTD',
                sector TEXT NOT NULL DEFAULT 'Genel',
                phone TEXT NOT NULL DEFAULT '',
                email TEXT NOT NULL DEFAULT '',
                address TEXT NOT NULL DEFAULT '',
                is_demo INTEGER NOT NULL DEFAULT 0,
                responsibilities_json TEXT NOT NULL DEFAULT '[]',
                monthly_fee REAL NOT NULL DEFAULT 0,
                doc_expiries_json TEXT NOT NULL DEFAULT '[]',
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS accounts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                firm_id INTEGER NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
                period TEXT NOT NULL DEFAULT '2026-09',
                code TEXT NOT NULL,
                name TEXT NOT NULL,
                debit REAL NOT NULL DEFAULT 0,
                credit REAL NOT NULL DEFAULT 0,
                debit_balance REAL NOT NULL DEFAULT 0,
                credit_balance REAL NOT NULL DEFAULT 0,
                is_sub INTEGER NOT NULL DEFAULT 0,
                source TEXT NOT NULL DEFAULT 'demo',
                UNIQUE(firm_id, period, code)
            );

            CREATE TABLE IF NOT EXISTS kronos_invoices (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                firm_id INTEGER NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
                period TEXT NOT NULL DEFAULT '2026-09',
                date TEXT NOT NULL,
                doc_no TEXT NOT NULL,
                vkn TEXT NOT NULL DEFAULT '',
                counterparty TEXT NOT NULL,
                doc_type TEXT NOT NULL,
                direction TEXT NOT NULL DEFAULT 'alis',
                subtotal REAL NOT NULL DEFAULT 0,
                vat_rate REAL NOT NULL DEFAULT 20,
                vat_amount REAL NOT NULL DEFAULT 0,
                total_amount REAL NOT NULL DEFAULT 0,
                suggested_account TEXT NOT NULL DEFAULT '',
                suggested_account_name TEXT NOT NULL DEFAULT '',
                counter_account TEXT NOT NULL DEFAULT '',
                status TEXT NOT NULL DEFAULT 'bekliyor',
                match_reason TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS kronos_learned_rules (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                firm_id INTEGER NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
                match_key TEXT NOT NULL,
                match_type TEXT NOT NULL DEFAULT 'vkn',
                account_code TEXT NOT NULL,
                account_name TEXT NOT NULL DEFAULT '',
                counter_account TEXT NOT NULL DEFAULT '',
                direction TEXT NOT NULL DEFAULT 'alis',
                usage_count INTEGER NOT NULL DEFAULT 1,
                updated_at TEXT NOT NULL,
                UNIQUE(firm_id, match_key, direction)
            );

            CREATE TABLE IF NOT EXISTS bank_transactions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                firm_id INTEGER NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
                period TEXT NOT NULL DEFAULT '2026-09',
                bank_name TEXT NOT NULL,
                bank_account_code TEXT NOT NULL DEFAULT '102.01',
                date TEXT NOT NULL,
                description TEXT NOT NULL,
                counterparty TEXT NOT NULL DEFAULT '',
                amount REAL NOT NULL,
                matched_account TEXT NOT NULL DEFAULT '',
                matched_account_name TEXT NOT NULL DEFAULT '',
                match_status TEXT NOT NULL DEFAULT 'unmatched',
                virman_pair_id INTEGER,
                note TEXT NOT NULL DEFAULT ''
            );

            CREATE TABLE IF NOT EXISTS buro_tracking (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                firm_id INTEGER NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
                period TEXT NOT NULL,
                docs_received INTEGER NOT NULL DEFAULT 0,
                entries_done INTEGER NOT NULL DEFAULT 0,
                kdv_filed INTEGER NOT NULL DEFAULT 0,
                muhs_filed INTEGER NOT NULL DEFAULT 0,
                accrual_sent INTEGER NOT NULL DEFAULT 0,
                notes TEXT NOT NULL DEFAULT '',
                updated_at TEXT NOT NULL,
                UNIQUE(firm_id, period)
            );

            CREATE TABLE IF NOT EXISTS buro_fees (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                firm_id INTEGER NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
                period TEXT NOT NULL,
                amount REAL NOT NULL DEFAULT 0,
                paid_amount REAL NOT NULL DEFAULT 0,
                status TEXT NOT NULL DEFAULT 'odenmedi',
                paid_date TEXT NOT NULL DEFAULT '',
                note TEXT NOT NULL DEFAULT '',
                UNIQUE(firm_id, period)
            );

            CREATE TABLE IF NOT EXISTS mukellef_requests (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                firm_id INTEGER NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
                title TEXT NOT NULL,
                description TEXT NOT NULL DEFAULT '',
                due_date TEXT NOT NULL DEFAULT '',
                status TEXT NOT NULL DEFAULT 'bekliyor',
                uploaded_file_name TEXT NOT NULL DEFAULT '',
                uploaded_file_path TEXT NOT NULL DEFAULT '',
                uploaded_at TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS mukellef_summaries (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                firm_id INTEGER NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
                period_label TEXT NOT NULL,
                due_date TEXT NOT NULL,
                items_json TEXT NOT NULL DEFAULT '[]',
                note TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS mukellef_messages (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                firm_id INTEGER NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
                sender TEXT NOT NULL,
                body TEXT NOT NULL,
                sent_at TEXT NOT NULL,
                seen INTEGER NOT NULL DEFAULT 1
            );
            """
        )

        # Seed only if empty
        firm_count = conn.execute("SELECT COUNT(*) FROM firms").fetchone()[0]
        if firm_count == 0:
            _seed_demo_data(conn)


def _seed_demo_data(conn: sqlite3.Connection) -> None:
    now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    # Default app settings
    settings = {
        "office_name": "Özdemir Mali Müşavirlik",
        "advisor_name": "Murat ÖZDEMİR",
        "active_firm_id": "1",
        "active_period": "2026-09",
        "version": "v1.9.14",
    }
    for k, v in settings.items():
        conn.execute(
            "INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)", (k, v)
        )

    # 1. Seed 5 realistic clients matching the screenshots
    firms = [
        (
            "ÖRNEK MOBİLYA LTD. ŞTİ. (Örnek)",
            "ÖRNEK MOBİLYA LTD. ŞTİ.",
            "6480521940",
            "İnegöl Vergi Dairesi",
            "LTD",
            "Mobilya İmalatı",
            "905321112233",
            "muhasebe@ornekmobilya.com.tr",
            "Organize Sanayi Bölgesi 2. Cad. No:18 İnegöl / Bursa",
            1,
            json.dumps(["KDV 1", "MuhSGK", "Geçici Vergi", "Kurumlar", "e-Defter"]),
            7500.0,
            json.dumps([
                {"label": "Kapasite Raporu", "expiry": "2026-12-15"},
                {"label": "Mali Mühür", "expiry": "2027-04-20"},
            ]),
            now,
        ),
        (
            "ÖRNEK – AYŞE YILMAZ (Kuaför)",
            "AYŞE YILMAZ (Kuaför)",
            "14285796312",
            "Nilüfer Vergi Dairesi",
            "SAHIS",
            "Hizmet / Kuaför",
            "905334445566",
            "ayse.yilmaz@ornek.com",
            "FSM Bulvarı No:42/A Nilüfer / Bursa",
            1,
            json.dumps(["KDV 1", "MuhSGK"]),
            2800.0,
            json.dumps([{"label": "e-İmza", "expiry": "2026-11-28"}]),
            now,
        ),
        (
            "ÖRNEK – MEHMET DEMİR (Basit usul)",
            "MEHMET DEMİR (Basit usul)",
            "28941563208",
            "Osmangazi Vergi Dairesi",
            "BASIT_USUL",
            "Perakende / Esnaf",
            "905357778899",
            "mehmet.demir@ornek.com",
            "Altıparmak Cad. No:112 Osmangazi / Bursa",
            1,
            json.dumps(["Yıllık Gelir"]),
            1250.0,
            json.dumps([]),
            now,
        ),
        (
            "ÖRNEK – BETA İNŞAAT A.Ş.",
            "BETA İNŞAAT A.Ş.",
            "1670489215",
            "Çekirge Vergi Dairesi",
            "AS",
            "İnşaat & Taahhüt",
            "905328889900",
            "finans@betainsaat.com.tr",
            "Odunluk Mah. Akademi Cad. No:8 Nilüfer / Bursa",
            1,
            json.dumps(["KDV 1", "KDV 2", "MuhSGK", "Geçici Vergi"]),
            9500.0,
            json.dumps([
                {"label": "e-Defter Berat", "expiry": "2026-10-31"},
                {"label": "Sanayi Sicil", "expiry": "2027-01-15"},
            ]),
            now,
        ),
        (
            "ÖRNEK – ALFA GIDA LTD. ŞTİ.",
            "ALFA GIDA LTD. ŞTİ.",
            "0520987412",
            "Yıldırım Vergi Dairesi",
            "LTD",
            "Gıda Toptan & Dağıtım",
            "905325556677",
            "muhasebe@alfagida.com.tr",
            "Ankara Yolu 6. Km No:204 Yıldırım / Bursa",
            1,
            json.dumps(["KDV 1", "MuhSGK"]),
            5000.0,
            json.dumps([{"label": "Mali Mühür", "expiry": "2027-06-10"}]),
            now,
        ),
    ]

    for f in firms:
        conn.execute(
            """
            INSERT INTO firms (
                name, short_name, vkn, tax_office, firm_type, sector,
                phone, email, address, is_demo, responsibilities_json,
                monthly_fee, doc_expiries_json, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            f,
        )

    # 2. Seed 56+ Tek Düzen Hesap Planı & balanced Mizan for Firm 1 (ÖRNEK MOBİLYA LTD. ŞTİ.)
    # Crafted so:
    # - 391.01.001 credit_balance = 96,300.00
    # - 191.01.001 debit_balance  = 64,800.00
    # - 190.01     debit_balance  = 0.00  -> KDV Mahsup Ödenecek KDV (360.01) = 31,500.00 TL!
    # - Cari Oran ≈ 2.72, Asit-Test ≈ 1.90, Nakit Oranı ≈ 0.82, Net Kâr Marjı ≈ 33.2%,
    #   FAVÖK Marjı ≈ 33.0%, Faiz Karşılama ≈ 42.18, Alacak Tahsil ≈ 49 gün,
    #   Altman Z'' ≈ 13.86 (Güvenli), Altman Z' ≈ 6.69 (Güvenli), Grade A (100/100)!
    mizan_rows = [
        # (code, name, debit, credit)
        # 100-108 Hazır Değerler -> Net = 1,231,000 (Nakit Oranı = 1,231,000 / 1,501,300 = 0.82)
        ("100.01.001", "MERKEZ TL KASA", 645000.0, 500000.0),
        ("101.01.001", "PORTFÖYDEKİ ALINAN ÇEKLER", 480000.0, 290000.0),
        ("102.01.001", "ZİRAAT BANKASI TL HESABI", 2850000.0, 2320000.0),
        ("102.02.001", "İŞ BANKASI TL HESABI", 1960000.0, 1580000.0),
        ("102.03.001", "GARANTİ BBVA TL HESABI", 890000.0, 714000.0),
        ("108.01.001", "KREDİ KARTI POS SLİP ALACAKLARI", 310000.0, 310000.0),
        # 120 Alıcılar -> Net Ticari Alacaklar (101+120+121) = 190,000 + 945,000 = 1,135,000 (~49 gün!)
        ("120.01.001", "ÖRNEK MÜŞTERİ A.Ş.", 1420000.0, 1020000.0),
        ("120.01.002", "ANADOLU MOBİLYA PAZ. LTD. ŞTİ.", 980000.0, 680000.0),
        ("120.01.003", "EGE YAPI MARKET A.Ş.", 540000.0, 385000.0),
        ("120.01.004", "MARMARA DEKORASYON LTD.", 310000.0, 220000.0),
        ("121.01.001", "ALACAK SENETLERİ", 180000.0, 180000.0),
        ("136.01.001", "DİĞER ÇEŞİTLİ ALACAKLAR", 420000.0, 10000.0),
        # 150-153 Stoklar -> Net = 1,230,000 (Asit-Test = (4,085,800 - 1,230,000)/1,501,300 = 1.90!)
        ("150.01.001", "MDF VE KERESTE HAMMADDELERİ", 1120000.0, 690000.0),
        ("150.01.002", "SÜNGER VE KUMAŞ MALZEMELERİ", 480000.0, 340000.0),
        ("151.01.001", "YARI MAMULLER – ÜRETİM", 260000.0, 180000.0),
        ("152.01.001", "MAMUL MOBİLYALAR", 1640000.0, 1210000.0),
        ("153.01.001", "TİCARİ MALLAR – AKSESUAR", 410000.0, 260000.0),
        # 180-191 Diğer Dönen Varlıklar
        ("180.01.001", "GELECEK AYLARA AİT GİDERLER", 45000.0, 30000.0),
        ("190.01", "DEVREDEN KDV", 0.0, 0.0),
        ("191.01.001", "İNDİRİLECEK KDV %20", 64800.0, 0.0),
        ("193.01.001", "PEŞİN ÖDENEN VERGİ VE FONLAR", 39000.0, 39000.0),
        # 250-268 Duran Varlıklar -> Net = 1,195,000 (Toplam Aktif = 5,280,800)
        ("253.01.001", "CNC VE AHŞAP İŞLEME MAKİNELERİ", 980000.0, 0.0),
        ("254.01.001", "TİCARİ TAŞITLAR (34 ÖRN 2026)", 490000.0, 0.0),
        ("255.01.001", "OFİS DEMİRBAŞLARI VE BİLGİSAYARLAR", 185000.0, 0.0),
        ("257.01.001", "BİRİKMİŞ AMORTİSMANLAR (-)", 0.0, 520000.0),
        ("260.01.001", "YAZILIM VE MARKA HAKLARI", 90000.0, 0.0),
        ("268.01.001", "MADDİ OLMAYAN DURAN VARLIK AMORT. (-)", 0.0, 30000.0),
        # 320-391 Kısa Vadeli Yabancı Kaynaklar -> Net = 1,501,300
        # Cari Oran = 4,085,800 / 1,501,300 = 2.721!
        ("320.01.014", "KAYA KERESTE LTD. ŞTİ.", 920000.0, 1405000.0),
        ("320.01.018", "MARMARA SÜNGER A.Ş.", 640000.0, 1030000.0),
        ("320.01.022", "BURSA HIRDAVAT SAN. LTD. ŞTİ.", 380000.0, 625000.0),
        ("321.01.001", "BORÇ SENETLERİ", 120000.0, 120000.0),
        ("335.01.001", "PERSONELE BORÇLAR", 610000.0, 755000.0),
        ("360.01", "ÖDENECEK KDV", 210000.0, 210000.0),
        ("360.02.001", "ÖDENECEK GELİR VERGİSİ STOPAJI", 180000.0, 238000.0),
        ("361.01.001", "ÖDENECEK SGK PRİMLERİ", 410000.0, 492000.0),
        ("370.01.001", "DÖNEM KÂRI VERGİ KARŞILIĞI", 0.0, 0.0),
        ("391.01.001", "HESAPLANAN KDV %20", 0.0, 96300.0),
        # 472 Uzun Vadeli Yabancı Kaynaklar -> 165,000 (Toplam Borç = 1,666,300 -> 31.6% of Aktif)
        ("472.01.001", "KIDEM TAZMİNATI KARŞILIĞI", 0.0, 165000.0),
        # 500-570 Özkaynaklar -> Base = 1,509,500 + Dönem Kârı (2,105,000) = 3,614,500!
        # Total Liabilities + Equity = 1,501,300 + 165,000 + 3,614,500 = 5,280,800 (EXACT BALANCE!)
        ("500.01.001", "ÖDENMİŞ SERMAYE", 0.0, 1000000.0),
        ("540.01.001", "YASAL YEDEKLER", 0.0, 145000.0),
        ("570.01.001", "GEÇMİŞ YILLAR KÂRLARI", 0.0, 364500.0),
        # 600-611 Gelirler (9 Aylık: Net Satış = 6,340,000 -> Yıllıklandırılmış = 8,453,333)
        ("600.01.001", "YURTİÇİ MOBİLYA SATIŞLARI (%20)", 0.0, 4860000.0),
        ("600.01.002", "YURTİÇİ AKSESUAR SATIŞLARI (%20)", 0.0, 920000.0),
        ("601.01.001", "YURTDIŞI SATIŞLAR (İHRACAT)", 0.0, 670000.0),
        ("610.01.001", "SATIŞTAN İADELER (-)", 65000.0, 0.0),
        ("611.01.001", "SATIŞ İSKONTOLARI (-)", 45000.0, 0.0),
        # 620-621 Satışların Maliyeti (2,590,000)
        ("620.01.001", "SATILAN MAMULLER MALİYETİ", 2180000.0, 0.0),
        ("621.01.001", "SATILAN TİCARİ MALLAR MALİYETİ", 410000.0, 0.0),
        # 642 Faiz Gelirleri (65,000)
        ("642.01.001", "FAİZ VE MEVDUAT GELİRLERİ", 0.0, 65000.0),
        # 710-780 7/A Maliyet & Faaliyet Giderleri (Total = 1,710,000)
        # Net Kâr = 6,340,000 + 65,000 - 2,590,000 - 1,710,000 = 2,105,000!
        # Net Kâr Marjı = 2,105,000 / 6,340,000 = 33.20%!
        ("710.01.001", "DİREKT İLK MADDE VE MALZEME GİDERLERİ", 540000.0, 0.0),
        ("720.01.001", "DİREKT İŞÇİLİK GİDERLERİ", 295000.0, 0.0),
        ("730.01.001", "GENEL ÜRETİM GİDERLERİ – ELEKTRİK & BAKIM", 195000.0, 0.0),
        ("760.01.001", "PAZARLAMA SATIŞ VE DAĞITIM GİDERLERİ", 215000.0, 0.0),
        ("770.01.001", "GENEL YÖNETİM – PERSONEL ÜCRETLERİ", 245000.0, 0.0),
        ("770.01.002", "GENEL YÖNETİM – KİRA VE OFİS GİDERLERİ", 115000.0, 0.0),
        ("770.01.003", "GENEL YÖNETİM – MALİ MÜŞAVİRLİK & DANIŞMANLIK", 55000.0, 0.0),
        ("780.01.001", "BANKA KOMİSYON VE İŞLETİM GİDERLERİ", 18000.0, 0.0),
        ("780.01.002", "TEMİNAT VE FİNANSMAN FAİZ GİDERLERİ", 32000.0, 0.0),
    ]

    for code, name, debit, credit in mizan_rows:
        dbal = max(0.0, round(debit - credit, 2))
        cbal = max(0.0, round(credit - debit, 2))
        is_sub = 1 if "." in code else 0
        conn.execute(
            """
            INSERT INTO accounts (
                firm_id, period, code, name, debit, credit,
                debit_balance, credit_balance, is_sub, source
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (1, "2026-09", code, name, debit, credit, dbal, cbal, is_sub, "demo"),
        )

    # Also seed basic accounts for Alfa Gıda (Firm 5) so switching firms works seamlessly
    alfa_accounts = [
        ("100.01", "MERKEZ KASA", 185000.0, 120000.0),
        ("102.01", "ZİRAAT BANKASI", 920000.0, 640000.0),
        ("120.01", "ALICILAR", 640000.0, 410000.0),
        ("153.01", "TİCARİ MALLAR (GIDA)", 820000.0, 510000.0),
        ("190.01", "DEVREDEN KDV", 4200.0, 0.0),
        ("191.01.001", "İNDİRİLECEK KDV %10", 42500.0, 0.0),
        ("254.01", "TAŞITLAR", 340000.0, 0.0),
        ("257.01", "BİRİKMİŞ AMORTİSMANLAR", 0.0, 110000.0),
        ("320.01", "SATICILAR", 420000.0, 765000.0),
        ("360.01", "ÖDENECEK KDV", 0.0, 0.0),
        ("391.01.001", "HESAPLANAN KDV %10", 0.0, 59045.67),
        ("500.01", "SERMAYE", 0.0, 500000.0),
        ("600.01", "YURTİÇİ GIDA SATIŞLARI", 0.0, 1850000.0),
        ("621.01", "SATILAN TİCARİ MALLAR MALİYETİ", 1290000.0, 0.0),
        ("760.01", "PAZARLAMA DAĞITIM GİDERLERİ", 132000.0, 0.0),
        ("770.01", "GENEL YÖNETİM GİDERLERİ", 185000.0, 0.0),
        ("780.01", "FİNANSMAN GİDERLERİ", 22000.0, 0.0),
    ]
    for code, name, debit, credit in alfa_accounts:
        dbal = max(0.0, round(debit - credit, 2))
        cbal = max(0.0, round(credit - debit, 2))
        conn.execute(
            """
            INSERT INTO accounts (
                firm_id, period, code, name, debit, credit,
                debit_balance, credit_balance, is_sub, source
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (5, "2026-09", code, name, debit, credit, dbal, cbal, 1, "demo"),
        )

    # 3. Seed Kronos learned rules for Firm 1
    learned = [
        ("5410098214", "vkn", "150.01.001", "MDF VE KERESTE HAMMADDELERİ", "320.01.014", "alis", 14),
        ("6120458931", "vkn", "150.01.002", "SÜNGER VE KUMAŞ MALZEMELERİ", "320.01.018", "alis", 9),
        ("1910234588", "vkn", "730.01.001", "GENEL ÜRETİM GİDERLERİ – ELEKTRİK & BAKIM", "320.01.022", "alis", 6),
        ("7320145690", "vkn", "600.01.001", "YURTİÇİ MOBİLYA SATIŞLARI (%20)", "120.01.001", "satis", 22),
        ("UTTS", "keyword", "760.01.001", "PAZARLAMA SATIŞ VE DAĞITIM GİDERLERİ", "320.01.022", "alis", 11),
        ("KOMİSYON", "keyword", "780.01.001", "BANKA KOMİSYON VE İŞLETİM GİDERLERİ", "102.01.001", "alis", 18),
    ]
    for mk, mt, ac, an, ca, dr, uc in learned:
        conn.execute(
            """
            INSERT INTO kronos_learned_rules (
                firm_id, match_key, match_type, account_code, account_name,
                counter_account, direction, usage_count, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (1, mk, mt, ac, an, ca, dr, uc, now),
        )

    # 4. Seed realistic Kronos Invoices for Firm 1 (2026-09)
    invoices = [
        ("2026-09-04", "KYK202600000412", "5410098214", "KAYA KERESTE LTD. ŞTİ.", "e-Fatura Alış", "alis", 82500.0, 20, 16500.0, 99000.0, "150.01.001", "MDF VE KERESTE HAMMADDELERİ", "320.01.014", "hazir", "Öğrenilen VKN eşleşmesi (14x)"),
        ("2026-09-07", "MRS202600001189", "6120458931", "MARMARA SÜNGER A.Ş.", "e-Fatura Alış", "alis", 46000.0, 20, 9200.0, 55200.0, "150.01.002", "SÜNGER VE KUMAŞ MALZEMELERİ", "320.01.018", "hazir", "Öğrenilen VKN eşleşmesi (9x)"),
        ("2026-09-10", "OM2026000000841", "7320145690", "ÖRNEK MÜŞTERİ A.Ş.", "e-Fatura Satış", "satis", 125000.0, 20, 25000.0, 150000.0, "600.01.001", "YURTİÇİ MOBİLYA SATIŞLARI (%20)", "120.01.001", "kaydedildi", "Luca'ya aktarıldı · Fiş #14"),
        ("2026-09-14", "EAR202600009914", "3890124756", "ULUSOY AMBALAJ SAN. LTD.", "e-Arşiv Alış", "alis", 14200.0, 20, 2840.0, 17040.0, "", "", "", "bekliyor", "Yeni cari — hesap seçiminiz bekleniyor"),
        ("2026-09-18", "UTT202600004812", "8110023941", "OPET PETROLCÜLÜK A.Ş. (UTTS)", "UTTS Akaryakıt", "alis", 8450.0, 20, 1690.0, 10140.0, "760.01.001", "PAZARLAMA SATIŞ VE DAĞITIM GİDERLERİ", "320.01.022", "hazir", "UTTS Akaryakıt kuralı eşleşti"),
        ("2026-09-21", "SMM202600000092", "49218475210", "SMMM MURAT ÖZDEMİR", "e-SMM Alış", "alis", 7500.0, 20, 1500.0, 9000.0, "770.01.003", "GENEL YÖNETİM – MALİ MÜŞAVİRLİK & DANIŞMANLIK", "320.01.022", "hazir", "e-SMM müşavirlik kuralı"),
        ("2026-09-24", "OM2026000000865", "4020918472", "ANADOLU MOBİLYA PAZ. LTD. ŞTİ.", "e-Fatura Satış", "satis", 92000.0, 20, 18400.0, 110400.0, "600.01.001", "YURTİÇİ MOBİLYA SATIŞLARI (%20)", "120.01.002", "hazir", "Cari ünvan eşleşmesi"),
        ("2026-09-27", "EGD202600007721", "9050128834", "AKDENİZ LOJİSTİK NAKLİYAT", "e-Arşiv Alış", "alis", 9800.0, 20, 1960.0, 11760.0, "", "", "", "bekliyor", "Eşleşme bulunamadı — onay bekliyor"),
    ]
    for inv in invoices:
        conn.execute(
            """
            INSERT INTO kronos_invoices (
                firm_id, period, date, doc_no, vkn, counterparty, doc_type,
                direction, subtotal, vat_rate, vat_amount, total_amount,
                suggested_account, suggested_account_name, counter_account,
                status, match_reason, created_at
            ) VALUES (1, '2026-09', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (*inv, now),
        )

    # 5. Seed Bank Statement Transactions (matching the Hero Card!)
    bank_rows = [
        ("Ziraat Bankası", "102.01.001", "2026-09-05", "EFT GELEN – ÖRNEK MÜŞTERİ A.Ş.", "Örnek Müşteri A.Ş.", 150000.0, "120.01.001", "ÖRNEK MÜŞTERİ A.Ş.", "matched", None, "Cari eşleşti"),
        ("Ziraat Bankası", "102.01.001", "2026-09-09", "HESAPLAR ARASI VİRMAN – İŞ BANKASI", "Virman", -75000.0, "102.02.001", "İŞ BANKASI TL HESABI", "virman", 3, "Karşılığı diğer ekstrede bulundu · tek fişe bağlandı"),
        ("İş Bankası", "102.02.001", "2026-09-09", "HESAPLAR ARASI VİRMAN – ZİRAAT BANKASI", "Virman", 75000.0, "102.01.001", "ZİRAAT BANKASI TL HESABI", "virman", 2, "Karşılığı diğer ekstrede bulundu · tek fişe bağlandı"),
        ("Ziraat Bankası", "102.01.001", "2026-09-12", "HAVALE GİDEN – KAYA KERESTE LTD.", "Kaya Kereste Ltd. Şti.", -48750.0, "320.01.014", "KAYA KERESTE LTD. ŞTİ.", "matched", None, "Cari eşleşti"),
        ("İş Bankası", "102.02.001", "2026-09-15", "HESAP İŞLETİM ÜCRETİ VE EFT KOMİSYONU", "Banka Komisyon", -285.0, "780.01.001", "BANKA KOMİSYON VE İŞLETİM GİDERLERİ", "matched", None, "Komisyon kuralı eşleşti"),
        ("Garanti BBVA", "102.03.001", "2026-09-18", "EFT GİDEN – A. YILMAZ", "A. Yılmaz", -12000.0, "", "", "unmatched", None, "Hesap bulunamadı — seçiminiz bekleniyor"),
        ("İş Bankası", "102.02.001", "2026-09-22", "EFT GELEN – ANADOLU MOBİLYA PAZ.", "Anadolu Mobilya Paz. Ltd. Şti.", 84000.0, "120.01.002", "ANADOLU MOBİLYA PAZ. LTD. ŞTİ.", "matched", None, "Cari eşleşti"),
        ("Garanti BBVA", "102.03.001", "2026-09-25", "HAVALE GİDEN – MARMARA SÜNGER A.Ş.", "Marmara Sünger A.Ş.", -32400.0, "320.01.018", "MARMARA SÜNGER A.Ş.", "matched", None, "Cari eşleşti"),
        ("Ziraat Bankası", "102.01.001", "2026-09-28", "EFT GİDEN – M. KARACA", "M. Karaca", -6500.0, "", "", "unmatched", None, "Hesap bulunamadı — seçiminiz bekleniyor"),
    ]
    for b in bank_rows:
        conn.execute(
            """
            INSERT INTO bank_transactions (
                firm_id, period, bank_name, bank_account_code, date,
                description, counterparty, amount, matched_account,
                matched_account_name, match_status, virman_pair_id, note
            ) VALUES (1, '2026-09', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            b,
        )

    # 6. Seed Büro Panosu Tracking (period 2026-09, matching screenshot!)
    tracking = [
        # (firm_id, docs, entries, kdv, muhs, accrual, notes)
        (2, 0, 0, 0, 0, 0, "Belge bekleniyor"),              # AYŞE YILMAZ -> 0/5
        (3, 0, 0, 0, 0, 0, "Basit usul – yıllık takip"),     # MEHMET DEMİR -> 0/5
        (4, 1, 0, 0, 0, 0, "KDV 2 kontrol edilecek"),        # BETA İNŞAAT -> 1/5
        (5, 1, 1, 1, 1, 0, "Tahakkuklar gönderilecek"),      # ALFA GIDA -> 4/5
        (1, 1, 1, 1, 0, 0, "Dönem sonu mahsup hazır"),       # ÖRNEK MOBİLYA -> 3/5
    ]
    for fid, d, e, k, m, a, nt in tracking:
        conn.execute(
            """
            INSERT INTO buro_tracking (
                firm_id, period, docs_received, entries_done,
                kdv_filed, muhs_filed, accrual_sent, notes, updated_at
            ) VALUES (?, '2026-09', ?, ?, ?, ?, ?, ?, ?)
            """,
            (fid, d, e, k, m, a, nt, now),
        )

    # 7. Seed Büro Aidat (2026-09)
    fees = [
        (1, "2026-09", 7500.0, 7500.0, "odendi", "2026-09-12", "EFT ile tahsil edildi"),
        (2, "2026-09", 2800.0, 0.0, "odenmedi", "", "Hatırlatma gönderilecek"),
        (3, "2026-09", 1250.0, 1250.0, "odendi", "2026-09-08", "Nakit"),
        (4, "2026-09", 9500.0, 5000.0, "kismi", "2026-09-19", "Kalan 4.500 TL bekleniyor"),
        (5, "2026-09", 5000.0, 0.0, "odenmedi", "", "Mükellef özetine eklendi"),
    ]
    for fee in fees:
        conn.execute(
            """
            INSERT INTO buro_fees (
                firm_id, period, amount, paid_amount, status, paid_date, note
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            fee,
        )

    # 8. Seed Mükellef Mobil Uygulaması data for Firm 5 (ALFA GIDA LTD. ŞTİ. - matches screenshot!) and Firm 1
    conn.execute(
        """
        INSERT INTO mukellef_requests (
            firm_id, title, description, due_date, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?)
        """,
        (
            5,
            "Ekim ayı banka hesap ekstresi",
            "Ziraat ve İş Bankası hesaplarınızın Ekim ekstresi.",
            "10.11.2026",
            "bekliyor",
            "05/11 23:55",
        ),
    )
    conn.execute(
        """
        INSERT INTO mukellef_requests (
            firm_id, title, description, due_date, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?)
        """,
        (
            1,
            "Eylül ayı POS gün sonu ve Z raporları",
            "Mağaza yazar kasa aylık Z raporu ve POS komisyon dökümü.",
            "12.10.2026",
            "bekliyor",
            "04/10 14:20",
        ),
    )

    alfa_summary_items = [
        {
            "group": "VERGİLER",
            "items": [
                {"title": "KDV (Ekim 2026)", "due": "Son ödeme 26.11.2026", "amount": 12345.67},
                {"title": "Muhtasar ve prim hizmet (Ekim 2026)", "due": "Son ödeme 26.11.2026", "amount": 6210.40},
            ],
        },
        {
            "group": "SGK",
            "items": [
                {"title": "SGK primi (Ekim 2026)", "due": "Son ödeme 30.11.2026", "amount": 18420.15},
            ],
        },
        {
            "group": "MÜŞAVİRLİK",
            "items": [
                {"title": "Müşavirlik ücreti (ödenmemiş)", "due": "", "amount": 5000.00},
            ],
        },
    ]
    conn.execute(
        """
        INSERT INTO mukellef_summaries (
            firm_id, period_label, due_date, items_json, note, created_at
        ) VALUES (?, ?, ?, ?, ?, ?)
        """,
        (
            5,
            "Kasım 2026 ödeme özeti",
            "26.11.2026",
            json.dumps(alfa_summary_items, ensure_ascii=False),
            "Ödemelerinizi son günden önce yapmanızı rica ederiz.",
            "05/11 23:58",
        ),
    )

    mobilya_summary_items = [
        {
            "group": "VERGİLER",
            "items": [
                {"title": "KDV (Eylül 2026)", "due": "Son ödeme 26.10.2026", "amount": 31500.00},
                {"title": "Muhtasar ve prim hizmet (Eylül 2026)", "due": "Son ödeme 26.10.2026", "amount": 14820.00},
            ],
        },
        {
            "group": "SGK",
            "items": [
                {"title": "SGK primi (Eylül 2026)", "due": "Son ödeme 31.10.2026", "amount": 42650.00},
            ],
        },
        {
            "group": "MÜŞAVİRLİK",
            "items": [
                {"title": "Müşavirlik ücreti (Eylül 2026 — ödendi)", "due": "", "amount": 0.00},
            ],
        },
    ]
    conn.execute(
        """
        INSERT INTO mukellef_summaries (
            firm_id, period_label, due_date, items_json, note, created_at
        ) VALUES (?, ?, ?, ?, ?, ?)
        """,
        (
            1,
            "Ekim 2026 ödeme özeti",
            "26.10.2026",
            json.dumps(mobilya_summary_items, ensure_ascii=False),
            "KDV mahsubunuz Dönem Sonu Sihirbazı ile kesinleştirilmiştir.",
            "06/10 10:15",
        ),
    )

    # Seed Mükellef chat messages (matching mukellef-mesaj screenshot!)
    msgs = [
        (5, "office", "Merhaba, Ekim ayı KDV beyannameniz verildi. Özet ve tahakkuklar uygulamada.", "23:58", 1),
        (5, "client", "Teşekkürler, ödemeyi cuma günü yapacağım.", "23:58", 1),
        (5, "office", "Tamamdır, banka ekstresini de bekliyoruz.", "23:58", 1),
        (1, "office", "Merhaba, Eylül ayı KDV mahsubu 31.500,00 TL olarak hesaplandı.", "10:15", 1),
        (1, "client", "Anlaşıldı Murat Bey, Z raporlarını bugün yüklüyorum.", "10:22", 1),
    ]
    for fid, sender, body, sent_at, seen in msgs:
        conn.execute(
            """
            INSERT INTO mukellef_messages (firm_id, sender, body, sent_at, seen)
            VALUES (?, ?, ?, ?, ?)
            """,
            (fid, sender, body, sent_at, seen),
        )
