"""仅在本机运行的同学互助演示服务。"""
import argparse
import json
import sys
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from engine import InvalidAction, initialize, transact

ROOT = Path(__file__).resolve().parent
ASSETS = {"/": ("index.html", "text/html"), "/app.js": ("app.js", "text/javascript"),
          "/style.css": ("style.css", "text/css"), "/rules.html": ("rules.html", "text/html")}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def send_content(self, code, content, mime="application/json"):
        if mime == "application/json":
            content = json.dumps(content, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", mime + "; charset=utf-8")
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("Content-Security-Policy",
                         "default-src 'self'; style-src 'self' 'unsafe-inline'; "
                         "script-src 'self'; form-action 'self'; base-uri 'none'; "
                         "frame-ancestors 'self'; object-src 'none'")
        self.end_headers()
        self.wfile.write(content)

    def do_GET(self):
        self.respond(False)

    def do_POST(self):
        self.respond(True)

    def respond(self, write):
        try:
            port = self.server.server_port
            host = self.headers.get("Host", "")
            origin = self.headers.get("Origin")
            if host not in (f"127.0.0.1:{port}", f"localhost:{port}"):
                raise InvalidAction("仅限本机访问。", 403)
            if (write or origin) and origin != "http://" + host:
                raise InvalidAction("请在本机互助簿里操作。", 403)
            route = urlsplit(self.path).path
            if write:
                if route not in ("/api/reviews", "/api/decisions"):
                    raise InvalidAction("找不到操作。", 404)
                if self.headers.get_content_type() != "application/json":
                    raise InvalidAction("需要 JSON 格式。", 415)
                size = int(self.headers.get("Content-Length", "0"))
                if not 0 < size <= 2048:
                    raise InvalidAction("请求长度无效。", 413)
                body = json.loads(self.rfile.read(size).decode("utf-8"))
                result = transact(self.server.db_path, route.split("/")[-1], body)
                self.send_content(200, result)
            elif route == "/api/state":
                self.send_content(200, transact(self.server.db_path))
            elif route in ASSETS:
                file, mime = ASSETS[route]
                self.send_content(200, (ROOT / file).read_bytes(), mime)
            elif route == "/favicon.ico":
                self.send_content(204, b"", "image/x-icon")
            else:
                raise InvalidAction("找不到页面。", 404)
        except InvalidAction as exc:
            self.send_content(exc.code, {"error": str(exc)})
        except (ValueError, RecursionError):
            self.send_content(400, {"error": "请求格式有误。"})
        except (ConnectionAbortedError, ConnectionResetError, BrokenPipeError):
            pass
        except Exception as exc:
            print("Request failed:", type(exc).__name__, file=sys.stderr)
            self.send_content(500, {"error": "本机读写失败，请检查数据目录并刷新。" })


def make_server(port, data_dir):
    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    server.db_path = Path(data_dir).resolve() / "credit.sqlite3"
    try:
        initialize(server.db_path)
    except Exception:
        server.server_close()
        raise
    return server


def main():
    parser = argparse.ArgumentParser(description="豚豚互助簿")
    parser.add_argument("--port", type=int, default=18314)
    parser.add_argument("--data-dir", type=Path, default=ROOT / "data")
    parser.add_argument("--no-browser", action="store_true")
    options = parser.parse_args()
    with make_server(options.port, options.data_dir) as server:
        url = f"http://127.0.0.1:{server.server_port}/"
        print(f"SAIG 14 | {url} | Ctrl+C to stop", flush=True)
        if not options.no_browser:
            webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
