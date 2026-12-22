"""豚豚互助簿：本地订单、双向封存、风险核查和信用结算。"""
import csv
import sqlite3
from collections import defaultdict
from contextlib import closing
from datetime import datetime, timedelta
from pathlib import Path

SAMPLE = Path(__file__).with_name("订单样本.csv")
TAGS = ("准时赴约", "沟通清楚", "交接顺利", "态度友好", "有些迟到", "沟通待改进", "交接有遗漏")
MODES = ("pair", "burst", "loop")
CONTROLS = {"pair": [221, 222, 223], "burst": [224, 225, 226, 227], "loop": [228, 229, 230]}
SCHEMA = (
    """CREATE TABLE IF NOT EXISTS orders(
        id INTEGER PRIMARY KEY, at TEXT NOT NULL, title TEXT NOT NULL, place TEXT NOT NULL,
        points INTEGER CHECK(points BETWEEN 1 AND 50), a TEXT NOT NULL, b TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('已完成','争议中','已失约')),
        fault TEXT NOT NULL, CHECK(a <> b),
        CHECK((status='已失约' AND fault IN (a,b)) OR (status!='已失约' AND fault=''))
    )""",
    """CREATE TABLE IF NOT EXISTS reviews(
        oid INTEGER REFERENCES orders(id), side TEXT CHECK(side IN ('a','b')),
        stars INTEGER NOT NULL CHECK(stars BETWEEN 1 AND 5), tags TEXT NOT NULL,
        PRIMARY KEY(oid,side)
    )""",
    """CREATE TABLE IF NOT EXISTS decisions(
        oid INTEGER PRIMARY KEY REFERENCES orders(id),
        outcome TEXT NOT NULL CHECK(outcome IN ('allow','exclude'))
    )""",
    "CREATE TABLE IF NOT EXISTS meta(revision INTEGER NOT NULL)",
)


class InvalidAction(ValueError):
    def __init__(self, message, code=400):
        self.code = code
        super().__init__(message)


def connect(path):
    db = sqlite3.connect(path, timeout=8)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys=ON")
    return db


def initialize(path):
    path.parent.mkdir(parents=True, exist_ok=True)
    with closing(connect(path)) as db, db:
        db.execute("BEGIN IMMEDIATE")
        for statement in SCHEMA:
            db.execute(statement)
        if db.execute("SELECT revision FROM meta").fetchone():
            return
        with SAMPLE.open(encoding="utf-8-sig", newline="") as file:
            rows = csv.reader(file)
            next(rows)
            for row in rows:
                oid, at, title, place, points, a, b, status, fault, given_a, given_b = row
                datetime.fromisoformat(at)
                db.execute("INSERT INTO orders VALUES (?,?,?,?,?,?,?,?,?)",
                           (int(oid), at, title, place, int(points), a, b, status, fault))
                for side, stars in (("a", given_a), ("b", given_b)):
                    if stars:
                        if status != "已完成":
                            raise ValueError("只有已完成订单可以有评价")
                        tag = TAGS[int(oid) % 4] if int(stars) >= 4 else TAGS[4 + int(oid) % 3]
                        db.execute("INSERT INTO reviews VALUES (?,?,?,?)", (oid, side, int(stars), tag))
        db.execute("INSERT INTO meta VALUES (0)")


def detect(orders):
    """仅看订单事实，返回每种模式命中的全部订单，包括窗口边界。"""
    hits = {mode: set() for mode in MODES}
    pairs, helpers, outgoing = defaultdict(list), defaultdict(list), defaultdict(list)
    for order in orders:
        if order["status"] != "已完成" or not (order["ra"] and order["rb"]):
            continue
        a, b = order["a"], order["b"]
        event = (datetime.fromisoformat(order["at"]), order["id"], a, b)
        pairs[tuple(sorted((a, b)))].append(event)
        if order["ra"]["stars"] == order["rb"]["stars"] == 5:
            helpers[b].append(event)
            outgoing[a].append(event)

    for mode, groups, duration in (("pair", pairs, timedelta(days=7)),
                                   ("burst", helpers, timedelta(hours=1))):
        for events in groups.values():
            events.sort()
            start = 0
            for end, current in enumerate(events):
                while current[0] - events[start][0] > duration:
                    start += 1
                window = events[start:end + 1]
                if mode == "pair" and len(window) >= 3:
                    hits[mode].update(item[1] for item in window)
                if mode == "burst" and len({item[2] for item in window}) >= 4:
                    hits[mode].update(item[1] for item in window)

    for a, events in outgoing.items():
        for first in events:
            for second in outgoing.get(first[3], ()):
                c = second[3]
                if c == a:
                    continue
                for third in outgoing.get(c, ()):
                    if third[3] == a:
                        times = (first[0], second[0], third[0])
                        if max(times) - min(times) <= timedelta(hours=24):
                            hits["loop"].update((first[1], second[1], third[1]))
    return {key: sorted(ids) for key, ids in hits.items()}


def half_up(top, bottom):
    return (2 * top + bottom) // (2 * bottom)


def settle(done, missed, stars, count):
    """用整数分数保留精度。履约率展示为千分数，信用分仅在最后取整。"""
    total = done + missed
    if not total:
        return None, None
    numerator = 70 * done * (count or 1) + 6 * (stars if count else 3) * total
    return half_up(1000 * done, total), half_up(numerator, total * (count or 1))


def credit_book(orders):
    names = {"春卷"}  # 无历史的新同学
    for order in orders:
        names.update((order["a"], order["b"]))
    book = {name: dict(done=0, missed=0, stars=0, count=0, disputed=0, exempt=0, held=0, excluded=0)
            for name in sorted(names)}
    for order in orders:
        for side, received in (("a", "rb"), ("b", "ra")):
            name = order[side]
            account = book[name]
            if order["status"] == "争议中":
                account["disputed"] += 1
            elif order["status"] == "已失约":
                account["missed" if order["fault"] == name else "exempt"] += 1
            elif order["risk"] and order["decision"] != "allow":
                account["excluded" if order["decision"] == "exclude" else "held"] += 1
            else:
                account["done"] += 1
                if order["ra"] and order["rb"]:
                    account["stars"] += order[received]["stars"]
                    account["count"] += 1
    for account in book.values():
        account["rate"], account["score"] = settle(
            account["done"], account["missed"], account["stars"], account["count"])
    return book


def snapshot(db):
    revision = db.execute("SELECT revision FROM meta").fetchone()[0]
    orders = {}
    for row in db.execute("""SELECT orders.*, COALESCE(outcome,'pending') AS decision
                             FROM orders LEFT JOIN decisions ON oid=id ORDER BY at DESC, id DESC"""):
        orders[row["id"]] = dict(row, ra=None, rb=None)
    for review in db.execute("SELECT * FROM reviews"):
        orders[review["oid"]]["r" + review["side"]] = {
            "stars": review["stars"], "tags": review["tags"].split()}

    items = list(orders.values())
    hits = detect(items)
    for order in items:
        order["risk"] = [mode for mode, ids in hits.items() if order["id"] in ids]
        # 单边给星仅在本地数据库中保存，公开响应只给出已提交状态。
        if not (order["ra"] and order["rb"]):
            for key in ("ra", "rb"):
                if order[key]:
                    order[key] = {"sealed": True}
    return dict(revision=revision, orders=items, credits=credit_book(items),
                hits=hits, controls=CONTROLS, tags=list(TAGS))


def save_review(db, order, body):
    if order["status"] != "已完成":
        raise InvalidAction("只有已完成的订单能互评。", 409)
    side, stars, tags = body.get("side"), body.get("stars"), body.get("tags")
    if side not in ("a", "b") or type(stars) is not int or not 1 <= stars <= 5:
        raise InvalidAction("请以订单一方的身份选择 1 至 5 星。")
    if (not isinstance(tags, list) or len(tags) > 3 or any(tag not in TAGS for tag in tags)
            or len(set(tags)) != len(tags)):
        raise InvalidAction("请选择最多三个不同的预设标签。")
    try:
        db.execute("INSERT INTO reviews VALUES (?,?,?,?)",
                   (order["id"], side, stars, " ".join(tags)))
    except sqlite3.IntegrityError as exc:
        raise InvalidAction("这一方已提交评价，请切换到另一方。", 409) from exc


def transact(path, action=None, body=None):
    """在同一事务内验证、写入并重新结算，旧版页面须刷新后重试。"""
    with closing(connect(path)) as db, db:
        db.execute("BEGIN IMMEDIATE" if action else "BEGIN")
        if not action:
            return snapshot(db)
        if not isinstance(body, dict) or type(body.get("id")) is not int:
            raise InvalidAction("缺少有效的订单号。")
        revision = db.execute("SELECT revision FROM meta").fetchone()[0]
        if type(body.get("revision")) is not int or body["revision"] != revision:
            raise InvalidAction("其他窗口已更新记录，请刷新后重试。", 409)
        order = db.execute("SELECT * FROM orders WHERE id=?", (body["id"],)).fetchone()
        if order is None:
            raise InvalidAction("找不到这笔订单。", 404)
        if action == "reviews":
            save_review(db, order, body)
        elif action == "decisions":
            outcome = body.get("outcome")
            if outcome not in ("allow", "exclude", "pending"):
                raise InvalidAction("请选择有效的复核结论。")
            if not any(order["id"] in ids for ids in snapshot(db)["hits"].values()):
                raise InvalidAction("这笔订单没有命中核查规则。", 409)
            db.execute("DELETE FROM decisions WHERE oid=?", (order["id"],))
            if outcome != "pending":
                db.execute("INSERT INTO decisions VALUES (?,?)", (order["id"], outcome))
        else:
            raise InvalidAction("操作不存在。", 404)
        db.execute("UPDATE meta SET revision=revision+1")
        return snapshot(db)
