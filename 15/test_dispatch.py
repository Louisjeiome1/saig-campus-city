"""在临时目录验证实际业务逻辑和本机 HTTP 入口。"""
from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
import unittest
from urllib.error import HTTPError
from urllib.request import Request, build_opener, ProxyHandler

import dispatch as d
from run import Store, create_server


class MatchingTests(unittest.TestCase):
    def setUp(self):
        self.cfg = d.initial_settings()
        self.job = self.cfg["draft"]

    def test_ten_independent_cases(self):
        report = d.run_cases(self.cfg)
        self.assertEqual(report["stats"], {
            "total": 10, "wins": 10, "sum": 13, "average": 1.3, "within": 10,
            "peak": 3, "duplicates": 0, "passed": True})
        self.assertEqual([row["count"] for row in report["rows"]], [2, 1, 1, 1, 1, 2, 1, 1, 1, 2])
        for order in report["orders"]:
            asked = set()
            for turn in order["rounds"]:
                self.assertIn(len(turn["replies"]), (1, 2, 3))
                for reply in turn["replies"]:
                    self.assertNotIn(reply["id"], asked)
                    asked.add(reply["id"])
                    p = next(r for r in order["ranking"] if r["id"] == reply["id"])
                    self.assertFalse(p["reasons"])
                    self.assertLessEqual(p["meters"], turn["radius"])
        print("默认十条统计", report["stats"])

    def test_four_factors_and_exclusions(self):
        order = d.preview(self.job, self.cfg)
        first = order["ranking"][0]
        self.assertEqual((first["name"], first["meters"], first["intent"]), ("小浪", 174, 98))
        self.assertEqual(first["parts"], dict(distance=30.94, free=25, will=24.50, credit=14.40))
        self.assertEqual(first["score"], 94.84)
        self.assertEqual([i["id"] for i in order["next"]["replies"]], [1, 2, 3])
        self.assertEqual(order["next"]["available"], 4)
        self.cfg["pool"][0]["online"] = False
        self.cfg["pool"][1]["will"] = 0
        self.cfg["pool"][2]["end"] = "12:19"
        self.cfg["pool"][3]["credit"] = 74
        order = d.preview(self.job, self.cfg)
        excluded = {p["id"]: p["reasons"] for p in order["ranking"] if p["reasons"]}
        for idx, word in enumerate(["暂停", "意愿", "空闲", "信用"], 1):
            self.assertIn(word, excluded[idx][0])

    def test_reweight_and_tiebreak(self):
        self.cfg["rules"].update(distance=0, free=0, will=0, credit=51)
        self.cfg["pool"][3].update(credit=100)
        order = d.preview(self.job, self.cfg)
        self.assertEqual(order["next"]["replies"][0]["id"], 4)
        self.assertEqual(order["ranking"][0]["score"], 100)
        self.cfg["pool"][0].update(credit=100)
        order = d.preview(self.job, self.cfg)
        self.assertEqual(order["next"]["replies"][0]["id"], 1)

    def test_full_coverage_and_preference(self):
        self.cfg["pool"][0].update(start="12:00", end="12:20", will=98)
        row = next(p for p in d.preview(self.job, self.cfg)["ranking"] if p["id"] == 1)
        self.assertFalse(row["reasons"])
        self.assertEqual(row["margin"], 0)
        self.assertEqual(row["parts"]["free"], 15)
        self.assertEqual(row["intent"], 100)
        self.job["kind"] = "学习互助"
        row = next(p for p in d.preview(self.job, self.cfg)["ranking"] if p["id"] == 1)
        self.assertEqual(row["intent"], 98)

    def test_expand_only_when_everyone_finished(self):
        order = d.start_order(self.job, self.cfg)
        d.record_reply(order, 1, "婉拒", "手动模拟")
        self.assertRaises(d.Invalid, d.ask, order)
        for idx in (1, 4):
            self.assertRaises(d.Invalid, d.record_reply, order, idx, "接单", "手动模拟")
        d.simulate_round(order)
        self.assertEqual(order["status"], "待扩围")
        self.assertEqual(order["next"]["radius"], 650)
        self.assertEqual([r["id"] for r in order["next"]["replies"]], [4, 7, 6])
        d.ask(order)
        d.record_reply(order, 7, "接单", "手动模拟")
        self.assertEqual([r["status"] for r in order["rounds"][-1]["replies"]],
                         ["已撤回", "接单", "已撤回"])
        self.assertRaises(d.Invalid, d.ask, order)
        self.assertRaises(d.Invalid, d.record_reply, order, 4, "接单", "手动模拟")

    def test_all_decline_or_timeout(self):
        for p in self.cfg["pool"]:
            p["mode"] = "婉拒"
        self.cfg["rules"].update(batch=1, step=50)
        self.job["radius"] = 50
        order = d.start_order(self.job, self.cfg)
        self.assertEqual(order["rounds"][0]["skips"], 3)
        d.simulate_round(order, timeout=True)
        self.assertEqual(order["rounds"][0]["replies"][0]["status"], "超时")
        d.finish_simulation(order)
        row = d.summary(order)
        self.assertEqual((row["status"], row["count"], row["asked"], row["duplicates"]),
                         ("无人接单", 12, 12, 0))
        self.assertIsNone(d.statistics([row])["average"])
        self.assertFalse(d.statistics([row] * 10)["passed"])

    def test_failed_case_prevents_pass(self):
        self.cfg["cases"][0]["minimum"] = 100
        report = d.run_cases(self.cfg)
        self.assertEqual(report["rows"][0]["status"], "无人符合")
        self.assertEqual(report["rows"][0]["count"], 0)
        self.assertEqual(report["stats"]["wins"], 9)
        self.assertFalse(report["stats"]["passed"])

    def test_validation(self):
        for invalid in [{"radius": 49}, {"minimum": True}, {"duration": 0}, {"start": "25:15"},
                        {"start": "23:59"}, {"title": "请填写学号"}, {"title": "模拟1234567"},
                        {"site": "未知"}, {"kind": "未知"}]:
            self.assertRaises(d.Invalid, d.demand_from, self.job | invalid)
        for invalid in [{"batch": 4}, {"batch": False}, {"step": 0}, dict.fromkeys(d.WEIGHTS, 0)]:
            self.assertRaises(d.Invalid, d.rules_from, self.cfg["rules"] | invalid)
        for invalid in [{"name": "青团"}, {"x": 2001}, {"end": "01:00"}, {"online": 1}]:
            self.assertRaises(d.Invalid, d.member_from, self.cfg["pool"][0] | invalid, self.cfg["pool"])


class LocalTests(unittest.TestCase):
    def setUp(self):
        self.temp = TemporaryDirectory(dir=Path(__file__).resolve().parent)
        self.directory = Path(self.temp.name)
        self.server = create_server(0, self.directory)
        self.worker = Thread(target=self.server.serve_forever, kwargs={"poll_interval": 0.05}, daemon=True)
        self.worker.start()
        self.base = f"http://127.0.0.1:{self.server.server_port}"
        self.state = self.server.store.read("/api/state")

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.worker.join()
        self.temp.cleanup()

    def http(self, path, data=None, **headers):
        raw = json.dumps(data).encode() if data is not None else None
        req = Request(self.base + path, data=raw, headers={"Content-Type": "application/json", **headers})
        try:
            response = build_opener(ProxyHandler({})).open(req, timeout=5)
        except HTTPError as err:
            response = err
        with response:
            payload = response.read()
            if response.headers.get_content_type() == "application/json":
                payload = json.loads(payload)
            return response.status, payload

    def change(self, action, value=None, code=200):
        body = {"version": self.state["version"], "action": action, "value": value or {}}
        status, data = self.http("/api/action", body)
        self.assertEqual(status, code, data.get("error"))
        if code == 200:
            self.state = data
        return data

    def test_web_boundary_and_assets(self):
        for path in ("/", "/app.js", "/art.js", "/campus.svg", "/style.css"):
            self.assertEqual(self.http(path)[0], 200)
        for path in ("/data/dispatch.sqlite3", "/run.py", "/api/orders/99"):
            self.assertEqual(self.http(path)[0], 404)
        self.assertEqual(self.http("/api/state", Host="external.invalid")[0], 403)
        self.assertEqual(self.http("/api/action", {}, Origin="http://external.invalid")[0], 403)
        self.assertEqual(self.http("/api/action", [])[0], 400)

    def test_save_snapshot_resume_and_cancel(self):
        job = self.state["draft"] | {"duration": 23}
        self.change("save", job)
        self.change("start", job)
        original = deepcopy(self.state["current"])
        self.change("start", job, 400)
        self.change("member", self.state["pool"][0] | {"will": 0})
        self.change("rules", self.state["rules"] | {"batch": 1})
        self.assertEqual(Store(self.directory).read("/api/state")["current"], original)
        self.change("reply", {"id": 1, "order": 1, "status": "婉拒"})
        self.change("reply", {"id": 1, "order": 1, "status": "接单"}, 400)
        self.change("ask", {"order": 1}, 400)
        self.change("cancel", {"order": 1})
        self.assertEqual(self.state["current"]["status"], "已取消")
        self.change("new", job)
        self.change("start", job)
        self.assertEqual(self.state["current"]["rounds"][0]["replies"][0]["id"], 2)
        self.assertEqual(len(self.state["current"]["rounds"][0]["replies"]), 1)
        self.change("finish", {"order": 2})
        self.assertEqual(self.state["current"]["status"], "已接单")
        self.change("new", job)
        error = self.change("start", job | {"radius": 400, "title": " " + job["title"]}, 400)
        self.assertIn("勿重复", error["error"])
        self.assertEqual(len(self.http("/api/history")[1]), 2)
        self.assertEqual(self.http("/api/orders/1")[1]["status"], "已取消")

    def test_concurrent_acceptance(self):
        self.change("start", self.state["draft"])
        def attempt(idx):
            return self.http("/api/action", {"action": "reply", "version": 1,
                               "value": {"order": 1, "id": idx, "status": "接单"}})[0]
        with ThreadPoolExecutor(3) as executor:
            self.assertEqual(sorted(executor.map(attempt, [1, 2, 3])), [200, 409, 409])
        current = self.http("/api/state")[1]["current"]
        replies = current["rounds"][0]["replies"]
        self.assertEqual(sum(r["status"] == "接单" for r in replies), 1)
        self.assertEqual(sum(r["status"] == "已撤回" for r in replies), 2)

    def test_ten_live_requests_and_isolation(self):
        for idx, job in enumerate(self.state["examples"], 1):
            if idx > 1:
                self.change("new", job)
            self.change("start", job)
            self.change("finish", {"order": idx})
        live = self.state["stats"]
        self.assertTrue(live["passed"])
        self.assertEqual(live["sum"], 13)
        self.change("test")
        self.assertEqual(self.state["report"]["stats"], live)
        self.assertEqual(self.http("/api/report/0")[1]["winner"], 4)
        self.change("case", self.state["cases"][0] | {"minimum": 100, "index": 0})
        self.assertIsNone(self.state["report"])
        self.change("test")
        self.assertFalse(self.state["report"]["stats"]["passed"])
        self.assertEqual(self.state["stats"], live)
        self.change("new", self.state["draft"])
        new_job = self.state["draft"] | {"title": "新增一条虚拟求助"}
        self.change("start", new_job)
        self.assertEqual(len(self.state["recent"]), 10)
        self.assertEqual(len(self.http("/api/history")[1]), 11)
        self.assertFalse(self.state["stats"]["passed"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
