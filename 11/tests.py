import sqlite3
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from tempfile import TemporaryDirectory
from contextlib import closing
from orders import api, parse, terms, PEOPLE

DEAL = dict(meal="鱼香肉丝饭",dest="东苑一栋",due="12:30",price="6")
SEND = dict(id="1259ac" * 4,actor="P00",terms=DEAL,confirm=True)

class Lunch(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.task = api("send", SEND, self.db, "class")["task"]

    def act(self, action, actor="P00", **extra):
        payload = dict(actor=actor,id=self.task["id"],version=self.task["version"])
        payload.update(extra)
        self.task = api(action, payload, self.db, "class")["task"]

    def test_parse(self):
        self.assertEqual(parse("帮我带份鱼香肉丝饭，十二点半前送到东苑一栋，跑腿费六积分"),DEAL)
        for sentence,meal,dest,time,price in [
            ("下午五点四十送到南苑五栋，带份热干面，8.5积分","热干面","南苑五栋","17:40","8.5"),
            ("中午十二点半前带份牛肉面到图书馆，给五积分","牛肉面","图书馆","12:30","5"),
            ("带份饭送到三号楼，12点前，给3块","饭","竹园三栋","12:00","3"),
            ("帮我买一份饺子，11:50之前，跑腿费 7","饺子","","11:50","7"),
        ]:
            self.assertEqual(parse(sentence),dict(meal=meal,dest=dest,due=time,price=price))

    def test_validation(self):
        for key,value in [("price","50.01"),("price","0"),("price","0.001"),("meal","我的手机"),
                          ("meal","13800000000"),("due","25:30"),("dest","宿舍内")]:
            with self.assertRaises(ValueError):
                terms({**DEAL,key:value})
        self.assertEqual(terms({**DEAL,"price":"50"})["price"],"50.00")

    def test_consent(self):
        self.assertEqual(len(PEOPLE),24)
        self.assertEqual([c["status"] for c in self.task["contacts"]],["pending","pending","skip"])
        with self.assertRaises(ValueError):
            api("send",{**SEND,"confirm":False},self.db,"class")
        with self.assertRaises(ValueError):
            api("state",{"id":SEND["id"]},self.db,"other")
        with self.assertRaises(ValueError):
            self.act("more",confirm=True)
        with self.assertRaises(ValueError):
            self.act("offer","P13",terms=DEAL,confirm=True)
        with self.assertRaises(ValueError):
            self.act("offer","P01",terms=DEAL)
        self.act("offer","P01",terms=DEAL,confirm=True)
        with self.assertRaises(ValueError):
            self.act("accept",terms=DEAL,confirm=True)
        self.act("reject")
        self.act("pass","P07")
        self.act("more",confirm=True)
        self.assertEqual(len({c["agent"] for c in self.task["contacts"]}),6)
        self.act("cancel",confirm=True)
        self.assertEqual(self.task["phase"],"cancelled")
        self.assertEqual(self.task["paid"],"0.00")

    def test_complete(self):
        self.act("offer","P01",terms={**DEAL,"price":"7.5"},confirm=True)
        self.act("accept",terms=self.task["offer"],confirm=True)
        with self.assertRaises(ValueError):
            self.act("arrive","P07",confirm=True)
        self.act("arrive","P01",confirm=True)
        with self.assertRaises(ValueError):
            self.act("receive")
        self.act("receive",confirm=True)
        with self.assertRaises(ValueError):
            self.act("receive",confirm=True)
        self.act("rate",stars=5)
        with self.assertRaises(ValueError):
            self.act("rate",stars=3)
        self.act("rate","P01",stars=4)
        replay = api("send", SEND, self.db, "class")
        self.assertEqual(len(replay["history"]),1)
        self.assertEqual(replay["task"]["phase"],"done")
        self.assertEqual(self.task["paid"],"7.50")
        self.assertEqual([m["type"] for m in self.task["events"]].count("receive"),1)

    def test_simultaneous_offers(self):
        with TemporaryDirectory() as folder:
            path = Path(folder)/"lunch.sqlite"
            def submit(action,body):
                with closing(sqlite3.connect(path)) as db,db:
                    db.execute("BEGIN IMMEDIATE")
                    try:
                        return api(action,body,db,"session")["task"]["partner"] if action=="offer" else api(action,body,db,"session")
                    except ValueError:
                        return "conflict"
            submit("send",SEND)
            with ThreadPoolExecutor(max_workers=2) as workers:
                replies = list(workers.map(lambda actor:submit("offer",{**SEND,"version":1,"actor":actor}),["P01","P07"]))
            self.assertEqual(replies.count("conflict"),1)
            self.assertIn(submit("state",{})["task"]["partner"],{"P01","P07"})

if __name__ == "__main__":
    unittest.main(verbosity=2)
