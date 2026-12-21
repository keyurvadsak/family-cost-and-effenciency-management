import os
import sys
import unittest
from datetime import date
from pathlib import Path

os.environ["DATABASE_URL"] = "sqlite:///:memory:"
os.environ["JWT_SECRET"] = "unit-test-secret"

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from database import Base, get_db
from cache_utils import entity_cache, user_cache
import models
import consolidated_service
import main
import auth


class TestAccountingAccuracy(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False})
        Base.metadata.create_all(bind=self.engine)
        SessionLocal = sessionmaker(bind=self.engine)
        self.db = SessionLocal()
        consolidated_service.invalidate_consolidated_cache()

        # Seed accounts
        accs = [
            models.ConsolidatedAccount(full_name="Cashbook", name="Cashbook", parent_name=None, root_type="CASH", gujarati_name="રોકડ સિલક"),
            models.ConsolidatedAccount(full_name="EXPENSES:BHEGA", name="BHEGA", parent_name="EXPENSES", root_type="EXPENSE", gujarati_name="સંયુક્ત ઘરખર્ચ"),
            models.ConsolidatedAccount(full_name="EXPENSES:BHEGA:BIG", name="BIG", parent_name="EXPENSES:BHEGA", root_type="EXPENSE", gujarati_name="મોટા ઘરખર્ચ"),
            models.ConsolidatedAccount(full_name="ASSETS:DAIMOND KG", name="DAIMOND KG", parent_name="ASSETS", root_type="ASSET", gujarati_name="કેયુર જેમ્સ હીરા વેપાર"),
            models.ConsolidatedAccount(full_name="INCOME:LOOMS", name="LOOMS", parent_name="INCOME", root_type="INCOME", gujarati_name="લૂમ્સ આવક"),
        ]
        self.db.add_all(accs)

        # Transactions (intentionally inserted out of chronological order)
        t1 = models.ConsolidatedTransaction(
            tx_guid="tx1",
            date=date(2026, 11, 3),
            description="DIWALI VAPARVA LIDHELA",
            inflow=0.0,
            outflow=100000.0,
            primary_account="EXPENSES:BHEGA:BIG",
            category_group="ઘરખર્ચ",
            business_stream="સંયુક્ત ઘરખર્ચ",
            financial_year="2026-27",
        )
        t1.splits = [
            models.ConsolidatedSplit(account_name="EXPENSES:BHEGA:BIG", account_type="EXPENSE", amount=100000.0),
            models.ConsolidatedSplit(account_name="Cashbook", account_type="CASH", amount=-100000.0),
        ]

        t2 = models.ConsolidatedTransaction(
            tx_guid="tx2",
            date=date(2026, 10, 27),
            description="diwali ghre vaprava",
            inflow=0.0,
            outflow=240000.0,
            primary_account="EXPENSES:BHEGA:BIG",
            category_group="ઘરખર્ચ",
            business_stream="સંયુક્ત ઘરખર્ચ",
            financial_year="2026-27",
        )
        t2.splits = [
            models.ConsolidatedSplit(account_name="EXPENSES:BHEGA:BIG", account_type="EXPENSE", amount=240000.0),
            models.ConsolidatedSplit(account_name="Cashbook", account_type="CASH", amount=-240000.0),
        ]

        t3 = models.ConsolidatedTransaction(
            tx_guid="tx3",
            date=date(2026, 4, 15),
            description="Diamond lot investment",
            inflow=0.0,
            outflow=500000.0,
            primary_account="ASSETS:DAIMOND KG",
            category_group="સંપત્તિ",
            business_stream="કેયુર જેમ્સ",
            financial_year="2026-27",
        )
        t3.splits = [
            models.ConsolidatedSplit(account_name="ASSETS:DAIMOND KG", account_type="ASSET", amount=500000.0),
            models.ConsolidatedSplit(account_name="Cashbook", account_type="CASH", amount=-500000.0),
        ]

        t4 = models.ConsolidatedTransaction(
            tx_guid="tx4",
            date=date(2026, 5, 20),
            description="Diamond return recovery",
            inflow=125000.25,
            outflow=0.0,
            primary_account="ASSETS:DAIMOND KG",
            category_group="સંપત્તિ",
            business_stream="કેયુર જેમ્સ",
            financial_year="2026-27",
        )
        t4.splits = [
            models.ConsolidatedSplit(account_name="Cashbook", account_type="CASH", amount=125000.25),
            models.ConsolidatedSplit(account_name="ASSETS:DAIMOND KG", account_type="ASSET", amount=-125000.25),
        ]

        t5 = models.ConsolidatedTransaction(
            tx_guid="tx5",
            date=date(2026, 4, 1),
            description="Looms opening receipt",
            inflow=1000000.0,
            outflow=0.0,
            primary_account="INCOME:LOOMS",
            category_group="આવક",
            business_stream="લૂમ્સ",
            financial_year="2026-27",
        )
        t5.splits = [
            models.ConsolidatedSplit(account_name="Cashbook", account_type="CASH", amount=1000000.0),
            models.ConsolidatedSplit(account_name="INCOME:LOOMS", account_type="INCOME", amount=-1000000.0),
        ]

        self.db.add_all([t1, t2, t3, t4, t5])
        self.db.commit()

    def tearDown(self):
        self.db.close()

    def test_expense_bhega_big_statement(self):
        stmt = consolidated_service.get_account_statement_data(self.db, "EXPENSES:BHEGA:BIG")
        self.assertEqual(stmt["root_type"], "EXPENSE")
        self.assertEqual(stmt["transaction_count"], 2)
        self.assertEqual(stmt["total_debit"], 340000.0)
        self.assertEqual(stmt["total_credit"], 0.0)
        self.assertEqual(stmt["closing_balance"], 340000.0)
        self.assertEqual(stmt["closing_side"], "Dr")
        self.assertTrue(stmt["reconciled"])

        # Chronological sorting: Oct 27 first, Nov 03 second
        txs = stmt["transactions"]
        self.assertEqual(txs[0]["date"], "2026-10-27")
        self.assertEqual(txs[0]["debit"], 240000.0)
        self.assertEqual(txs[0]["credit"], 0.0)
        self.assertEqual(txs[0]["running_balance"], 240000.0)
        self.assertEqual(txs[0]["balance_side"], "Dr")

        self.assertEqual(txs[1]["date"], "2026-11-03")
        self.assertEqual(txs[1]["running_balance"], stmt["closing_balance"])
        self.assertEqual(txs[1]["balance_side"], stmt["closing_side"])

    def test_asset_account_statement_and_paise_precision(self):
        stmt = consolidated_service.get_account_statement_data(self.db, "ASSETS:DAIMOND KG")
        self.assertEqual(stmt["root_type"], "ASSET")
        self.assertEqual(stmt["total_debit"], 500000.0)
        self.assertEqual(stmt["total_credit"], 125000.25)
        self.assertEqual(stmt["closing_balance"], 374999.75)
        self.assertEqual(stmt["closing_side"], "Dr")
        self.assertTrue(stmt["reconciled"])

        txs = stmt["transactions"]
        self.assertEqual(txs[0]["date"], "2026-04-15")
        self.assertEqual(txs[0]["running_balance"], 500000.0)
        self.assertEqual(txs[1]["date"], "2026-05-20")
        self.assertEqual(txs[1]["running_balance"], 374999.75)

    def test_income_credit_normal_and_balance_sheet_identity(self):
        inc_stmt = consolidated_service.get_account_statement_data(self.db, "INCOME:LOOMS")
        self.assertEqual(inc_stmt["closing_balance"], 1000000.0)
        self.assertEqual(inc_stmt["closing_side"], "Cr")
        self.assertTrue(inc_stmt["reconciled"])

        bs = consolidated_service.get_balance_sheet_data(self.db)
        self.assertEqual(bs["assets"]["total_asset"], bs["total_liability_and_equity"])

    def test_member_cashbook_keyword_matcher(self):
        t_ht = models.ConsolidatedTransaction(
            tx_guid="tx_ht",
            date=date(2026, 3, 27),
            description="Makan Repering H.T",
            inflow=0.0,
            outflow=232700.0,
            primary_account="EXPENSES:BHEGA:BIG",
            category_group="ઘરખર્ચ",
            business_stream="સંયુક્ત ઘરખર્ચ",
            financial_year="2025-26",
        )
        t_ht.splits = [
            models.ConsolidatedSplit(account_name="EXPENSES:BHEGA:BIG", account_type="EXPENSE", amount=232700.0),
            models.ConsolidatedSplit(account_name="Cashbook", account_type="CASH", amount=-232700.0),
        ]
        self.db.add(t_ht)
        self.db.commit()

        matches = consolidated_service.match_member_cashbook_expenses(
            self.db,
            cashbook_accounts=["EXPENSES"],
            mention_keywords=["H.T", "H.t"],
        )
        self.assertEqual(len(matches), 1)
        self.assertEqual(matches[0]["amount"], 232700.0)
        self.assertEqual(matches[0]["account_name"], "EXPENSES:BHEGA:BIG")
        self.assertEqual(matches[0]["account_gujarati_name"], "મોટા ઘરખર્ચ")
        self.assertEqual(matches[0]["matched_keyword"], "H.T")


class TestFamilyExpenseAndNotificationAPI(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine(
            "sqlite:///:memory:",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(bind=self.engine)
        self.SessionLocal = sessionmaker(bind=self.engine)
        consolidated_service.invalidate_consolidated_cache()
        entity_cache.invalidate()
        user_cache.invalidate()

        def override_get_db():
            db = self.SessionLocal()
            try:
                yield db
            finally:
                db.close()

        main.app.dependency_overrides[get_db] = override_get_db
        self.client = TestClient(main.app)

        db = self.SessionLocal()
        try:
            self.admin_user = models.User(
                username="admin_test",
                hashed_password=auth.get_password_hash("Admin@123"),
                role="admin",
            )
            self.member_user = models.User(
                username="haresh_user",
                hashed_password=auth.get_password_hash("Member@123"),
                role="user",
            )
            self.watcher_user = models.User(
                username="watcher_user",
                hashed_password=auth.get_password_hash("Watcher@123"),
                role="user",
            )
            db.add_all([self.admin_user, self.member_user, self.watcher_user])
            db.add_all([
                models.ConsolidatedAccount(
                    full_name="Cashbook",
                    name="Cashbook",
                    parent_name=None,
                    root_type="CASH",
                    gujarati_name="રોકડ સિલક",
                ),
                models.ConsolidatedAccount(
                    full_name="EXPENSES:BHEGA:BIG",
                    name="BIG",
                    parent_name="EXPENSES:BHEGA",
                    root_type="EXPENSE",
                    gujarati_name="મોટા ઘરખર્ચ",
                ),
                models.ConsolidatedAccount(
                    full_name="EXPENSES:Medical",
                    name="Medical",
                    parent_name="EXPENSES",
                    root_type="EXPENSE",
                    gujarati_name="મેડિકલ & દવાઓ",
                ),
            ])
            tx = models.ConsolidatedTransaction(
                tx_guid="tx_ht_api",
                date=date(2026, 3, 27),
                description="Makan Repering H.T",
                inflow=0.0,
                outflow=232700.0,
                primary_account="EXPENSES:BHEGA:BIG",
                category_group="ઘરખર્ચ",
                business_stream="સંયુક્ત ઘરખર્ચ",
                financial_year="2025-26",
            )
            tx.splits = [
                models.ConsolidatedSplit(account_name="EXPENSES:BHEGA:BIG", account_type="EXPENSE", amount=232700.0),
                models.ConsolidatedSplit(account_name="Cashbook", account_type="CASH", amount=-232700.0),
            ]
            tx_unmatched = models.ConsolidatedTransaction(
                tx_guid="tx_med_unmatched",
                date=date(2026, 3, 29),
                description="Hospital Checkup Common",
                inflow=0.0,
                outflow=12500.0,
                primary_account="EXPENSES:Medical",
                category_group="ઘરખર્ચ",
                business_stream="સંયુક્ત ઘરખર્ચ",
                financial_year="2025-26",
            )
            tx_unmatched.splits = [
                models.ConsolidatedSplit(account_name="EXPENSES:Medical", account_type="EXPENSE", amount=12500.0),
                models.ConsolidatedSplit(account_name="Cashbook", account_type="CASH", amount=-12500.0),
            ]
            db.add_all([tx, tx_unmatched])
            db.commit()
            db.refresh(self.admin_user)
            db.refresh(self.member_user)
            db.refresh(self.watcher_user)
        finally:
            db.close()

        self.admin_headers = {
            "Authorization": f"Bearer {auth.create_access_token({'sub': self.admin_user.username, 'role': 'admin'})}"
        }
        self.member_headers = {
            "Authorization": f"Bearer {auth.create_access_token({'sub': self.member_user.username, 'role': 'user'})}"
        }
        self.watcher_headers = {
            "Authorization": f"Bearer {auth.create_access_token({'sub': self.watcher_user.username, 'role': 'user'})}"
        }

    def tearDown(self):
        main.app.dependency_overrides.clear()

    def test_rules_feed_notify_and_member_expense_flow(self):
        # 1. Admin creates family member assigned to member_user with Cashbook rules
        create_res = self.client.post(
            "/api/family-members",
            headers=self.admin_headers,
            json={
                "name": "Hareshbhai",
                "allowed_user_ids": [self.member_user.id],
                "expense_notify_user_ids": [self.watcher_user.id],
                "cashbook_accounts": ["ALL_EXPENSES"],
                "mention_keywords": ["H.T", "H.t"],
            },
        )
        self.assertEqual(create_res.status_code, 201, create_res.text)
        member_id = create_res.json()["id"]

        # 2. Member already received assignment reminder notification
        notif_res = self.client.get("/api/notifications", headers=self.member_headers)
        self.assertEqual(notif_res.status_code, 200)
        member_notifs = notif_res.json()
        self.assertGreaterEqual(len(member_notifs), 1)
        self.assertEqual(member_notifs[0]["kind"], "add_expense_reminder")
        self.assertFalse(member_notifs[0]["is_read"])

        # 3. Admin updates rules via PATCH /api/family-members/{id}/rules & notifies explicitly
        rules_res = self.client.patch(
            f"/api/family-members/{member_id}/rules",
            headers=self.admin_headers,
            json={
                "cashbook_accounts": ["EXPENSES:BHEGA:BIG"],
                "mention_keywords": ["H.T", "H.t"],
            },
        )
        self.assertEqual(rules_res.status_code, 200, rules_res.text)
        self.assertEqual(rules_res.json()["cashbook_accounts"], ["EXPENSES:BHEGA:BIG"])

        notify_res = self.client.post(
            f"/api/family-members/{member_id}/notify",
            headers=self.admin_headers,
            json={"message": "કૃપા કરીને આજનો H.T ઘરખર્ચ ઉમેરો"},
        )
        self.assertEqual(notify_res.status_code, 200, notify_res.text)
        self.assertEqual(notify_res.json()["notified_count"], 1)

        # 4. Feed combines auto-matched Cashbook expense with keyword provenance
        feed_res = self.client.get(f"/api/expenses/{member_id}/feed", headers=self.member_headers)
        self.assertEqual(feed_res.status_code, 200, feed_res.text)
        feed = feed_res.json()
        self.assertEqual(len(feed["cashbook_expenses"]), 1)
        cb_item = feed["cashbook_expenses"][0]
        self.assertEqual(cb_item["description"], "Makan Repering H.T")
        self.assertEqual(cb_item["amount"], 232700.0)
        self.assertEqual(cb_item["account_name"], "EXPENSES:BHEGA:BIG")
        self.assertEqual(cb_item["matched_keyword"], "H.T")

        # 5. Member adds manual expense -> Admin receives notification
        add_exp_res = self.client.post(
            "/api/expenses",
            headers=self.member_headers,
            json={
                "family_member_id": member_id,
                "amount": 4500.0,
                "description": "Electricity Bill",
                "date": "2026-03-28",
            },
        )
        self.assertEqual(add_exp_res.status_code, 201, add_exp_res.text)

        admin_notifs = self.client.get("/api/notifications", headers=self.admin_headers).json()
        self.assertTrue(any(n["kind"] == "expense_added" and "Electricity Bill" in n["message"] for n in admin_notifs))
        watcher_notifs = self.client.get("/api/notifications", headers=self.watcher_headers).json()
        self.assertTrue(any(n["kind"] == "expense_added" and "Electricity Bill" in n["message"] for n in watcher_notifs))
        member_self_notifs = self.client.get("/api/notifications", headers=self.member_headers).json()
        self.assertFalse(any(n["kind"] == "expense_added" and "Electricity Bill" in n["message"] for n in member_self_notifs))

        # 6. Member marks first notification read and reads notifications back
        first_id = member_notifs[0]["id"]
        read_res = self.client.post(f"/api/notifications/{first_id}/read", headers=self.member_headers)
        self.assertEqual(read_res.status_code, 204)
        after_read = self.client.get("/api/notifications", headers=self.member_headers).json()
        marked = next((n for n in after_read if n["id"] == first_id), None)
        self.assertIsNotNone(marked)
        self.assertTrue(marked["is_read"])

        # 7. Admin notifications read-all
        read_all_res = self.client.post("/api/notifications/read-all", headers=self.admin_headers)
        self.assertEqual(read_all_res.status_code, 204)
        admin_after = self.client.get("/api/notifications", headers=self.admin_headers).json()
        self.assertTrue(all(n["is_read"] for n in admin_after))

        # 8. Bhega Kharch feed includes ONLY unmatched Cashbook expense accounts (excludes tx_ht_api matched to Hareshbhai)
        bhega_res = self.client.get("/api/expenses/bhega/feed", headers=self.member_headers)
        self.assertEqual(bhega_res.status_code, 200, bhega_res.text)
        bhega_cb = bhega_res.json()["cashbook_expenses"]
        self.assertEqual(len(bhega_cb), 1)
        self.assertEqual(bhega_cb[0]["description"], "Hospital Checkup Common")
        self.assertEqual(bhega_cb[0]["account_name"], "EXPENSES:Medical")
        self.assertEqual(bhega_cb[0]["account_gujarati_name"], "મેડિકલ & દવાઓ")
        self.assertEqual(bhega_cb[0]["amount"], 12500.0)
        self.assertEqual(bhega_cb[0]["matched_keyword"], "")

    def test_business_dynamic_columns_and_record_update(self):
        biz_res = self.client.post(
            "/api/businesses",
            headers=self.admin_headers,
            json={"name": "Prisha Fab Test", "description": "Embroidery"},
        )
        self.assertEqual(biz_res.status_code, 201, biz_res.text)
        biz_id = biz_res.json()["id"]

        cols_payload = [
            {
                "id": "col_pieces",
                "name": "Pieces",
                "dataKey": "Pieces",
                "fieldType": "input",
                "inputKind": "number",
                "required": True,
            },
            {
                "id": "col_gross_rate",
                "name": "Gross Per Unit",
                "dataKey": "gross_per_unit",
                "fieldType": "calculated",
                "required": False,
                "resultFormat": "currency",
                "formulaSteps": [
                    {"id": "s1", "op": "+", "operand": "revenue"},
                    {"id": "s2", "op": "-", "operand": "cost"},
                    {"id": "s3", "op": "/", "operand": "production"},
                ],
            },
        ]
        put_cols = self.client.put(
            f"/api/businesses/{biz_id}/columns",
            headers=self.admin_headers,
            json={"custom_columns": cols_payload},
        )
        self.assertEqual(put_cols.status_code, 200, put_cols.text)
        self.assertEqual(len(put_cols.json()["custom_columns"]), 2)
        self.assertTrue(put_cols.json()["custom_columns"][0]["required"])

        rec_res = self.client.post(
            "/api/business-records",
            headers=self.admin_headers,
            json={
                "business_id": biz_id,
                "date": "2026-10-01",
                "cost": 40000.0,
                "revenue": 100000.0,
                "expenses": 10000.0,
                "custom_data": {"production": 500, "Pieces": 20},
            },
        )
        self.assertEqual(rec_res.status_code, 201, rec_res.text)
        rec_id = rec_res.json()["id"]

        upd_res = self.client.put(
            f"/api/business-records/{rec_id}",
            headers=self.admin_headers,
            json={
                "business_id": biz_id,
                "date": "2026-10-02",
                "cost": 45000.0,
                "revenue": 120000.0,
                "expenses": 10000.0,
                "custom_data": {"production": 500, "Pieces": 25},
            },
        )
        self.assertEqual(upd_res.status_code, 200, upd_res.text)
        self.assertEqual(upd_res.json()["date"], "2026-10-02")
        self.assertEqual(upd_res.json()["custom_data"]["Pieces"], 25)

    def test_financial_year_admin_crud_and_ordering(self):
        # Create 5 financial years; GET returns newest first, validating end >= start
        bad_res = self.client.post(
            "/api/financial-years",
            headers=self.admin_headers,
            json={"label": "Invalid FY", "start_date": "2026-04-01", "end_date": "2025-03-31"},
        )
        self.assertEqual(bad_res.status_code, 400)

        for y in [2022, 2023, 2024, 2025, 2026]:
            r = self.client.post(
                "/api/financial-years",
                headers=self.admin_headers,
                json={
                    "label": f"FY {y}-{str(y + 1)[-2:]}",
                    "start_date": f"{y}-04-01",
                    "end_date": f"{y + 1}-03-31",
                },
            )
            self.assertEqual(r.status_code, 201, r.text)

        list_res = self.client.get("/api/financial-years", headers=self.member_headers)
        self.assertEqual(list_res.status_code, 200)
        labels = [item["label"] for item in list_res.json()]
        self.assertEqual(labels, ["FY 2026-27", "FY 2025-26", "FY 2024-25", "FY 2023-24", "FY 2022-23"])

        # Update & delete FY 2022-23
        oldest_id = list_res.json()[-1]["id"]
        upd = self.client.put(
            f"/api/financial-years/{oldest_id}",
            headers=self.admin_headers,
            json={"label": "FY 2022-23 Edited", "start_date": "2022-04-01", "end_date": "2023-03-31"},
        )
        self.assertEqual(upd.status_code, 200)
        self.assertEqual(upd.json()["label"], "FY 2022-23 Edited")

        del_res = self.client.delete(f"/api/financial-years/{oldest_id}", headers=self.admin_headers)
        self.assertEqual(del_res.status_code, 204)
        after_del = [x["label"] for x in self.client.get("/api/financial-years", headers=self.member_headers).json()]
        self.assertNotIn("FY 2022-23 Edited", after_del)

    def test_admin_security_last_admin_fy_overlap_and_audit_logs(self):
        # 1. Non-admin forbidden on admin endpoints
        self.assertEqual(self.client.get("/api/admin/overview", headers=self.member_headers).status_code, 403)
        self.assertEqual(self.client.get("/api/admin/audit-logs", headers=self.member_headers).status_code, 403)
        self.assertEqual(
            self.client.post("/api/admin/keyword-preview", headers=self.member_headers, json={"keywords": ["H.T"]}).status_code,
            403,
        )
        self.assertEqual(
            self.client.post(
                "/api/consolidated/upload",
                headers=self.member_headers,
                files={"file": ("1711.csv", b"Date,Description\n", "text/csv")},
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.post("/api/consolidated/sync-accounts", headers=self.member_headers).status_code,
            403,
        )
        self.assertEqual(
            self.client.put(
                "/api/admin/cashbook/upload-permissions",
                headers=self.member_headers,
                json={"user_ids": [self.member_user.id]},
            ).status_code,
            403,
        )

        # 2. Last remaining active admin cannot be demoted, disabled, or deleted
        self.assertEqual(
            self.client.patch(
                f"/api/admin/users/{self.admin_user.id}",
                headers=self.admin_headers,
                json={"role": "member"},
            ).status_code,
            400,
        )
        self.assertEqual(
            self.client.patch(
                f"/api/admin/users/{self.admin_user.id}",
                headers=self.admin_headers,
                json={"is_active": False},
            ).status_code,
            400,
        )
        self.assertEqual(
            self.client.delete(f"/api/admin/users/{self.admin_user.id}", headers=self.admin_headers).status_code,
            400,
        )

        # 3. FY overlap rejected & FY containing transactions (2026-03-27) cannot be deleted
        fy_25 = self.client.post(
            "/api/financial-years",
            headers=self.admin_headers,
            json={"label": "FY 2025-26", "start_date": "2025-04-01", "end_date": "2026-03-31"},
        )
        self.assertEqual(fy_25.status_code, 201, fy_25.text)
        fy_id = fy_25.json()["id"]
        self.assertGreaterEqual(fy_25.json()["entries_count"], 1)

        overlap = self.client.post(
            "/api/financial-years",
            headers=self.admin_headers,
            json={"label": "FY Overlap", "start_date": "2026-01-01", "end_date": "2026-12-31"},
        )
        self.assertEqual(overlap.status_code, 400)
        self.assertEqual(
            self.client.delete(f"/api/financial-years/{fy_id}", headers=self.admin_headers).status_code,
            400,
        )

        # 4. Keyword preview returns exact match count & total
        kp = self.client.post(
            "/api/admin/keyword-preview",
            headers=self.admin_headers,
            json={"keywords": ["H.T", "x"]},
        )
        self.assertEqual(kp.status_code, 200)
        self.assertEqual(kp.json()["match_count"], 1)
        self.assertEqual(kp.json()["total_amount"], 232700.0)
        self.assertTrue(len(kp.json()["warnings"]) >= 1)

        # 5. Audit log captured FY creation
        audits = self.client.get("/api/admin/audit-logs", headers=self.admin_headers).json()
        self.assertTrue(any(a["action"] == "fy.created" and a["entity_label"] == "FY 2025-26" for a in audits))

        # 6. Admin grants CSV upload permission to member_user -> /auth/me and upload succeed
        perm_res = self.client.put(
            "/api/admin/cashbook/upload-permissions",
            headers=self.admin_headers,
            json={"user_ids": [self.member_user.id]},
        )
        self.assertEqual(perm_res.status_code, 200, perm_res.text)
        me_after = self.client.get("/api/auth/me", headers=self.member_headers)
        self.assertEqual(me_after.status_code, 200)
        self.assertTrue(me_after.json()["can_upload_csv"])
        sample_csv = (
            "Date,Transaction ID,Number,Description,Notes,Full Account Name,Amount Num.\n"
            "2026-04-02,tx_perm_1,,Member Authorized CSV,,EXPENSES:Medical,500\n"
            "2026-04-02,tx_perm_1,,Member Authorized CSV,,Cashbook,-500\n"
            "2025-11-10,tx_prev_1,,Prior Year Asset,,ASSETS:Shop,2500\n"
            "2025-11-10,tx_prev_1,,Prior Year Asset,,Cashbook,-2500\n"
        ).encode("utf-8")
        allowed_upload = self.client.post(
            "/api/consolidated/upload",
            headers=self.member_headers,
            files={"file": ("perm.csv", sample_csv, "text/csv")},
        )
        self.assertEqual(allowed_upload.status_code, 200, allowed_upload.text)

        # 7. Master Cashbook KPI Summary, Accounts Tree, Balance Sheet & Statement all match start_date/end_date filter
        sum_fy26 = self.client.get(
            "/api/consolidated/summary",
            headers=self.admin_headers,
            params={"start_date": "2026-04-01", "end_date": "2027-03-31"},
        ).json()
        bs_fy26 = self.client.get(
            "/api/consolidated/balance-sheet",
            headers=self.admin_headers,
            params={"start_date": "2026-04-01", "end_date": "2027-03-31"},
        ).json()
        tree_fy26 = self.client.get(
            "/api/consolidated/accounts-tree",
            headers=self.admin_headers,
            params={"start_date": "2026-04-01", "end_date": "2027-03-31"},
        ).json()
        self.assertEqual(sum_fy26["total_count"], 1)
        self.assertEqual(sum_fy26["net_cash_balance"], -500.0)
        self.assertEqual(sum_fy26["total_asset"], -500.0)
        self.assertEqual(sum_fy26["total_asset"], bs_fy26["assets"]["total_asset"])
        self.assertEqual(sum_fy26["total_liability"], bs_fy26["liabilities"]["total_liability"])
        exp_tree_node = next((n for n in tree_fy26 if n["full_name"] == "EXPENSES"), None)
        self.assertIsNotNone(exp_tree_node)
        self.assertEqual(exp_tree_node["balance"], 500.0)

        sum_all = self.client.get("/api/consolidated/summary", headers=self.admin_headers).json()
        self.assertEqual(sum_all["total_count"], 2)
        self.assertEqual(sum_all["net_cash_balance"], -3000.0)
        self.assertEqual(sum_all["total_asset"], -500.0)


if __name__ == "__main__":
    unittest.main()
