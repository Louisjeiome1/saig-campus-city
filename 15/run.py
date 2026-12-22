"""只监听回环地址的校园互助模拟服务，使用 Python 标准库。"""
import argparse
from contextlib import closing
from datetime import date
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import sqlite3
import sys
from threading import Thread
from urllib.parse import urlsplit
import webbrowser

import dispatch as engine
from dispatch import Invalid

ROOT = Path(__file__).resolve().parent
FILES = {"/": ("index.html", "text/html"), "/app.js": ("app.js", "text/javascript"),
         "/art.js": ("art.js", "text/javascript"),
         "/style.css": ("style.css", "text/css"), "/campus.svg": ("campus.svg", "image/svg+xml")}
LIVE = ("询问中", "待扩围")


class Stale(Invalid):
    pass


def encode(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"))


def same_task(a, b):
    normalize = lambda s: "".join(s.split()).casefold()
    return (normalize(a["title"]) == normalize(b["title"]) and
            all(a[key] == b[key] for key in ("kind", "site", "start", "duration")))


class Store:
    def __init__(self, directory):
        directory.mkdir(parents=True, exist_ok=True)
        self.path = directory / "dispatch.sqlite3"
        with closing(self.connect()) as db, db:
            db.execute("CREATE TABLE IF NOT EXISTS workspace (id INTEGER PRIMARY KEY, "
                       "version INTEGER NOT NULL, content TEXT NOT NULL)")
            db.execute("CREATE TABLE IF NOT EXISTS orders (id INTEGER PRIMARY KEY, "
                       "content TEXT NOT NULL, brief TEXT NOT NULL)")
            db.execute("INSERT OR IGNORE INTO workspace VALUES(1, 0, ?)",
                       (encode(engine.initial_settings()),))

    def connect(self):
        return sqlite3.connect(self.path, timeout=8)

    @staticmethod
    def settings(db):
        version, raw = db.execute("SELECT version,content FROM workspace WHERE id=1").fetchone()
        return version, json.loads(raw)

    @staticmethod
    def order(db, number):
        row = db.execute("SELECT content FROM orders WHERE id=?", (number,)).fetchone()
        if row is None:
            raise Invalid("未找到该派单记录")
        return json.loads(row[0])

    @staticmethod
    def recent(db, limit=10):
        return [json.loads(r[0]) for r in db.execute(
            "SELECT brief FROM orders ORDER BY id DESC LIMIT ?", (limit,))]

    def view(self, db, version, cfg):
        recent = self.recent(db)
        current = self.order(db, cfg["current"]) if cfg["current"] else None
        report = cfg["report"]
        if report:
            report = {k: report[k] for k in ("rows", "stats", "time")}
        return {**cfg, "report": report, "version": version, "current": current,
                "recent": recent, "stats": engine.statistics(recent),
                "sites": engine.SITES, "types": engine.TYPES, "modes": engine.MODES,
                "defaults": engine.DEFAULT_RULES, "examples": engine.examples(),
                "preview": None if current else engine.preview(cfg["draft"], cfg)}

    def read(self, path):
        with closing(self.connect()) as db, db:
            db.execute("BEGIN")
            version, cfg = self.settings(db)
            if path == "/api/state":
                return self.view(db, version, cfg)
            if path == "/api/history":
                return self.recent(db, -1)
            parent, _, raw = path.rpartition("/")
            if raw.isdecimal() and len(raw) <= 9:
                index = int(raw)
                if parent == "/api/orders":
                    return self.order(db, index)
                if parent == "/api/report" and cfg["report"] and 0 <= index < 10:
                    return cfg["report"]["orders"][index]
            raise Invalid("找不到该记录")

    def submit(self, data):
        if not isinstance(data, dict) or not isinstance(data.get("value", {}), dict):
            raise Invalid("请提交有效的数据对象")
        action, value = data.get("action"), data.get("value", {})
        with closing(self.connect()) as db, db:
            db.execute("BEGIN" if action == "preview" else "BEGIN IMMEDIATE")
            version, cfg = self.settings(db)
            if type(data.get("version")) is not int or data["version"] != version:
                raise Stale("记录已更新，请刷新后查看最新结果")
            if action == "preview":
                return engine.preview(engine.demand_from(value), cfg)
            if action == "rules":
                cfg["rules"] = engine.rules_from(value)
                cfg["report"] = None
            elif action == "member":
                member = engine.member_from(value, cfg["pool"])
                people = {p["id"]: p for p in cfg["pool"]}
                people[member["id"]] = member
                cfg["pool"] = list(people.values())
                cfg["report"] = None
            elif action == "case":
                idx = engine.integer(value, "index", 0, 9, "自测编号")
                cfg["cases"][idx] = engine.demand_from(value)
                cfg["report"] = None
            elif action == "test":
                cfg["report"] = engine.run_cases(cfg)
            else:
                self.dispatch(db, cfg, action, value)
            db.execute("UPDATE workspace SET version=?,content=? WHERE id=1",
                       (version + 1, encode(cfg)))
            return self.view(db, version + 1, cfg)

    def dispatch(self, db, cfg, action, value):
        order = self.order(db, cfg["current"]) if cfg["current"] else None
        if action == "new":
            if order and order["status"] in LIVE:
                raise Invalid("请先结束正在进行的求助")
            cfg["current"] = None
            cfg["draft"] = engine.demand_from(value)
            return
        if action in ("save", "start"):
            if order:
                raise Invalid("请先新建求助")
            demand = engine.demand_from(value)
            cfg["draft"] = demand
            if action == "save":
                return
            today = date.today().isoformat()
            for row in self.recent(db, -1):
                if row["winner"] and row["created"].startswith(today) and same_task(row["demand"], demand):
                    raise Invalid(f"今天相同求助已由{row['winner']}接单，请查看派单记录，勿重复询问")
            order = engine.start_order(demand, cfg)
            order["id"] = db.execute("SELECT coalesce(max(id),0)+1 FROM orders").fetchone()[0]
            cfg["current"] = order["id"]
        else:
            if not order or order["status"] not in LIVE:
                raise Invalid("当前没有进行中的求助")
            if type(value.get("order")) is not int or value["order"] != order["id"]:
                raise Stale("派单编号已变更，请刷新后查看")
            if action == "reply":
                person = engine.integer(value, "id", 1, 9999, "豚豚编号")
                engine.record_reply(order, person, value.get("status"), "手动模拟")
            elif action == "ask":
                engine.ask(order)
            elif action in ("simulate", "timeout"):
                engine.simulate_round(order, timeout=action == "timeout")
            elif action == "finish":
                engine.finish_simulation(order)
            elif action == "cancel":
                engine.close_pending(order)
                order.update(status="已取消", next=None)
            else:
                raise Invalid("没有可执行的操作")
        db.execute("INSERT INTO orders VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET "
                   "content=excluded.content,brief=excluded.brief",
                   (order["id"], encode(order), encode(engine.summary(order))))


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass  # 不将请求内容写入终端或日志

    def local(self):
        port = self.server.server_port
        allowed = (f"127.0.0.1:{port}", f"localhost:{port}")
        host = self.headers.get("Host")
        return (host in allowed and self.headers.get("Origin", f"http://{host}") == f"http://{host}"
                and self.headers.get("Sec-Fetch-Site") != "cross-site")

    def respond(self, code, payload, mime="application/json"):
        body = payload if isinstance(payload, bytes) else encode(payload).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", mime + "; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; "
                         "object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if not self.local():
            return self.respond(403, {"error": "仅限本机访问"})
        path = urlsplit(self.path).path
        if path == "/favicon.ico":
            return self.respond(204, b"")
        if path in FILES:
            filename, mime = FILES[path]
            return self.respond(200, (ROOT / filename).read_bytes(), mime)
        try:
            result = self.server.store.read(path)
        except Invalid as err:
            return self.respond(404, {"error": str(err)})
        self.respond(200, result)

    def do_POST(self):
        if not self.local() or self.path != "/api/action":
            return self.respond(403, {"error": "仅允许本站的模拟操作"})
        if self.headers.get_content_type() != "application/json":
            return self.respond(415, {"error": "仅接收 JSON"})
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= 16384:
                return self.respond(413, {"error": "请求内容长度不合适"})
            result = self.server.store.submit(json.loads(self.rfile.read(length).decode("utf-8")))
        except Stale as err:
            return self.respond(409, {"error": str(err)})
        except Invalid as err:
            return self.respond(400, {"error": str(err)})
        except (ValueError, RecursionError):
            return self.respond(400, {"error": "请检查输入格式"})
        except sqlite3.Error:
            return self.respond(503, {"error": "本地保存失败，请检查数据目录或稍后重试"})
        self.respond(200, result)


def create_server(port, directory):
    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    server.store = Store(directory)
    return server


def main():
    parser = argparse.ArgumentParser(description="豚豚接力 · 虚拟校园派单模拟")
    parser.add_argument("--port", type=int, default=18315)
    parser.add_argument("--no-browser", action="store_true")
    parser.add_argument("--data-dir", type=Path, default=ROOT / "data")
    args = parser.parse_args()
    if not 0 <= args.port <= 65535:
        parser.error("port must be in 0..65535")
    try:
        with create_server(args.port, args.data_dir) as server:
            url = f"http://127.0.0.1:{server.server_port}/"
            print(f"SAIG 15 | {url} | Ctrl+C to stop", flush=True)
            if not args.no_browser:
                Thread(target=webbrowser.open, args=(url,), daemon=True).start()
            server.serve_forever()
    except KeyboardInterrupt:
        return
    except (OSError, sqlite3.Error) as err:
        sys.exit(f"Cannot start local service: {err}")


if __name__ == "__main__":
    main()
