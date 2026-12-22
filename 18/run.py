"""陶仙居本机账本。Python 3.12+，仅使用标准库。"""
import argparse
from datetime import date
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import secrets
import sqlite3
import threading
import time
import webbrowser

from ledger import Invalid, MENU, parse
from reports import forecast, report
from storage import Store, Conflict
from voice import SHELL, transcribe


ROOT = Path(__file__).resolve().parent
STATIC = {"/": ("index.html", "text/html"), "/style.css": ("style.css", "text/css"),
          "/app.js": ("app.js", "text/javascript"), "/speech.js": ("speech.js", "text/javascript"),
          "/recorder.js": ("recorder.js", "text/javascript"), "/art.js": ("art.js", "text/javascript")}


class Locked(Exception):
    pass


class BookServer(ThreadingHTTPServer):
    def __init__(self, port, folder):
        self.sessions = {}
        self.guard = threading.Lock()
        self.store = Store(folder)
        super().__init__(("127.0.0.1", port), Handler)

    def session(self, key, logout=False):
        with self.guard:
            current = self.sessions.get(key)
            if not current or current[2] <= time.monotonic():
                self.sessions.pop(key, None)
                raise Locked()
            if logout:
                del self.sessions[key]
            return current[:2]

    def login(self, form, create):
        name = form.get("name")
        uid = self.store.authenticate(name, form.get("password"), register=create, samples=form.get("samples") is True)
        token = secrets.token_urlsafe(32)
        with self.guard:
            now = time.monotonic()
            self.sessions = {k: s for k, s in self.sessions.items() if s[2] > now}
            self.sessions[token] = (uid, name, now + 8 * 3600)
        return {"token": token}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        # 避免将请求、账目和识别内容写进控制台。
        pass

    def local(self):
        host = self.headers.get("Host")
        if host not in (f"127.0.0.1:{self.server.server_port}", f"localhost:{self.server.server_port}"):
            return False
        origin = self.headers.get("Origin")
        return origin is None or origin == "http://" + host

    def respond(self, status, content, mime="application/json"):
        if not isinstance(content, bytes):
            content = json.dumps(content, ensure_ascii=False, separators=(",", ":")).encode()
        self.send_response(status)
        self.send_header("Content-Type", mime + "; charset=utf-8")
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Permissions-Policy", "camera=(), geolocation=(), microphone=(self)")
        self.send_header("Content-Security-Policy",
                         "default-src 'self'; connect-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; "
                         "base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'none'")
        self.end_headers()
        self.wfile.write(content)

    def do_GET(self):
        if not self.local():
            return self.respond(403, {})
        if self.path == "/favicon.ico":
            return self.respond(204, b"")
        if self.path not in STATIC:
            return self.respond(404, {})
        name, mime = STATIC[self.path]
        self.respond(200, (ROOT / "web" / name).read_bytes(), mime)

    def do_POST(self):
        if not self.local() or self.headers.get("X-Book") != "taoxianju":
            return self.respond(403, {"error": "仅支持本机同源操作。"})
        try:
            size = int(self.headers.get("Content-Length", "0"))
            audio = self.path == "/api/voice"
            if not 0 < size <= (512000 if audio else 32768):
                raise Invalid("这笔内容过长或为空，请分次输入。")
            if self.headers.get_content_type() != ("application/octet-stream" if audio else "application/json"):
                raise Invalid("请求格式错误。")
            raw = self.rfile.read(size)
            body = {} if audio else json.loads(raw)
            if not isinstance(body, dict):
                raise Invalid("请使用核对单提交。")
            if self.path in ("/api/register", "/api/login"):
                return self.respond(200, self.server.login(body, self.path == "/api/register"))
            key = self.headers.get("Authorization", "").removeprefix("Bearer ")
            owner, name = self.server.session(key, logout=self.path == "/api/logout")
            data = self.action(owner, name, body, raw)
            self.respond(200, data)
        except Locked:
            self.respond(401, {"error": "请先登录，或重新打开已锁定的账本。"})
        except Conflict as exc:
            self.respond(409, {"error": str(exc), "duplicate": exc.duplicate})
        except Invalid as exc:
            self.respond(400, {"error": str(exc)})
        except (ValueError, OverflowError, RecursionError):
            self.respond(400, {"error": "请检查日期、金额与文本格式。"})
        except sqlite3.Error:
            self.respond(503, {"error": "本机账本暂时无法读写。请检查存储空间后重试。"})
        except (ConnectionAbortedError, ConnectionResetError, BrokenPipeError):
            pass

    def action(self, uid, name, body, raw):
        db = self.server.store
        today = date.today()
        if self.path == "/api/logout":
            return {}
        if self.path == "/api/home":
            menu = [{key: entry[key] for key in ("name", "kind", "price", "unit")} for entry in MENU]
            return dict(name=name, menu=menu, today=today.isoformat(), windows=SHELL.is_file())
        if self.path == "/api/parse":
            return dict(lines=parse(body.get("text")))
        if self.path == "/api/save":
            return db.save(uid, body)
        if self.path == "/api/report":
            value = body.get("day", today.isoformat())
            if not isinstance(value, str):
                raise Invalid("请选择营业日。")
            end = date.fromisoformat(value)
            if not date(2000, 1, 1) <= end <= today:
                raise Invalid("请选今天或更早的营业日。")
            return report(db.read(uid, end, 7), end)
        if self.path == "/api/forecast":
            return forecast(db.read(uid, today, 28), today, body.get("weather", "未选择"))
        if self.path == "/api/voice":
            return dict(text=transcribe(raw))
        raise Invalid("操作不存在。")


def main():
    parser = argparse.ArgumentParser(description="Tao Xian Ju local ledger")
    parser.add_argument("--port", type=int, default=18318)
    parser.add_argument("--data-dir", type=Path, default=ROOT / "data")
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args()
    try:
        server = BookServer(args.port, args.data_dir.resolve())
    except OSError as exc:
        parser.error(f"Cannot open the ledger or port {args.port}: {exc}")
    with server:
        url = f"http://127.0.0.1:{server.server_port}/"
        print(f"Tao Xian Ju | {url} | Ctrl+C to stop", flush=True)
        if not args.no_browser:
            threading.Timer(0.3, webbrowser.open, args=(url,)).start()
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
