from __future__ import annotations

import json
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from pathlib import Path

from activity_store import ActivityStore, AppError, now_in_timezone, to_iso
from app import create_server


def event_payload(**overrides):
    now = now_in_timezone()
    start = (now + timedelta(days=2)).replace(hour=14, minute=30, second=0, microsecond=0)
    payload = {
        "title": "江岸巷口读书会",
        "start_at": to_iso(start),
        "end_at": to_iso(start + timedelta(hours=2)),
        "registration_deadline": to_iso(start - timedelta(hours=1)),
        "venue": "武汉市江岸区某社区活动室一楼集合点",
        "capacity": 3,
        "budget": 1200,
        "audience": "在江岸生活或工作的成年读者",
        "objective": "围绕江岸街巷记忆完成一次小规模共读与交流。",
        "tone": "邻里亲切",
        "accessibility": "入口可无障碍通行",
        "poster_style": "river",
    }
    payload.update(overrides)
    return payload


def registration_payload(index: int, **overrides):
    payload = {
        "name": f"测试报名{index}",
        "contact": f"reader{index}@example.invalid",
        "needs": "",
        "note": "",
        "consent": True,
    }
    payload.update(overrides)
    return payload


class ActivityStoreTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.temp_dir.name) / "test.sqlite3"
        self.store = ActivityStore(self.db_path)

    def tearDown(self):
        self.temp_dir.cleanup()

    def test_plan_changes_with_duration_and_budget(self):
        short = self.store.create_event(event_payload())
        start = now_in_timezone().replace(hour=9, minute=0, second=0, microsecond=0) + timedelta(days=2)
        longer_payload = event_payload(
            budget=5901,
            start_at=to_iso(start),
            end_at=to_iso(start + timedelta(hours=5)),
            registration_deadline=to_iso(start - timedelta(hours=1)),
        )
        longer = self.store.create_event(longer_payload)
        self.assertNotEqual(short["plan"]["overview"]["duration_minutes"], longer["plan"]["overview"]["duration_minutes"])
        self.assertEqual(short["plan"]["budget_total"], 1200)
        self.assertEqual(longer["plan"]["budget_total"], 5901)
        self.assertEqual(short["plan"]["overview"]["duration_minutes"], 120)
        self.assertEqual(longer["plan"]["overview"]["duration_minutes"], 300)
        self.assertTrue(all(item["amount"] >= 0 for item in longer["plan"]["budget"]))
        self.assertEqual(sum(item["amount"] for item in longer["plan"]["budget"]), 5901)

    def test_registration_persists_and_duplicate_is_rejected(self):
        event = self.store.create_event(event_payload())
        receipt = self.store.register(event["slug"], registration_payload(1))
        self.assertEqual(receipt["event"]["metrics"]["active"], 1)
        reopened = ActivityStore(self.db_path)
        records = reopened.list_attendees(event["id"])
        self.assertEqual(len(records["attendees"]), 1)
        self.assertEqual(records["attendees"][0]["status"], "registered")
        self.assertNotIn("contact", records["attendees"][0])
        with self.assertRaises(AppError) as raised:
            self.store.register(event["slug"], registration_payload(1))
        self.assertEqual(raised.exception.code, "duplicate_registration")

    def test_cancelled_contact_can_register_again(self):
        event = self.store.create_event(event_payload())
        first = self.store.register(event["slug"], registration_payload(1))
        self.store.cancel_by_token(event["slug"], first["cancel_token"])
        second = self.store.register(event["slug"], registration_payload(1))
        records = self.store.list_attendees(event["id"])
        self.assertEqual(records["event"]["metrics"]["active"], 1)
        self.assertEqual(records["event"]["metrics"]["cancelled"], 1)
        self.assertNotEqual(first["attendee"]["id"], second["attendee"]["id"])

    def test_concurrent_capacity_requests_never_oversell(self):
        event = self.store.create_event(event_payload(capacity=3))

        def attempt(index):
            try:
                self.store.register(event["slug"], registration_payload(index))
                return "ok"
            except AppError as error:
                return error.code

        with ThreadPoolExecutor(max_workers=8) as pool:
            results = list(pool.map(attempt, range(8)))
        self.assertEqual(results.count("ok"), 3)
        self.assertEqual(results.count("capacity_full"), 5)
        self.assertEqual(self.store.get_event(event["id"])["metrics"]["active"], 3)

    def test_check_in_is_scoped_and_idempotent(self):
        first = self.store.create_event(event_payload())
        second = self.store.create_event(event_payload(title="另一场活动"))
        receipt = self.store.register(first["slug"], registration_payload(3))
        attendee_id = receipt["attendee"]["id"]
        with self.assertRaises(AppError) as raised:
            self.store.check_in(second["id"], attendee_id)
        self.assertEqual(raised.exception.code, "attendee_not_found")
        result = self.store.check_in(first["id"], attendee_id)
        self.assertEqual(result["result"], "checked_in")
        repeat = self.store.check_in(first["id"], attendee_id)
        self.assertEqual(repeat["result"], "duplicate")
        self.assertEqual(self.store.get_event(first["id"])["metrics"]["checked_in"], 1)

    def test_cancel_token_is_scoped_to_event(self):
        first = self.store.create_event(event_payload())
        second = self.store.create_event(event_payload(title="另一场活动"))
        receipt = self.store.register(first["slug"], registration_payload(4))
        with self.assertRaises(AppError) as raised:
            self.store.cancel_by_token(second["slug"], receipt["cancel_token"])
        self.assertEqual(raised.exception.code, "cancel_token_not_found")
        self.assertEqual(self.store.get_event(first["id"])["metrics"]["active"], 1)

    def test_reminders_use_fixed_timezone_and_do_not_duplicate(self):
        now = now_in_timezone()
        payload = event_payload()
        payload["start_at"] = to_iso(now + timedelta(hours=20))
        payload["end_at"] = to_iso(now + timedelta(hours=22))
        payload["registration_deadline"] = to_iso(now + timedelta(hours=18))
        event = self.store.create_event(payload)
        self.store.register(event["slug"], registration_payload(5))
        first = self.store.run_reminders(event["id"], now)
        second = self.store.run_reminders(event["id"], now)
        self.assertEqual(first["created"], 1)
        self.assertEqual(second["created"], 0)
        reminders = self.store.list_attendees(event["id"])["reminders"]
        self.assertEqual(len(reminders), 1)
        self.assertEqual(reminders[0]["kind"], "24h")
        self.assertEqual(reminders[0]["created_at"], to_iso(now))
        attendee_id = self.store.list_attendees(event["id"])["attendees"][0]["id"]
        self.store.cancel_attendee(event["id"], attendee_id)
        reminder_after_cancel = self.store.list_attendees(event["id"])["reminders"]
        self.assertEqual(reminder_after_cancel[0]["delivery_state"], "cancelled")

    def test_inbox_requires_same_receipt_and_cancellation_ends_delivery(self):
        now = now_in_timezone()
        first = self.store.create_event(event_payload(start_at=to_iso(now + timedelta(hours=20)),
            end_at=to_iso(now + timedelta(hours=22)), registration_deadline=to_iso(now + timedelta(hours=18))))
        second = self.store.create_event(event_payload(title="其他场次"))
        token = self.store.register(first["slug"], registration_payload(10))["cancel_token"]
        other_token = self.store.register(first["slug"], registration_payload(11))["cancel_token"]
        self.store.run_all_due_reminders(now)
        with self.assertRaises(AppError):
            self.store.inbox(second["slug"], token)
        record = self.store.inbox(first["slug"], token)["reminder"]
        self.assertEqual(record["delivery_state"], "queued")
        self.store.inbox(first["slug"], other_token, record["id"])
        self.assertEqual(self.store.inbox(first["slug"], token)["reminder"]["delivery_state"], "queued")
        acknowledged = self.store.inbox(first["slug"], token, record["id"])
        self.assertEqual(acknowledged["reminder"]["delivery_state"], "read")
        self.store.cancel_by_token(first["slug"], token)
        self.assertIsNone(self.store.inbox(first["slug"], token)["reminder"])

    def test_summary_and_poster_only_use_this_event(self):
        first = self.store.create_event(event_payload())
        second = self.store.create_event(event_payload(title="不应出现在小结的活动"))
        receipt = self.store.register(first["slug"], registration_payload(6))
        self.store.check_in(first["id"], receipt["attendee"]["id"])
        self.store.register(second["slug"], registration_payload(7))
        summary = self.store.render_summary(first["id"])
        poster = self.store.render_poster(first["id"])
        self.assertIn("江岸巷口读书会", summary)
        self.assertNotIn("不应出现在小结的活动", summary)
        self.assertIn("1</b><span>已签到", summary)
        self.assertIn("江岸巷口读书会", poster)
        self.assertNotIn("不应出现在小结的活动", poster)
        self.assertNotIn("reader6@example.invalid", summary)

    def test_server_returns_actionable_validation_error(self):
        server = create_server("127.0.0.1", 0, Path(self.temp_dir.name) / "http.sqlite3")
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        port = server.server_address[1]
        try:
            request = urllib.request.Request(
                f"http://127.0.0.1:{port}/api/events",
                data=json.dumps(event_payload(capacity=0)).encode("utf-8"),
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with self.assertRaises(urllib.error.HTTPError) as raised:
                urllib.request.urlopen(request, timeout=5)
            error = raised.exception
            try:
                self.assertEqual(error.code, 422)
                body = json.loads(error.read().decode("utf-8"))
            finally:
                error.close()
            self.assertEqual(body["error"]["field"], "capacity")
            self.assertIn("1 至 300", body["error"]["message"])
        finally:
            server.shutdown()
            server.server_close()
            thread.join(timeout=5)

    def test_http_check_in_cancel_and_reminder_routes(self):
        server = create_server("127.0.0.1", 0, Path(self.temp_dir.name) / "routes.sqlite3")
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        base = f"http://127.0.0.1:{server.server_address[1]}"

        def request(path, payload):
            req = urllib.request.Request(
                base + path,
                data=json.dumps(payload).encode("utf-8"),
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=5) as response:
                return response.status, json.loads(response.read().decode("utf-8"))

        try:
            now = now_in_timezone()
            payload = event_payload(
                start_at=to_iso(now + timedelta(hours=20)),
                end_at=to_iso(now + timedelta(hours=22)),
                registration_deadline=to_iso(now + timedelta(hours=18)),
            )
            _, created = request("/api/events", payload)
            event = created["event"]
            _, registered = request(f"/api/join/{event['slug']}", registration_payload(8))
            attendee_id = registered["attendee"]["id"]
            status, checked = request(
                f"/api/events/{event['id']}/attendees/{attendee_id}/check-in",
                {"attendee_id": attendee_id},
            )
            self.assertEqual(status, 200)
            self.assertEqual(checked["result"], "checked_in")
            status, reminders = request(f"/api/events/{event['id']}/reminders", {})
            self.assertEqual(status, 200)
            self.assertEqual(reminders["created"], 0)
            _, second = request(f"/api/join/{event['slug']}", registration_payload(9))
            status, reminders = request(f"/api/events/{event['id']}/reminders", {})
            self.assertEqual(status, 200)
            self.assertEqual(reminders["created"], 1)
            status, duplicate_scan = request(f"/api/events/{event['id']}/reminders", {})
            self.assertEqual(status, 200)
            self.assertEqual(duplicate_scan["created"], 0)
            status, cancelled = request(
                f"/api/events/{event['id']}/attendees/{second['attendee']['id']}/cancel",
                {},
            )
            self.assertEqual(status, 200)
            self.assertTrue(cancelled["ok"])
        finally:
            server.shutdown()
            server.server_close()
            thread.join(timeout=5)


if __name__ == "__main__":
    unittest.main()
