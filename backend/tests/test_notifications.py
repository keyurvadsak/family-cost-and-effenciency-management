import os
import sys
import unittest
from datetime import datetime, timedelta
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


class TestNotificationEngine(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine(
            "sqlite:///:memory:",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(bind=self.engine)
        SessionLocal = sessionmaker(bind=self.engine)
        self.db = SessionLocal()
        entity_cache.invalidate()
        user_cache.invalidate()
        consolidated_service.invalidate_consolidated_cache()

        def override_get_db():
            try:
                yield self.db
            finally:
                pass

        main.app.dependency_overrides[get_db] = override_get_db
        self.client = TestClient(main.app)

        self.admin1 = models.User(
            username="admin_keyur",
            display_name="Keyur",
            hashed_password=auth.get_password_hash("secret123"),
            role="admin",
            is_active=True,
        )
        self.admin2 = models.User(
            username="admin_ravi",
            display_name="Ravi",
            hashed_password=auth.get_password_hash("secret123"),
            role="admin",
            is_active=True,
        )
        self.actor_member = models.User(
            username="jayesh_user",
            display_name="Jayeshbhai",
            hashed_password=auth.get_password_hash("secret123"),
            role="member",
            is_active=True,
        )
        self.extra_watcher = models.User(
            username="haresh_user",
            display_name="Hareshbhai",
            hashed_password=auth.get_password_hash("secret123"),
            role="member",
            is_active=True,
        )
        self.unlinked_member = models.User(
            username="akash_user",
            display_name="Akash",
            hashed_password=auth.get_password_hash("secret123"),
            role="member",
            is_active=True,
        )
        self.db.add_all([self.admin1, self.admin2, self.actor_member, self.extra_watcher, self.unlinked_member])
        self.db.commit()
        for u in (self.admin1, self.admin2, self.actor_member, self.extra_watcher, self.unlinked_member):
            self.db.refresh(u)

        # Notice: extra_watcher AND admin1 are in expense_notify_user_ids (tests deduplication + union + minus actor)
        self.family_member = models.FamilyMember(
            name="Jayeshbhai",
            is_active=True,
            allowed_user_ids=[self.actor_member.id, self.admin1.id],
            expense_notify_user_ids=[self.admin1.id, self.extra_watcher.id, self.actor_member.id],
            cashbook_accounts=["EXPENSES:MONTHLY"],
            mention_keywords=["J.T"],
        )
        self.db.add(self.family_member)
        self.db.commit()
        self.db.refresh(self.family_member)

    def tearDown(self):
        main.app.dependency_overrides.clear()
        self.db.close()

    def _auth_header(self, user: models.User):
        token = auth.create_access_token({"sub": user.username, "role": user.role})
        return {"Authorization": f"Bearer {token}"}

    def test_health_and_capabilities_endpoints(self):
        h = self.client.get("/api/health")
        self.assertEqual(h.status_code, 200)
        self.assertEqual(h.json()["status"], "ok")

        c = self.client.get("/api/capabilities")
        self.assertEqual(c.status_code, 200)
        caps = c.json()
        self.assertFalse(caps["push_devices"])
        self.assertTrue(caps["notification_preferences"])
        self.assertTrue(caps["burst_grouping"])
        self.assertTrue(caps["unread_count"])
        self.assertFalse(caps["reminder_schedules"])

    def test_recipient_union_minus_actor_and_burst_grouping(self):
        # Actor adds first expense -> notifies admin1, admin2, extra_watcher (NOT actor itself, NOT unlinked_member, and admin1 NOT duplicated)
        r1 = self.client.post(
            "/api/expenses",
            json={
                "family_member_id": self.family_member.id,
                "amount": 2500.0,
                "category": "ઘરખર્ચ",
                "description": "Milk & Veg",
                "date": "2026-11-10",
            },
            headers=self._auth_header(self.actor_member),
        )
        self.assertEqual(r1.status_code, 201)

        # Actor should have 0 notifications
        actor_notifs = self.client.get("/api/notifications", headers=self._auth_header(self.actor_member)).json()
        self.assertEqual(len(actor_notifs), 0)

        # Unlinked non-selected member should have 0
        other_notifs = self.client.get("/api/notifications", headers=self._auth_header(self.unlinked_member)).json()
        self.assertEqual(len(other_notifs), 0)

        # Admin1 should have exactly 1 (deduplicated even though in both admins and expense_notify_user_ids)
        adm1_notifs = self.client.get("/api/notifications", headers=self._auth_header(self.admin1)).json()
        self.assertEqual(len(adm1_notifs), 1)
        self.assertEqual(adm1_notifs[0]["params"]["type"], "expense_added")
        self.assertEqual(adm1_notifs[0]["params"]["count"], 1)
        self.assertAlmostEqual(adm1_notifs[0]["params"]["amount"], 2500.0)

        # Extra watcher and admin2 each received 1
        self.assertEqual(
            self.client.get("/api/notifications/unread-count", headers=self._auth_header(self.extra_watcher)).json()["unread_count"],
            1,
        )
        self.assertEqual(
            self.client.get("/api/notifications/unread-count", headers=self._auth_header(self.admin2)).json()["unread_count"],
            1,
        )

        # Second expense by SAME actor within 2-minute window merges into existing unread notification
        r2 = self.client.post(
            "/api/expenses",
            json={
                "family_member_id": self.family_member.id,
                "amount": 1500.0,
                "category": "ઘરખર્ચ",
                "description": "Groceries",
                "date": "2026-11-10",
            },
            headers=self._auth_header(self.actor_member),
        )
        self.assertEqual(r2.status_code, 201)

        adm1_after = self.client.get("/api/notifications", headers=self._auth_header(self.admin1)).json()
        self.assertEqual(len(adm1_after), 1)
        self.assertEqual(adm1_after[0]["params"]["count"], 2)
        self.assertAlmostEqual(adm1_after[0]["params"]["amount"], 4000.0)

        # If admin1 deletes that expense, admin2 + extra_watcher get expense_deleted; admin1 (actor) does not
        del_resp = self.client.delete(
            f"/api/expenses/{r2.json()['id']}",
            headers=self._auth_header(self.admin1),
        )
        self.assertEqual(del_resp.status_code, 204)
        adm2_notifs = self.client.get("/api/notifications", headers=self._auth_header(self.admin2)).json()
        kinds = {n["kind"] for n in adm2_notifs}
        self.assertIn("expense_deleted", kinds)

    def test_since_cursor_devices_and_preferences(self):
        # Admin1 sends reminder to actor_member
        res = self.client.post(
            f"/api/family-members/{self.family_member.id}/notify",
            json={"user_ids": [self.actor_member.id], "message": "Add Nov bill"},
            headers=self._auth_header(self.admin1),
        )
        self.assertEqual(res.status_code, 200)
        first_list = self.client.get("/api/notifications", headers=self._auth_header(self.actor_member)).json()
        self.assertEqual(len(first_list), 1)
        first_id = first_list[0]["id"]

        # Polling ?since=first_id returns empty
        since_empty = self.client.get(
            f"/api/notifications?since={first_id}",
            headers=self._auth_header(self.actor_member),
        ).json()
        self.assertEqual(len(since_empty), 0)

        # Second reminder -> ?since=first_id returns only new item
        self.client.post(
            f"/api/family-members/{self.family_member.id}/notify",
            json={"user_ids": [self.actor_member.id], "message": "Add Dec bill"},
            headers=self._auth_header(self.admin1),
        )
        since_new = self.client.get(
            f"/api/notifications?since={first_id}",
            headers=self._auth_header(self.actor_member),
        ).json()
        self.assertEqual(len(since_new), 1)
        self.assertEqual(since_new[0]["params"]["custom_message"], "Add Dec bill")

        # Device registration + deletion
        reg = self.client.post(
            "/api/devices",
            json={"token": "fcm-tok-abc-123", "platform": "android", "app_version": "1.1.72"},
            headers=self._auth_header(self.actor_member),
        )
        self.assertEqual(reg.status_code, 200)
        self.assertEqual(reg.json()["token"], "fcm-tok-abc-123")

        unreg = self.client.delete("/api/devices/fcm-tok-abc-123", headers=self._auth_header(self.actor_member))
        self.assertEqual(unreg.status_code, 204)

        # Notification preferences round-trip
        put_pref = self.client.put(
            "/api/notification-preferences",
            json={
                "expenses_enabled": True,
                "reminders_enabled": False,
                "admin_enabled": True,
                "quiet_start_hour": 22,
                "quiet_end_hour": 7,
            },
            headers=self._auth_header(self.actor_member),
        )
        self.assertEqual(put_pref.status_code, 200)
        self.assertFalse(put_pref.json()["reminders_enabled"])
        self.assertEqual(put_pref.json()["quiet_start_hour"], 22)

        get_pref = self.client.get("/api/notification-preferences", headers=self._auth_header(self.actor_member))
        self.assertEqual(get_pref.status_code, 200)
        self.assertFalse(get_pref.json()["reminders_enabled"])
        self.assertEqual(get_pref.json()["quiet_end_hour"], 7)

    def test_single_admin_fallback_and_patch_keywords(self):
        # Updating member via PATCH saves both mention_keywords and expense_notify_user_ids
        upd = self.client.patch(
            f"/api/family-members/{self.family_member.id}",
            json={
                "mention_keywords": ["J.T", "jayesh"],
                "expense_notify_user_ids": [],
            },
            headers=self._auth_header(self.admin1),
        )
        self.assertEqual(upd.status_code, 200)
        self.assertEqual(upd.json()["mention_keywords"], ["J.T", "jayesh"])

        # Deactivate admin2 so admin1 is the sole remaining recipient; admin1 receives own alert instead of silent drop
        self.admin2.is_active = False
        self.db.commit()
        res = self.client.post(
            "/api/expenses",
            json={
                "family_member_id": self.family_member.id,
                "amount": 900.0,
                "category": "ઘરખર્ચ",
                "description": "Sole admin test",
                "date": "2026-11-11",
            },
            headers=self._auth_header(self.admin1),
        )
        self.assertEqual(res.status_code, 201)
        notifs = self.client.get("/api/notifications", headers=self._auth_header(self.admin1)).json()
        self.assertEqual(len(notifs), 1)
        self.assertEqual(notifs[0]["kind"], "expense_added")

    def test_fcm_push_sender_dispatch_and_stale_token_pruning(self):
        import json as _json
        from cryptography.hazmat.primitives import serialization
        from cryptography.hazmat.primitives.asymmetric import rsa
        import push_sender

        push_sender.reset_token_cache()
        key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        pem = key.private_bytes(
            encoding=serialization.Encoding.PEM,
            format=serialization.PrivateFormat.PKCS8,
            encryption_algorithm=serialization.NoEncryption(),
        ).decode("utf-8")
        os.environ["FIREBASE_SERVICE_ACCOUNT_JSON"] = _json.dumps(
            {
                "project_id": "vadsak-test-proj",
                "client_email": "push@vadsak-test-proj.iam.gserviceaccount.com",
                "private_key": pem,
            }
        )
        try:
            calls = []

            def fake_post(url: str, body: bytes, headers: dict):
                calls.append((url, body.decode("utf-8"), headers))
                if "oauth2.googleapis.com" in url:
                    return 200, _json.dumps({"access_token": "ya29.test-token", "expires_in": 3600})
                if "stale-tok" in body.decode("utf-8"):
                    return 404, '{"error":{"status":"NOT_FOUND","details":[{"errorCode":"UNREGISTERED"}]}}'
                return 200, '{"name":"projects/vadsak-test-proj/messages/1"}'

            stale = push_sender.send_sync_push_to_tokens(
                ["valid-tok-1", "stale-tok-2"],
                kind="expense_added",
                http_post=fake_post,
            )
            self.assertEqual(stale, ["stale-tok-2"])
            self.assertEqual(len(calls), 3)
            self.assertIn('"priority": "HIGH"', calls[1][1])
            self.assertTrue(self.client.get("/api/capabilities").json()["push_devices"])
        finally:
            os.environ.pop("FIREBASE_SERVICE_ACCOUNT_JSON", None)
            push_sender.reset_token_cache()

    def test_delete_single_and_clear_all_notifications_scoped_to_user(self):
        # Generate two notifications for admin1 & admin2
        for amt in (300.0, 450.0):
            res = self.client.post(
                "/api/expenses",
                json={
                    "family_member_id": self.family_member.id,
                    "amount": amt,
                    "category": "ઘરખર્ચ",
                    "description": f"Expense {amt}",
                    "date": "2026-11-12",
                },
                headers=self._auth_header(self.actor_member),
            )
            self.assertEqual(res.status_code, 201)

        adm1_notifs = self.client.get("/api/notifications", headers=self._auth_header(self.admin1)).json()
        adm2_notifs = self.client.get("/api/notifications", headers=self._auth_header(self.admin2)).json()
        self.assertGreaterEqual(len(adm1_notifs), 1)
        self.assertGreaterEqual(len(adm2_notifs), 1)

        # admin2 cannot delete admin1's notification
        adm1_first_id = adm1_notifs[0]["id"]
        cross_del = self.client.delete(
            f"/api/notifications/{adm1_first_id}",
            headers=self._auth_header(self.admin2),
        )
        self.assertEqual(cross_del.status_code, 204)
        self.assertTrue(
            any(n["id"] == adm1_first_id for n in self.client.get("/api/notifications", headers=self._auth_header(self.admin1)).json())
        )

        # admin1 deletes own single notification
        own_del = self.client.delete(
            f"/api/notifications/{adm1_first_id}",
            headers=self._auth_header(self.admin1),
        )
        self.assertEqual(own_del.status_code, 204)
        self.assertFalse(
            any(n["id"] == adm1_first_id for n in self.client.get("/api/notifications", headers=self._auth_header(self.admin1)).json())
        )

        # Clear all for admin2 does not affect admin1's remaining list (and empties admin2)
        clear_adm2 = self.client.delete("/api/notifications", headers=self._auth_header(self.admin2))
        self.assertEqual(clear_adm2.status_code, 200)
        self.assertGreaterEqual(clear_adm2.json()["deleted"], 1)
        self.assertEqual(self.client.get("/api/notifications", headers=self._auth_header(self.admin2)).json(), [])


if __name__ == "__main__":
    unittest.main()
