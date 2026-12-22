"""豚豚日记的回环地址服务。"""
import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import sqlite3
import threading
from urllib.parse import urlsplit
import webbrowser

from diary import Conflict, Invalid, Store

ROOT = Path(__file__).resolve().parent
TYPES = {".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
         ".js": "text/javascript; charset=utf-8", ".png": "image/png", ".webp": "image/webp"}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def respond(self, status, content, mime="application/json; charset=utf-8"):
        if not isinstance(content, bytes):
            content = json.dumps(content, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Content-Security-Policy",
                         "default-src 'self'; img-src 'self' blob: data:; "
                         "frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'")
        self.end_headers()
        self.wfile.write(content)

    def local(self):
        host = self.headers.get("Host", "")
        port = self.server.server_port
        if host not in (f"localhost:{port}", f"127.0.0.1:{port}") or \
                self.headers.get("Origin", "http://" + host) != "http://" + host:
            self.respond(403, {"error": "仅支持本机同源访问。"})
            return False
        return True

    def do_GET(self):
        if not self.local():
            return
        path = urlsplit(self.path).path
        if path == "/api/state":
            return self.respond(200, self.server.store.state())
        file = self.server.assets.get(path)
        if file:
            return self.respond(200, file.read_bytes(), TYPES[file.suffix])
        self.respond(404, {"error": "未找到这个页面。"})

    def do_POST(self):
        if not self.local():
            return
        if self.path != "/api/action":
            return self.respond(404, {"error": "请求路径无效。"})
        if self.headers.get_content_type() != "application/json":
            return self.respond(415, {"error": "请使用 JSON。"})
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= 2048:
                return self.respond(413, {"error": "请求长度不合要求。"})
            data = json.loads(self.rfile.read(length).decode("utf-8"))
            talk_id = self.server.store.apply(data)
            self.respond(200, {"id": talk_id, **self.server.store.state()})
        except Invalid as exc:
            self.respond(409 if isinstance(exc, Conflict) else 400, {"error": str(exc)})
        except (ValueError, RecursionError):
            self.respond(400, {"error": "输入格式无效。"})
        except sqlite3.Error:
            self.respond(503, {"error": "本机日记暂时无法写入，请检查磁盘并刷新。" })


def make_server(port, data_dir):
    library = ROOT / "web"
    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    server.assets = {"/" + file.name: file for file in library.iterdir()
                     if file.is_file() and file.suffix in TYPES}
    server.assets["/"] = server.assets["/index.html"]
    server.store = Store(data_dir)
    return server


def main():
    parser = argparse.ArgumentParser(description="豚豚日记 · 虚拟校园")
    parser.add_argument("--port", type=int, default=18316)
    parser.add_argument("--no-browser", action="store_true")
    parser.add_argument("--data-dir", type=Path, default=ROOT / "data")
    args = parser.parse_args()
    try:
        server = make_server(args.port, args.data_dir)
    except (OSError, sqlite3.Error) as error:
        parser.exit(1, f"无法启动，请检查端口和保存目录。{error}\n")
    with server:
        url = f"http://127.0.0.1:{server.server_port}/"
        print(f"Tuntun Diary  {url}  (Ctrl+C to stop)", flush=True)
        if not args.no_browser:
            threading.Timer(0.45, webbrowser.open, args=(url,)).start()
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
