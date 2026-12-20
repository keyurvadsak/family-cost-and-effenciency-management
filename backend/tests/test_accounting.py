import sys
import unittest
from datetime import date
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from database import Base
import models
import consolidated_service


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


if __name__ == "__main__":
    unittest.main()
