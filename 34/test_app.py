import os
import shutil
import tempfile
import unittest
import json
from unittest.mock import patch
from http.client import HTTPConnection
from threading import Thread
from datetime import datetime, timedelta, timezone
from pathlib import Path


TEST_DIR = Path(tempfile.mkdtemp(prefix="saig34-test-", dir=Path(__file__).parent))
os.environ["SAIG34_DB"] = str(TEST_DIR / "test.db")
import app


class CafeTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        app.init_db()
        with app.db_session() as db:
            db.execute("DELETE FROM shifts")
            app.schedule(db, app.current_week())

    def setUp(self):
        app.DB_PATH = TEST_DIR / f"{self._testMethodName}.db"
        app.init_db()
        with app.db_session() as db:
            db.execute("DELETE FROM shifts")
            app.schedule(db, app.current_week())

    def test_schedule_20_employees_fair_available_no_conflicts(self):
        with app.db_session() as db:
            state = app.serialize_state(db)
            self.assertEqual(len(state["employees"]), 20)
            self.assertEqual(len({row["name"] for row in state["employees"]}), 20)
            self.assertEqual(app.validate_assignments(db, app.current_week()), [])
            self.assertEqual(len(state["shifts"]), 126)
            counts = [sum(row["employee_id"] == person["id"] for row in state["shifts"]) for person in state["employees"]]
            self.assertLessEqual(max(counts) - min(counts), 1)
            self.assertEqual(sum(counts), 126)

    def test_rebuild_does_not_confuse_moved_employees(self):
        with app.db_session() as db:
            before = [tuple(row) for row in db.execute("SELECT work_date, slot, role, employee_id FROM shifts ORDER BY work_date, slot, role")]
            for _ in range(10):
                result = app.schedule(db, app.current_week())
                self.assertEqual(app.validate_assignments(db, app.current_week()), [])
                self.assertEqual(result["gaps"], 0)
            after = [tuple(row) for row in db.execute("SELECT work_date, slot, role, employee_id FROM shifts ORDER BY work_date, slot, role")]
            self.assertEqual(before, after)
            self.assertEqual(result["assigned"], 126)

    def test_gaps_are_explicit(self):
        with app.db_session() as db:
            db.execute("DELETE FROM availability")
            result = app.schedule(db, app.current_week())
            self.assertEqual(result["assigned"], 0)
            self.assertEqual(result["gaps"], 126)
            self.assertEqual(len(app.validate_assignments(db, app.current_week())), 126)

    def test_training_idempotent(self):
        with app.db_session() as db:
            for _ in range(3):
                for course, *_ in app.COURSES:
                    db.execute("INSERT OR IGNORE INTO training VALUES (1, ?, ?)", (course, app.iso(app.utc_now())))
            self.assertEqual(db.execute("SELECT COUNT(*) FROM training WHERE employee_id=1").fetchone()[0], 3)

    def test_check_in_requires_training(self):
        with app.db_session() as db:
            shift = db.execute("SELECT * FROM shifts WHERE employee_id=1 LIMIT 1").fetchone()
            with self.assertRaisesRegex(ValueError, "培训"):
                app.check_in(db, {"employee_id": 1, "shift_id": shift["id"]}, app.utc_now())

    def test_duplicate_clicks_and_reload(self):
        with app.db_session() as db:
            db.executemany("INSERT INTO training VALUES (1, ?, ?)", [(course, app.iso(app.utc_now())) for course, *_ in app.COURSES])
            shift = db.execute("SELECT * FROM shifts WHERE employee_id=1 LIMIT 1").fetchone()
            start = datetime(2026, 12, 18, 23, 59, 50, tzinfo=timezone.utc)
            first = app.check_in(db, {"employee_id": 1, "shift_id": shift["id"], "token": "same"}, start)
            duplicate = app.check_in(db, {"employee_id": 1, "shift_id": shift["id"], "token": "same"}, start + timedelta(seconds=5))
            self.assertFalse(first["duplicate"])
            self.assertTrue(duplicate["duplicate"])
            self.assertEqual(db.execute("SELECT COUNT(*) FROM attendance").fetchone()[0], 1)
            active = app.serialize_state(db)["active"]
            self.assertEqual(active["check_in"], app.iso(start))
            result = app.check_out(db, {"employee_id": 1}, start + timedelta(seconds=20))
            self.assertEqual(result["seconds"], 20)
            self.assertEqual(result["payCents"], 16)
            repeated = app.check_out(db, {"employee_id": 1}, start + timedelta(seconds=40))
            self.assertTrue(repeated["duplicate"])
            record = db.execute("SELECT * FROM attendance").fetchone()
            self.assertEqual(record["check_out"], "2026-12-19T00:00:10.000Z")
            self.assertEqual(record["seconds"], 20)
            self.assertEqual(record["pay_cents"], 16)

    def test_rounding_whole_hour(self):
        with app.db_session() as db:
            db.executemany("INSERT INTO training VALUES (1, ?, ?)", [(course, app.iso(app.utc_now())) for course, *_ in app.COURSES])
            shift = db.execute("SELECT * FROM shifts WHERE employee_id=1 LIMIT 1").fetchone()
            start = datetime(2026, 12, 18, 8, tzinfo=timezone.utc)
            app.check_in(db, {"employee_id": 1, "shift_id": shift["id"]}, start)
            result = app.check_out(db, {"employee_id": 1}, start + timedelta(seconds=3600))
            self.assertEqual(result["payCents"], 2800)

    def test_active_shift_protected_on_rebuild(self):
        with app.db_session() as db:
            db.executemany("INSERT INTO training VALUES (1, ?, ?)", [(course, app.iso(app.utc_now())) for course, *_ in app.COURSES])
            shift = db.execute("SELECT * FROM shifts WHERE employee_id=1 LIMIT 1").fetchone()
            app.check_in(db, {"employee_id": 1, "shift_id": shift["id"]}, app.utc_now())
            app.schedule(db, app.current_week())
            self.assertEqual(app.validate_assignments(db, app.current_week()), [])
            updated = db.execute("SELECT * FROM shifts WHERE id=?", (shift["id"],)).fetchone()
            self.assertEqual(updated["employee_id"], 1)
            self.assertEqual(updated["status"], "working")

    def complete_shift(self, db, start=datetime(2026, 12, 18, 8, tzinfo=timezone.utc)):
        db.executemany("INSERT INTO training VALUES (1, ?, ?)", [(course, app.iso(app.utc_now())) for course, *_ in app.COURSES])
        shift = db.execute("SELECT * FROM shifts WHERE employee_id=1 LIMIT 1").fetchone()
        app.check_in(db, {"employee_id": 1, "shift_id": shift["id"], "token": "one"}, start)
        app.check_out(db, {"employee_id": 1}, start + timedelta(seconds=20))
        return shift

    def test_completed_shift_cannot_be_retimed(self):
        with app.db_session() as db:
            shift = self.complete_shift(db)
            with self.assertRaisesRegex(ValueError, "已经完成"):
                app.check_in(db, {"employee_id": 1, "shift_id": shift["id"], "token": "two"}, datetime(2026, 12, 19, tzinfo=timezone.utc))
            self.assertEqual(db.execute("SELECT COUNT(*) FROM attendance").fetchone()[0], 1)
            self.assertEqual(db.execute("SELECT seconds, pay_cents FROM attendance").fetchone()[:], (20, 16))

    def test_active_and_completed_availability_are_protected(self):
        with app.db_session() as db:
            shift = db.execute("SELECT * FROM shifts WHERE employee_id=1 LIMIT 1").fetchone()
            availability = {"employee_id": 1, "work_date": shift["work_date"], "slot": shift["slot"]}
            self.assertFalse(app.change_availability(db, availability)["available"])
            self.assertTrue(app.change_availability(db, availability)["available"])
            db.executemany("INSERT INTO training VALUES (1, ?, ?)", [(course, app.iso(app.utc_now())) for course, *_ in app.COURSES])
            app.check_in(db, {"employee_id": 1, "shift_id": shift["id"]}, app.utc_now())
            with self.assertRaisesRegex(ValueError, "正在计时"):
                app.change_availability(db, availability)
            app.check_out(db, {"employee_id": 1}, app.utc_now())
            with self.assertRaisesRegex(ValueError, "历史时段不可取消"):
                app.change_availability(db, availability)

    def test_availability_change_rebuild_has_no_false_conflicts(self):
        with app.db_session() as db:
            shift = db.execute("SELECT * FROM shifts WHERE employee_id=1 LIMIT 1").fetchone()
            db.execute("DELETE FROM availability WHERE employee_id=1 AND work_date=? AND slot=?", (shift["work_date"], shift["slot"]))
            result = app.schedule(db, app.current_week())
            self.assertEqual(app.validate_assignments(db, app.current_week()), [])
            self.assertNotEqual(db.execute("SELECT employee_id FROM shifts WHERE id=?", (shift["id"],)).fetchone()[0], 1)
            self.assertEqual(result["assigned"], 126)
            self.assertEqual(result["gaps"], 0)

    def test_pay_rounds_to_nearest_cent_and_rejects_backwards_clock(self):
        with app.db_session() as db:
            db.executemany("INSERT INTO training VALUES (1, ?, ?)", [(course, app.iso(app.utc_now())) for course, *_ in app.COURSES])
            shift = db.execute("SELECT * FROM shifts WHERE employee_id=1 LIMIT 1").fetchone()
            start = datetime(2026, 12, 18, 8, tzinfo=timezone.utc)
            app.check_in(db, {"employee_id": 1, "shift_id": shift["id"]}, start)
            with self.assertRaisesRegex(ValueError, "不能早于"):
                app.check_out(db, {"employee_id": 1}, start - timedelta(seconds=1))
            result = app.check_out(db, {"employee_id": 1}, start + timedelta(seconds=2))
            self.assertEqual(result["seconds"], 2)
            self.assertEqual(result["payCents"], 2)

    def test_all_attendance_and_old_active_record_survive_serialization(self):
        with app.db_session() as db:
            timestamp = datetime(2026, 12, 18, 8, tzinfo=timezone.utc)
            db.executemany(
                "INSERT INTO attendance(employee_id, shift_id, check_in, check_out, seconds, pay_cents, idempotency, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                [(index % 20 + 1, None, app.iso(timestamp), app.iso(timestamp), 1, 1, f"history-{index}", app.iso(timestamp)) for index in range(120)],
            )
            old = timestamp - timedelta(days=1)
            db.execute(
                "INSERT INTO attendance(employee_id, shift_id, check_in, idempotency, created_at) VALUES (1, NULL, ?, 'old-active', ?)",
                (app.iso(old), app.iso(old)),
            )
            state = app.serialize_state(db)
            self.assertEqual(len(state["attendance"]), 121)
            self.assertEqual(len({row["employee_id"] for row in state["attendance"]}), 20)
            self.assertEqual(state["active"]["idempotency"], "old-active")

    def test_serve_listens_before_optional_browser_open(self):
        server = app.ThreadingHTTPServer(("127.0.0.1", 0), app.Handler)
        events = []

        class Server:
            verbose = False

            def serve_forever(self):
                events.append("serving")

            def server_close(self):
                server.server_close()

        class Browser:
            def open(self, address):
                events.append(("open", address))

        with patch.object(app, "init_db"), patch.object(app, "db_session") as session, patch.object(app, "ThreadingHTTPServer", return_value=Server()) as factory, patch("webbrowser.open", side_effect=Browser().open), patch.object(app.threading, "Timer") as timer:
            session.return_value.__enter__.return_value.execute.return_value.fetchone.return_value = (1,)
            app.serve(5034, True)
            factory.assert_called_once_with(("127.0.0.1", 5034), app.Handler)
            self.assertEqual(events, ["serving"])
            timer.assert_called_once()
            self.assertEqual(timer.call_args.args[0], 0.2)
            timer.call_args.args[1]()
            self.assertEqual(events, ["serving", ("open", "http://127.0.0.1:5034")])


class ApiTest(unittest.TestCase):
    def setUp(self):
        app.DB_PATH = TEST_DIR / "api.db"
        app.init_db()
        with app.db_session() as db:
            app.schedule(db, app.current_week())
        self.server = app.ThreadingHTTPServer(("127.0.0.1", 0), app.Handler)
        self.server.verbose = False
        self.thread = Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join()

    def request(self, path, data=None):
        connection = HTTPConnection("127.0.0.1", self.server.server_port, timeout=5)
        body = json.dumps(data).encode() if data is not None else None
        connection.request("POST" if data is not None else "GET", path, body, {"Content-Type": "application/json"} if body else {})
        response = connection.getresponse()
        payload = json.loads(response.read())
        connection.close()
        return response.status, payload

    def test_http_lifecycle_protection_and_reset(self):
        status, state = self.request("/api/state")
        self.assertEqual(status, 200)
        shift = next(row for row in state["shifts"] if row["employee_id"] == 1)
        availability = {"employee_id": 1, "work_date": shift["work_date"], "slot": shift["slot"]}
        for course, *_ in app.COURSES:
            self.assertEqual(self.request("/api/training", {"employee_id": 1, "course": course})[0], 200)
        self.assertEqual(self.request("/api/check-in", {"employee_id": 1, "shift_id": shift["id"], "token": "api"})[0], 200)
        status, result = self.request("/api/availability", availability)
        self.assertEqual((status, result["error"]), (400, "该时段正在计时，请先结束上岗再修改可用时段"))
        self.assertEqual(self.request("/api/check-out", {"employee_id": 1})[0], 200)
        status, result = self.request("/api/availability", availability)
        self.assertEqual((status, result["error"]), (400, "该时段已完成上岗，历史时段不可取消"))
        status, result = self.request("/api/check-in", {"employee_id": 1, "shift_id": shift["id"], "token": "again"})
        self.assertEqual(status, 400)
        self.assertIn("已经完成", result["error"])
        self.assertEqual(self.request("/api/reset", {"confirmation": "重置演示"})[0], 200)
        _, state = self.request("/api/state")
        self.assertEqual(state["training"], [])
        self.assertEqual(state["attendance"], [])
        self.assertEqual(len(state["shifts"]), 126)
        self.assertTrue(all(row["employee_id"] for row in state["shifts"]))


if __name__ == "__main__":
    try:
        unittest.main(verbosity=2)
    finally:
        shutil.rmtree(TEST_DIR, ignore_errors=True)
