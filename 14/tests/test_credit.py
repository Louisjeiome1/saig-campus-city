"""从项目根目录执行 python -B -X utf8 -m unittest discover -s 14/tests -v。"""
import json
import sys
import tempfile
import threading
import unittest
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from decimal import Decimal, ROUND_HALF_UP
from http.client import HTTPConnection
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from engine import InvalidAction, detect, initialize, settle, transact
from run import make_server


def sample_event(number, minute, a, b, stars=5):
    stamp = datetime(2026, 1, 1) + timedelta(minutes=minute)
    return {"id": number, "at": stamp.isoformat(" "), "a": a, "b": b, "status": "已完成",
            "ra": {"stars": stars}, "rb": {"stars": 5}}


class RulesTest(unittest.TestCase):
    def test_score_and_rounding(self):
        self.assertEqual(settle(0, 0, 0, 0), (None, None))
        self.assertEqual(settle(1, 0, 0, 0), (1000, 88))
        self.assertEqual(settle(0, 1, 0, 0), (0, 18))
        self.assertEqual(settle(1, 0, 5, 1), (1000, 100))
        self.assertEqual(settle(8, 1, 13, 3), (889, 88))
        self.assertEqual(settle(15, 1, 51, 11), (938, 93))
        self.assertEqual(settle(3, 1, 12, 3), (750, 77))

    def test_pair_roles_and_inclusive_week(self):
        items = [sample_event(705, 0, "乙", "甲", 1), sample_event(512, 6000, "甲", "乙"),
                 sample_event(357, 10080, "甲", "乙")]
        self.assertEqual(detect(items[::-1])["pair"], [357, 512, 705])
        items[-1] = sample_event(357, 10081, "甲", "乙")
        self.assertEqual(detect(items)["pair"], [])

    def test_burst_unique_and_inclusive_hour(self):
        group = [sample_event(i, i * 20, name, "戊") for i, name in enumerate("甲乙丙丁")]
        self.assertEqual(detect(group)["burst"], [0, 1, 2, 3])
        for last in (sample_event(3, 61, "丁", "戊"), sample_event(3, 60, "甲", "戊"),
                     sample_event(3, 60, "丁", "戊", 4)):
            self.assertEqual(detect(group[:3] + [last])["burst"], [])

    def test_loop_direction_time_and_sealed(self):
        items = [sample_event(7, 0, "甲", "乙"), sample_event(2, 1440, "乙", "丙"),
                 sample_event(3, 300, "丙", "甲")]
        self.assertEqual(detect(items)["loop"], [2, 3, 7])
        for changed in (sample_event(2, 1441, "乙", "丙"), sample_event(2, 1440, "丙", "乙"),
                        sample_event(2, 900, "乙", "丙", 4), dict(items[1], ra=None),
                        dict(items[1], status="争议中")):
            self.assertEqual(detect([items[0], changed, items[2]])["loop"], [])

    def test_overlap_and_late_window(self):
        group = [sample_event(i, t, a, "戊") for i, (a, t) in
                 enumerate(zip("甲甲甲乙丙丁", [0, 180, 200, 210, 230, 240]))]
        result = detect(group)
        self.assertEqual(result["pair"], [0, 1, 2])
        self.assertEqual(result["burst"], [1, 2, 3, 4, 5])


class DatabaseTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory(dir=ROOT)
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name) / "credit.sqlite3"
        initialize(self.path)
        self.before = transact(self.path)

    def review(self, **edits):
        body = dict(id=240, side="a", stars=5, tags=["交接顺利"], revision=0)
        body.update(edits)
        return transact(self.path, "reviews", body)

    def decide(self, oid, outcome, revision):
        return transact(self.path, "decisions", dict(id=oid, outcome=outcome, revision=revision))

    def test_data_and_controls(self):
        rows = self.before["orders"]
        self.assertEqual(len({row["id"] for row in rows}), 240)
        self.assertEqual(len(self.before["credits"]), 48)
        self.assertTrue(all(1 <= row["points"] <= 50 and row["a"] != row["b"] for row in rows))
        self.assertEqual(Counter(row["status"] for row in rows), {"已完成": 209, "争议中": 13, "已失约": 18})
        self.assertEqual(Counter(int(bool(row["ra"])) + int(bool(row["rb"]))
                                 for row in rows if row["status"] == "已完成"), {0: 15, 1: 11, 2: 183})
        self.assertEqual(self.before["hits"], dict(pair=[211, 212, 213], burst=[214, 215, 216, 217],
                                                   loop=[218, 219, 220]))
        controls = [row for row in rows if 221 <= row["id"] <= 230]
        self.assertEqual(len(controls), 10)
        self.assertFalse(any(row["risk"] for row in controls))

    def test_reconcile_all_students(self):
        # 使用样本预期的异常范围与 Decimal 独立核算，避免照抄生产结算算法。
        rows = self.before["orders"]
        for name, credit in self.before["credits"].items():
            with self.subTest(name=name):
                mine = [row for row in rows if name in (row["a"], row["b"])]
                valid = [row for row in mine if row["status"] == "已完成" and not 211 <= row["id"] <= 220]
                received = [row["rb" if name == row["a"] else "ra"]["stars"] for row in valid
                            if row["ra"] and row["rb"]]
                count = len(valid)
                faults = sum(row["fault"] == name for row in mine)
                self.assertEqual((credit["done"], credit["missed"], credit["count"], credit["stars"]),
                                 (count, faults, len(received), sum(received)))
                self.assertEqual(credit["exempt"], sum(bool(row["fault"]) and row["fault"] != name for row in mine))
                self.assertEqual(credit["disputed"], sum(row["status"] == "争议中" for row in mine))
                if not count + faults:
                    self.assertIsNone(credit["score"])
                    self.assertIsNone(credit["rate"])
                    continue
                fraction = Decimal(count) / (count + faults)
                mean = Decimal(sum(received)) / len(received) if received else Decimal(3)
                score = (fraction * 70 + mean * 6).quantize(Decimal(1), rounding=ROUND_HALF_UP)
                rate = (fraction * 1000).quantize(Decimal(1), rounding=ROUND_HALF_UP)
                self.assertEqual((credit["score"], credit["rate"]), (score, rate))

    def test_both_directions_seal_and_reopen(self):
        state = self.review()
        self.assertEqual(state["orders"][0]["ra"], {"sealed": True})
        self.assertEqual(state["credits"], self.before["credits"])
        initialize(self.path)
        self.assertEqual(state, transact(self.path))
        with self.assertRaises(InvalidAction):
            self.review(revision=1)
        state = self.review(revision=1, side="b", stars=4, tags=["沟通清楚"])
        self.assertEqual(state["orders"][0]["ra"]["tags"], ["交接顺利"])
        self.assertEqual(state["orders"][0]["rb"]["stars"], 4)
        self.assertEqual(state["credits"]["江团"]["score"], 94)
        self.assertEqual(state["credits"]["江团"]["stars"], 56)
        self.assertEqual(state["credits"]["青柚"]["stars"], 52)
        self.assertEqual(state, transact(self.path))

    def test_unavailable_orders_and_bad_inputs(self):
        for changed in (dict(id=239), dict(id=238), dict(id=0), dict(side="c"), dict(stars=6),
                        dict(stars=0), dict(stars=True), dict(stars=2.5), dict(id=True), dict(revision=False),
                        dict(tags=["私填"]), dict(tags=["交接顺利"] * 2), dict(tags=[[]]),
                        dict(tags=["准时赴约", "沟通清楚", "交接顺利", "交接有遗漏"])):
            with self.subTest(changed=changed), self.assertRaises(InvalidAction):
                self.review(**changed)
        with self.assertRaises(InvalidAction):
            self.decide(224, "allow", 0)
        with self.assertRaises(InvalidAction):
            self.decide(211, "other", 0)
        self.assertEqual(self.before, transact(self.path))

    def test_conflict_writes_once(self):
        def send(_):
            try:
                self.review()
                return 200
            except InvalidAction as exc:
                return exc.code

        with ThreadPoolExecutor(max_workers=4) as pool:
            self.assertEqual(sorted(pool.map(send, range(4))), [200, 409, 409, 409])
        self.assertEqual(transact(self.path)["revision"], 1)
        with self.assertRaises(InvalidAction):
            self.review(side="b", revision=0)
        self.assertEqual(self.review(side="b", revision=1)["revision"], 2)

    def test_manual_decision_resettles_both(self):
        allowed = self.decide(212, "allow", 0)
        self.assertEqual(allowed["credits"]["小满"]["score"], 94)
        self.assertEqual(allowed["credits"]["白果"]["score"], 100)
        self.assertEqual(allowed["credits"]["小满"]["held"], 2)
        self.assertEqual(allowed, transact(self.path))
        excluded = self.decide(212, "exclude", 1)
        self.assertEqual(excluded["credits"]["白果"]["excluded"], 1)
        self.assertEqual(excluded["credits"]["小满"]["score"], 88)
        self.assertEqual(excluded["hits"], self.before["hits"])
        self.assertEqual(self.decide(212, "pending", 2)["credits"], self.before["credits"])

    def test_new_mutual_order_recalculates_risk(self):
        self.assertEqual(self.before["credits"]["小满"]["score"], 88)
        waiting = self.review(id=232, side="b", stars=2)
        self.assertEqual(waiting["hits"], self.before["hits"])
        changed = self.review(id=232, side="a", stars=4, revision=1)
        self.assertEqual(changed["hits"]["pair"], [211, 212, 213, 232])
        self.assertIsNone(changed["credits"]["小满"]["score"])
        self.assertEqual(changed["credits"]["白果"]["held"], 4)
        restored = self.decide(232, "allow", 2)
        self.assertEqual(restored["credits"]["小满"]["score"], 94)
        self.assertEqual(restored["credits"]["白果"]["score"], 82)

    def test_local_http(self):
        with make_server(0, self.path.parent) as server:
            worker = threading.Thread(target=server.serve_forever, daemon=True)
            worker.start()
            origin = "http://127.0.0.1:" + str(server.server_port)

            def request(path, headers=None, body=None):
                connection = HTTPConnection("127.0.0.1", server.server_port, timeout=3)
                try:
                    connection.request("GET" if body is None else "POST", path, body, headers or {})
                    response = connection.getresponse()
                    return response.status, response.read()
                finally:
                    connection.close()

            try:
                self.assertEqual(server.server_address[0], "127.0.0.1")
                self.assertEqual(json.loads(request("/api/state")[1]), self.before)
                for url in ("/data/credit.sqlite3", "/orders.csv", "/run.py", "/../engine.py"):
                    self.assertEqual(request(url)[0], 404)
                self.assertEqual(request("/api/state", {"Host": "invalid.test"})[0], 403)
                self.assertEqual(request("/api/state", {"Origin": "http://external.test"})[0], 403)
                payload = json.dumps(dict(id=240, side="a", stars=5, revision=0, tags=[]))
                self.assertEqual(request("/api/reviews", {}, payload)[0], 403)
                headers = {"Content-Type": "application/json", "Origin": origin}
                self.assertEqual(request("/api/reviews", headers, payload)[0], 200)
                self.assertEqual(request("/api/reviews", headers, payload)[0], 409)
                self.assertEqual(request("/api/reviews", headers, "{")[0], 400)
            finally:
                server.shutdown()
                worker.join(3)


if __name__ == "__main__":
    unittest.main()
