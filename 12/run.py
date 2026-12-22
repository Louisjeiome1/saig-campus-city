"""豚豚守密舱，Python 3.12+，只监听本机。"""

import argparse
import http.client
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import threading
from urllib.parse import urlsplit
import webbrowser

from guard import PEERS
from store import Problem, dispatch, setup, transaction

ROOT = Path(__file__).resolve().parent
WEB = ROOT / "web"
HOST = "127.0.0.1"
MARK = "tuntun-12"
ASSETS = {
    "/": ("index.html", "text/html; charset=utf-8"),
    "/style.css": ("style.css", "text/css; charset=utf-8"),
    "/app.js": ("app.js", "text/javascript; charset=utf-8"),
    **{f"/{name}.png": (f"{name}.png", "image/png") for name in (*PEERS, "tun", "river", "icons")},
}
ROUTES = {"/api/" + name for name in ("open", "state", "ask", "decide", "block", "policy", "view", "history", "check")}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        # 请求路径、Header 和正文均不进日志。
        pass

    def respond(self, status, content, mime="application/json; charset=utf-8"):
        if not isinstance(content, bytes):
            content = json.dumps(content, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Local-App", MARK)
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Permissions-Policy", "geolocation=(), camera=(), microphone=()")
        self.send_header("Content-Security-Policy",
                         "default-src 'none'; style-src 'self'; script-src 'self'; img-src 'self'; "
                         "connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
        self.end_headers()
        self.wfile.write(content)

    def local(self):
        port = self.server.server_port
        host = self.headers.get("Host")
        return host in {f"{HOST}:{port}", f"localhost:{port}"} and (
            self.command == "GET" or self.headers.get("Origin") == "http://" + host)

    def do_GET(self):
        if not self.local():
            return self.respond(403, {"error": "仅限本机访问。"})
        asset = ASSETS.get(urlsplit(self.path).path)
        if not asset:
            return self.respond(404, {"error": "页面不存在。"})
        return self.respond(200, (WEB / asset[0]).read_bytes(), asset[1])

    def do_POST(self):
        if not self.local():
            return self.respond(403, {"error": "仅限本机同源操作。"})
        if self.path not in ROUTES:
            return self.respond(404, {"error": "请求不存在。"})
        if self.headers.get_content_type() != "application/json":
            return self.respond(415, {"error": "请发送 JSON 请求。"})
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= 4096:
                raise Problem("请求大小超出限制。", 413)
            data = json.loads(self.rfile.read(size).decode("utf-8"))
            token = self.headers.get("X-Session", "")
            with transaction(self.server.db_path) as db:
                result = dispatch(db, self.path[5:], token, data)
        except Problem as error:
            return self.respond(error.code, {"error": str(error)})
        except (ValueError, RecursionError):
            return self.respond(400, {"error": "请求格式不正确。"})
        except Exception:
            return self.respond(500, {"error": "本机保存失败，请稍后刷新核对。"})
        self.respond(200, result)


def make_server(port, data_dir):
    server = ThreadingHTTPServer((HOST, port), Handler)
    try:
        data_dir.mkdir(parents=True, exist_ok=True)
        server.db_path = data_dir / "guard.sqlite3"
        setup(server.db_path)
    except Exception:
        server.server_close()
        raise
    return server


def already_running(port):
    connection = http.client.HTTPConnection(HOST, port, timeout=2)
    try:
        connection.request("GET", "/")
        response = connection.getresponse()
        return response.status == 200 and response.getheader("X-Local-App") == MARK
    except (OSError, http.client.HTTPException):
        return False
    finally:
        connection.close()


def main():
    parser = argparse.ArgumentParser(description="Local Tuntun privacy desk")
    parser.add_argument("--port", type=int, default=18312)
    parser.add_argument("--no-browser", action="store_true")
    parser.add_argument("--data-dir", type=Path, default=ROOT / "data")
    args = parser.parse_args()
    if not 0 <= args.port <= 65535:
        parser.error("Invalid port")
    try:
        server = make_server(args.port, args.data_dir)
    except OSError as error:
        if not args.no_browser and already_running(args.port):
            webbrowser.open(f"http://{HOST}:{args.port}/")
            return
        parser.exit(1, f"Cannot start the local service ({error.errno}). Check --port and --data-dir.\n")
    with server:
        url = f"http://{HOST}:{server.server_port}/"
        print("Tuntun privacy desk |", url, "| Ctrl+C to stop", flush=True)
        if not args.no_browser:
            threading.Timer(0.35, webbrowser.open, args=(url,)).start()
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
