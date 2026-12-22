"""本地店主账户、可重试的整笔写入和按账户过滤的查询。"""
from contextlib import contextmanager
from datetime import date, datetime, timedelta
import hashlib
import hmac
import json
import random
import re
import secrets
import sqlite3

from ledger import ITEMS, SALES, Invalid, validate


SCHEMA = """
CREATE TABLE IF NOT EXISTS owners(
    id INTEGER PRIMARY KEY,
    name TEXT UNIQUE NOT NULL,
    salt BLOB NOT NULL,
    verifier BLOB NOT NULL
);
CREATE TABLE IF NOT EXISTS entries(
    id INTEGER PRIMARY KEY,
    owner INTEGER NOT NULL REFERENCES owners,
    day TEXT NOT NULL,
    stamp TEXT NOT NULL,
    lines TEXT NOT NULL,
    signature TEXT NOT NULL,
    sample INTEGER NOT NULL DEFAULT 0,
    version INTEGER NOT NULL DEFAULT 1,
    void INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS by_day ON entries(owner, day, signature);
CREATE TABLE IF NOT EXISTS receipts(
    owner INTEGER NOT NULL REFERENCES owners,
    nonce TEXT NOT NULL,
    payload TEXT NOT NULL,
    entry_id INTEGER NOT NULL REFERENCES entries,
    PRIMARY KEY(owner, nonce)
);
"""


class Conflict(Invalid):
    def __init__(self, message, duplicate=None):
        super().__init__(message)
        self.duplicate = duplicate


def digest(raw):
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def signature(lines):
    return digest(json.dumps(sorted((r["name"], r["qty"], r["cents"]) for r in lines)))


def insert(conn, owner, day, lines, stamp, sample=False):
    return conn.execute(
        "INSERT INTO entries(owner,day,stamp,lines,signature,sample) VALUES(?,?,?,?,?,?)",
        (owner, day, stamp, json.dumps(lines, ensure_ascii=False), signature(lines), int(sample)),
    ).lastrowid


def seed(conn, owner, today):
    rng = random.Random(1806)
    for back in range(30, 0, -1):
        day = today - timedelta(days=back)
        # 模拟周末客流增加与轻微日波动。两张日汇单分别记进货、销售。
        flow = (1.2 if day.weekday() >= 5 else 1.0) * rng.uniform(.87, 1.15)
        sold = []
        for dish, typical in zip(SALES, [48, 27, 14, 7, 12, 36, 19, 11]):
            count = max(1, round(typical * flow) + rng.randint(-3, 3))
            sold.append(dict(name=dish["name"], qty=count * 1000, cents=count * dish["price"]))
        inputs = {}
        for row in sold:
            for name, weight in ITEMS[row["name"]]["recipe"].items():
                inputs[name] = inputs.get(name, 0) + row["qty"] // 1000 * weight
        bought = []
        for name, qty in inputs.items():
            rounded = (qty + 499) // 500 * 500
            bought.append(dict(name=name, qty=rounded, cents=(rounded * ITEMS[name]["price"] + 500) // 1000))
        insert(conn, owner, day.isoformat(), validate(bought), "06:20", True)
        insert(conn, owner, day.isoformat(), validate(sold), "19:30", True)


class Store:
    def __init__(self, folder):
        folder.mkdir(parents=True, exist_ok=True)
        self.file = folder / "taoxianju.sqlite3"
        with self.connection() as conn:
            conn.executescript(SCHEMA)

    @contextmanager
    def connection(self):
        conn = sqlite3.connect(self.file, timeout=8)
        conn.row_factory = sqlite3.Row
        try:
            conn.execute("PRAGMA foreign_keys = ON")
            with conn:
                yield conn
        finally:
            conn.close()

    def authenticate(self, name, password, register=False, samples=False):
        if not isinstance(name, str) or not re.fullmatch(r"[\u4e00-\u9fffA-Za-z0-9_-]{2,20}", name):
            raise Invalid("账本别名用 2 至 20 个汉字、字母、数字、短横线或下划线。")
        if re.search(r"\d{8,}", name):
            raise Invalid("请用虚拟别名，避免使用号码。")
        if not isinstance(password, str) or not 8 <= len(password.strip()) <= 80 or len(password) > 80:
            raise Invalid("请设置 8 至 80 位专用口令。")
        with self.connection() as conn:
            row = conn.execute("SELECT * FROM owners WHERE name=?", (name,)).fetchone()
            salt = row["salt"] if row else secrets.token_bytes(16)
            verifier = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 600000)
            if register:
                try:
                    uid = conn.execute("INSERT INTO owners(name,salt,verifier) VALUES(?,?,?)",
                                       (name, salt, verifier)).lastrowid
                except sqlite3.IntegrityError:
                    raise Invalid("该别名已使用，请登录或换一个别名。") from None
                if samples:
                    seed(conn, uid, date.today())
                return uid
            if not row or not hmac.compare_digest(verifier, row["verifier"]):
                raise Invalid("账本别名或口令有误，请重新输入。")
            return row["id"]

    def read(self, uid, end, days):
        start = end - timedelta(days=days - 1)
        with self.connection() as conn:
            rows = conn.execute(
                """SELECT id,day,stamp,lines,sample,version,void FROM entries
                   WHERE owner=? AND day BETWEEN ? AND ? ORDER BY day DESC,id DESC""",
                (uid, start.isoformat(), end.isoformat())).fetchall()
        return [dict(dict(r), lines=json.loads(r["lines"])) for r in rows]

    def save(self, uid, body):
        nonce = body.get("nonce")
        if not isinstance(nonce, str) or not re.fullmatch(r"[\da-f-]{32,40}", nonce):
            raise Invalid("请重新生成核对单。")
        day = body.get("day")
        try:
            parsed = date.fromisoformat(day)
        except (ValueError, TypeError):
            raise Invalid("请选择有效的营业日。") from None
        if parsed.isoformat() != day or not date(2000, 1, 1) <= parsed <= date.today():
            raise Invalid("请选今天或更早的营业日。")
        record_id = body.get("id")
        version = body.get("version")
        void = body.get("void") is True
        if record_id is not None and (type(record_id) is not int or type(version) is not int
                                      or not 0 < record_id < 2**63):
            raise Invalid("请刷新流水再操作。")
        if void and record_id is None:
            raise Invalid("请选择待撤销的流水。")
        lines = [] if void else validate(body.get("lines"))
        payload = digest(json.dumps([record_id, version, day, lines, void], sort_keys=True))
        with self.connection() as conn:
            conn.execute("BEGIN IMMEDIATE")
            receipt = conn.execute("SELECT * FROM receipts WHERE owner=? AND nonce=?", (uid, nonce)).fetchone()
            if receipt:
                if receipt["payload"] != payload:
                    raise Conflict("这张单已处理，请刷新流水后重新操作。")
                return dict(id=receipt["entry_id"], replay=True)
            if record_id is not None:
                original = conn.execute("SELECT * FROM entries WHERE id=? AND owner=? AND day=?",
                                        (record_id, uid, day)).fetchone()
                if not original or original["void"] or original["version"] != version:
                    raise Conflict("这笔流水已变化或不可用，请刷新页面再试。")
            if void:
                conn.execute("UPDATE entries SET void=1,version=version+1 WHERE owner=? AND id=?",
                             (uid, record_id))
            else:
                sig = signature(lines)
                match = conn.execute(
                    """SELECT id,stamp FROM entries WHERE owner=? AND day=? AND signature=? AND void=0
                       AND id!=? ORDER BY id DESC LIMIT 1""", (uid, day, sig, record_id or -1)).fetchone()
                if match and body.get("repeatOf") != match["id"]:
                    raise Conflict(f"当天 {match['stamp']} 已有相同的流水。确实另有一笔才继续。", match["id"])
                if record_id:
                    conn.execute(
                        "UPDATE entries SET lines=?,signature=?,version=version+1 WHERE owner=? AND id=?",
                        (json.dumps(lines, ensure_ascii=False), sig, uid, record_id))
                else:
                    record_id = insert(conn, uid, day, lines, datetime.now().strftime("%H:%M"))
            conn.execute("INSERT INTO receipts VALUES (?,?,?,?)", (uid, nonce, payload, record_id))
        return dict(id=record_id, replay=False)
