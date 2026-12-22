"""Loopback-only JSON endpoint for the offline classroom demos."""
import argparse
import json
import mimetypes
import re
import secrets
import sqlite3
import webbrowser
from contextlib import closing
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit


def serve(api, port, root, limit=65536):
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=port)
    parser.add_argument("--no-browser", action="store_true")
    parser.add_argument("--data", type=Path, default=root / "data")
    options = parser.parse_args()
    options.data.mkdir(parents=True, exist_ok=True)
    database = options.data / "demo.sqlite3"
    static = (root / "public").resolve()
    cookie_key = f"demo_{port}"

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def reply(self, content, mime="application/json; charset=utf-8", status=200):
            if not isinstance(content, bytes):
                content = json.dumps(content, ensure_ascii=False, allow_nan=False).encode()
            self.send_response(status)
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Content-Security-Policy",
                             "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; "
                             "img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; "
                             "media-src 'self' blob:; object-src 'none'")
            if getattr(self, "new_token", None):
                self.send_header("Set-Cookie", f"{cookie_key}={self.new_token}; Path=/; "
                                               "HttpOnly; SameSite=Strict; Max-Age=2592000")
            self.send_header("Content-Type", mime)
            self.send_header("Content-Length", str(len(content)))
            self.end_headers()
            self.wfile.write(content)

        def allowed(self):
            authority = self.headers.get("Host", "")
            addresses = {f"{host}:{self.server.server_port}" for host in ("localhost", "127.0.0.1")}
            return authority in addresses and self.headers.get("Origin", f"http://{authority}") == f"http://{authority}"

        def do_GET(self):
            if not self.allowed():
                return self.reply({"error": "请从本机启动地址打开。"}, status=403)
            path = unquote(urlsplit(self.path).path).lstrip("/") or "index.html"
            if path == "favicon.ico":
                return self.reply(b"", "image/x-icon", 204)
            try:
                file = (static / path).resolve()
                if not file.is_relative_to(static) or not file.is_file() or ":" in path:
                    return self.reply({}, status=404)
                mime = {".js": "text/javascript", ".css": "text/css",
                        ".html": "text/html; charset=utf-8"}.get(file.suffix)
                self.reply(file.read_bytes(), mime or mimetypes.guess_type(file)[0] or "application/octet-stream")
            except (OSError, ValueError):
                self.reply({}, status=404)

        def do_POST(self):
            if not self.allowed() or self.headers.get_content_type() != "application/json":
                return self.reply({"error": "请求来源或格式无效。"}, status=403)
            try:
                size = int(self.headers.get("Content-Length", "-1"))
                if not 0 < size <= limit:
                    return self.reply({"error": "请检查提交的内容大小。"}, status=413)
                payload = json.loads(self.rfile.read(size))
                if not isinstance(payload, dict) or not self.path.startswith("/api/"):
                    raise ValueError("请求格式有误。")
                cookies = SimpleCookie(self.headers.get("Cookie", ""))
                session = cookies[cookie_key].value if cookie_key in cookies else ""
                if not re.fullmatch("[0-9a-f]{48}", session):
                    self.new_token = session = secrets.token_hex(24)
                with closing(sqlite3.connect(database, timeout=8)) as db, db:
                    db.execute("BEGIN IMMEDIATE")
                    result = api(self.path[5:], payload, db, session)
                self.reply(result)
            except json.JSONDecodeError:
                self.reply({"error": "请发送完整的 JSON 对象。"}, status=400)
            except (KeyError, TypeError, OverflowError, UnicodeError, RecursionError):
                self.reply({"error": "请核对输入字段。"}, status=400)
            except ValueError as exc:
                self.reply({"error": str(exc)}, status=400)
            except sqlite3.Error:
                self.reply({"error": "本地资料暂时无法保存，请重试。"}, status=503)

    with ThreadingHTTPServer(("127.0.0.1", options.port), Handler) as server:
        url = f"http://127.0.0.1:{server.server_port}/"
        print("Ready", url, flush=True)
        if not options.no_browser:
            webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
