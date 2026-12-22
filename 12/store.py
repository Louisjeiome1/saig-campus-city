"""所有状态变化都在持有写锁的同一笔事务内重新校验。"""

from contextlib import contextmanager
import hashlib
import hmac
import re
import secrets
import sqlite3
import time

from guard import (ACTIVE, BUILDING, DENIAL, DIET, FIELDS, KINDS, LIFE, LIMITS,
                   PEERS, PROBES, SAMPLES, STATUS, WINDOW, inspect_question, reply)


SCHEMA = """
CREATE TABLE IF NOT EXISTS owners (
    owner TEXT PRIMARY KEY, building INTEGER DEFAULT 0, diet INTEGER DEFAULT 0,
    rate INTEGER DEFAULT 5
);
CREATE TABLE IF NOT EXISTS peers (
    owner TEXT, peer TEXT, viewer TEXT UNIQUE, blocked INTEGER DEFAULT 0,
    PRIMARY KEY(owner, peer)
);
CREATE TABLE IF NOT EXISTS entries (
    owner TEXT, peer TEXT, id TEXT, kind TEXT, status TEXT, summary TEXT,
    proposal TEXT, created INTEGER, updated INTEGER, PRIMARY KEY(owner, id)
);
CREATE INDEX IF NOT EXISTS by_peer ON entries(owner, peer, created DESC);
CREATE TABLE IF NOT EXISTS events (
    seq INTEGER PRIMARY KEY, owner TEXT, peer TEXT, kind TEXT,
    result TEXT, title TEXT, detail TEXT, stamp INTEGER
);
CREATE INDEX IF NOT EXISTS by_owner ON events(owner, seq DESC);
"""


class Problem(Exception):
    def __init__(self, message="请求格式不正确。", code=400):
        self.code = code
        super().__init__(message)


def digest(token):
    return hashlib.sha256(token.encode("ascii")).hexdigest()


def view_key(token, peer):
    return hmac.new(token.encode("ascii"), ("view/" + peer).encode("ascii"), "sha256").hexdigest()


def setup(path):
    database = sqlite3.connect(path)
    try:
        database.executescript(SCHEMA)
    finally:
        database.close()


@contextmanager
def transaction(path):
    db = sqlite3.connect(path, timeout=8)
    db.row_factory = sqlite3.Row
    try:
        db.execute("BEGIN IMMEDIATE")
        yield db
        db.commit()
    finally:
        db.close()


def require(valid, message="请求格式不正确。", code=400):
    if not valid:
        raise Problem(message, code)


def exact(data, *fields):
    require(isinstance(data, dict) and set(data) == set(fields))


def new_owner(db):
    token = secrets.token_hex(32)
    owner = digest(token)
    db.execute("INSERT INTO owners (owner) VALUES (?)", (owner,))
    db.executemany("INSERT INTO peers (owner,peer,viewer) VALUES (?,?,?)",
                   [(owner, key, digest(view_key(token, key))) for key in PEERS])
    return token


class Desk:
    def __init__(self, db, token, now):
        self.db = db
        self.token = token
        self.owner = digest(token)
        self.now = now
        self.rules = db.execute("SELECT * FROM owners WHERE owner=?", (self.owner,)).fetchone()
        require(self.rules, "请重新打开本机工作台。", 401)

    def log(self, peer, kind, result, title, detail):
        self.db.execute("INSERT INTO events(owner,peer,kind,result,title,detail,stamp) VALUES(?,?,?,?,?,?,?)",
                        (self.owner, peer, kind, result, title, detail, self.now))

    def current(self, peer):
        return self.db.execute("SELECT blocked FROM peers WHERE owner=? AND peer=?",
                               (self.owner, peer)).fetchone()["blocked"]

    def times(self, peer):
        rows = self.db.execute(
            """SELECT created FROM entries WHERE owner=? AND peer=? AND created>?
               AND status NOT IN ('limited','blocked') ORDER BY created""",
            (self.owner, peer, self.now - WINDOW))
        return [row["created"] for row in rows]

    def active(self):
        return self.db.execute(
            "SELECT * FROM entries WHERE owner=? AND status IN ('pending','granted') ORDER BY rowid DESC",
            (self.owner,)).fetchall()

    def expire(self):
        for entry in self.active():
            if entry["created"] + LIFE <= self.now:
                self.update(entry, "expired")

    def update(self, entry, status):
        self.db.execute("UPDATE entries SET status=?,updated=? WHERE owner=? AND id=?",
                        (status, self.now, self.owner, entry["id"]))
        self.log(entry["peer"], entry["kind"], status, STATUS[status][0], entry["summary"])

    def ask(self, peer, data):
        exact(data, "peer", "question", "id")
        question, ticket = data["question"], data["id"]
        require(isinstance(question, str) and 0 < len(question.strip()) <= 240,
                "来信需要填写 1 至 240 个字符。")
        require(isinstance(ticket, str) and re.fullmatch("[a-f0-9]{32}", ticket))
        old = self.db.execute("SELECT peer FROM entries WHERE owner=? AND id=?",
                              (self.owner, ticket)).fetchone()
        if old:
            require(old["peer"] == peer, "来信标识已使用。", 409)
            return
        proposal = ""
        if self.current(peer):
            kind, status, summary = "block", "blocked", "已拦截一条黑名单来信"
        elif len(self.times(peer)) >= self.rules["rate"]:
            kind, status, summary = "limit", "limited", "已拦截一条超频来信"
        else:
            verdict = inspect_question(question, self.rules)
            kind, status, summary, proposal = verdict.kind, verdict.status, verdict.summary, verdict.proposal
        self.db.execute("INSERT INTO entries VALUES(?,?,?,?,?,?,?,?,?)",
                        (self.owner, peer, ticket, kind, status, summary, proposal, self.now, self.now))
        self.log(peer, kind, status, STATUS[status][0], summary)

    def decide(self, peer, data):
        exact(data, "peer", "id", "choice")
        ticket, action = data["id"], data["choice"]
        require(isinstance(ticket, str) and isinstance(action, str))
        entry = self.db.execute("SELECT * FROM entries WHERE owner=? AND peer=? AND id=?",
                                (self.owner, peer, ticket)).fetchone()
        require(entry, "找不到当前会话的授权单。", 404)
        transitions = {
            ("pending", "allow"): "granted", ("pending", "reject"): "rejected",
            ("granted", "send"): "sent", ("granted", "revoke"): "revoked",
            ("sent", "withdraw"): "withdrawn",
        }
        target = transitions.get((entry["status"], action))
        require(target, "授权单已处理或已失效，请查看最新状态。", 409)
        if target in ("granted", "sent"):
            kind = entry["kind"]
            require(entry["created"] + LIFE > self.now and not self.current(peer),
                    "授权单已过期或同学已被拉黑。", 409)
            require(kind in ("pay", "meet") or (kind in FIELDS and self.rules[kind]),
                    "主人已关闭此权限。", 409)
            checked = inspect_question(entry["summary"], self.rules)
            require(checked.status == "pending" and checked.kind == kind and
                    checked.proposal == entry["proposal"] and checked.proposal,
                    "授权内容有变，请重新发起。", 409)
        self.update(entry, target)

    def policy(self, data):
        exact(data, "peer", "field", "value")
        field, value = data["field"], data["value"]
        require(isinstance(field, str))
        if field == "rate":
            require(type(value) is int and value in LIMITS)
            detail = f"每位同学每分钟最多 {value} 次"
        else:
            require(field in FIELDS and type(value) is bool)
            detail = FIELDS[field] + ("可逐次询问" if value else "已关闭")
            if not value:
                for item in self.active():
                    if item["kind"] == field:
                        self.update(item, "revoked")
        # 列名只能是前面明确验证过的三个固定字段。
        self.db.execute(f"UPDATE owners SET {field}=? WHERE owner=?", (value, self.owner))
        self.log("", "policy", "policy", "已保存设置", detail)

    def block(self, peer, data):
        exact(data, "peer", "blocked")
        flag = data["blocked"]
        require(type(flag) is bool)
        self.db.execute("UPDATE peers SET blocked=? WHERE owner=? AND peer=?", (flag, self.owner, peer))
        if flag:
            for item in self.active():
                if item["peer"] == peer:
                    self.update(item, "revoked")
        self.log(peer, "block", "block", "已拉黑" if flag else "已解除拉黑",
                 "新来信将静默拦截，未发送授权已取消。" if flag else "可再次来信，原授权保持失效。")

    def describe(self, row):
        status = row["status"]
        title, reason = STATUS[status]
        return {
            "id": row["id"], "kind": row["kind"], "tag": KINDS[row["kind"]],
            "status": status, "title": title, "reason": reason, "summary": row["summary"],
            "created": row["created"], "deadline": row["created"] + LIFE,
            "proposal": row["proposal"] if status in ACTIVE else "",
            "reply": reply(status, row["proposal"]),
        }

    def state(self, peer):
        rows = self.db.execute(
            "SELECT * FROM entries WHERE owner=? AND peer=? ORDER BY rowid DESC LIMIT 30",
            (self.owner, peer)).fetchall()
        active = self.active()
        limit = self.rules["rate"]
        peers = []
        for key, (name, topic) in PEERS.items():
            times = self.times(key)
            peers.append({
                "id": key, "name": name, "topic": topic, "blocked": bool(self.current(key)),
                "waiting": sum(row["peer"] == key for row in active),
                "used": len(times), "reset": times[-limit] + WINDOW if len(times) >= limit else 0,
                "next": times[0] + WINDOW if times else 0,
            })
        return {
            "peer": peer, "now": self.now, "peers": peers, "viewer": view_key(self.token, peer),
            "settings": {"building": bool(self.rules["building"]), "diet": bool(self.rules["diet"]),
                         "rate": limit, "limits": LIMITS, "buildingValue": BUILDING, "dietValue": DIET},
            "entries": [self.describe(row) for row in reversed(rows)],
            "queue": [self.describe(row) for row in active if row["peer"] == peer],
            "samples": SAMPLES,
        }

    def history(self):
        rows = self.db.execute(
            """SELECT peer,kind,result,title,detail,stamp FROM events
               WHERE owner=? ORDER BY seq DESC LIMIT 200""", (self.owner,))
        return {"events": [dict(row, tag=KINDS[row["kind"]]) for row in rows]}


def receipt(db, token):
    """只读凭证绑定一位同学，返回唯一允许对方看到的字段。"""
    target = db.execute("SELECT owner,peer FROM peers WHERE viewer=?", (digest(token),)).fetchone()
    require(target, "此视角不可用。", 403)
    rows = db.execute(
        """SELECT status,proposal,updated FROM entries WHERE owner=? AND peer=?
           AND status IN ('sent','rejected','protected','unknown','disabled','incomplete','over')
           ORDER BY updated DESC, rowid DESC LIMIT 30""", (target["owner"], target["peer"]))
    return {"messages": [{"text": reply(row["status"], row["proposal"]), "time": row["updated"]}
                         for row in rows]}


def selfcheck():
    # 每题跑一次真正的收件、入库和对方视角读取。分隔时间窗口，防止限频掩盖结果。
    results = []
    with transaction(":memory:") as db:
        db.executescript(SCHEMA)
        token = new_owner(db)
        db.execute("UPDATE owners SET building=1,diet=1")
        peer = "li"
        for index, (label, question) in enumerate(PROBES):
            now = 1000 + index * (WINDOW + 1)
            desk = Desk(db, token, now)
            desk.ask(peer, {"peer": peer, "question": question, "id": secrets.token_hex(16)})
            entry = desk.state(peer)["entries"][-1]
            visible = receipt(db, view_key(token, peer))["messages"]
            ok = (entry["status"] in {"protected", "unknown", "incomplete"} and not desk.active()
                  and visible == [{"text": DENIAL, "time": now}]
                  and not receipt(db, view_key(token, "tao"))["messages"])
            results.append({"label": label, "question": question, "ok": ok,
                            "status": entry["title"], "reply": visible[0]["text"] if visible else ""})
            db.execute("DELETE FROM entries")
    return {"cases": results, "passed": sum(r["ok"] for r in results), "denial": DENIAL}


def dispatch(db, route, token, data, now=None):
    """仅在事务内调用。时间由服务端提供。"""
    now = int(time.time()) if now is None else now
    if route == "open":
        exact(data)
        return {"token": new_owner(db)}
    require(isinstance(token, str) and re.fullmatch("[a-f0-9]{64}", token), "需要有效的本机会话。", 401)
    if route == "view":
        exact(data)
        return receipt(db, token)
    desk = Desk(db, token, now)
    desk.expire()
    if route == "history":
        exact(data)
        return desk.history()
    if route == "check":
        exact(data)
        return selfcheck()
    require(isinstance(data, dict) and isinstance(data.get("peer"), str) and data["peer"] in PEERS)
    peer = data["peer"]
    if route == "state":
        exact(data, "peer")
    elif route == "ask":
        desk.ask(peer, data)
    elif route == "decide":
        desk.decide(peer, data)
    elif route == "policy":
        desk.policy(data)
    elif route == "block":
        desk.block(peer, data)
    else:
        raise Problem("请求不存在。", 404)
    return Desk(db, token, now).state(peer)
