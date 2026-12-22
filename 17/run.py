"""陶仙居本地点单服务。默认只监听 127.0.0.1。"""
import argparse
import io
import ipaddress
import json
import socket
import sqlite3
import threading
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import qrcode
from qrcode.image.pure import PyPNGImage

from kitchen import Problem, Store

HERE = Path(__file__).resolve().parent

NETWORKS = tuple(map(ipaddress.IPv4Network, ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")))
TYPES = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
         ".css": "text/css; charset=utf-8", ".png": "image/png"}
WEB = HERE / "web"
FILES = {"/": WEB / "index.html", "/app.js": WEB / "app.js", "/style.css": WEB / "style.css"}
FILES.update({"/art/" + p.name: p for p in (WEB / "art").glob("*.png")})


def private(ip):
    return any(ipaddress.IPv4Address(ip) in network for network in NETWORKS)


def lan_addresses():
    # 只枚举本机主机名对应的 IPv4 地址，不连接外部探测服务。
    try:
        addresses = socket.gethostbyname_ex(socket.gethostname())[2]
    except OSError:
        return []
    return list(dict.fromkeys(ip for ip in addresses if private(ip)))


def qr_png(url):
    output = io.BytesIO()
    qrcode.make(url, image_factory=PyPNGImage, box_size=10, border=4).save(output)
    return output.getvalue()


class Service(ThreadingHTTPServer):
    request_queue_size = 96
    daemon_threads = True
    allow_reuse_address = False

    def __init__(self, directory, port, addresses=()):
        super().__init__(("0.0.0.0" if addresses else "127.0.0.1", port), Handler)
        try:
            self.store = Store(directory)
            self.local = f"http://127.0.0.1:{self.server_port}/"
            self.addresses = tuple(addresses)
            self.urls = [f"http://{ip}:{self.server_port}/" for ip in addresses] or [self.local]
            self.codes = [qr_png(url) for url in self.urls]
        except Exception:
            self.server_close()
            raise

    def verify_request(self, request, client_address):
        return client_address[0] == "127.0.0.1" or bool(self.addresses and private(client_address[0]))


def distinct_fields(pairs):
    result = dict(pairs)
    if len(result) != len(pairs):
        raise Problem("请求字段重复。")
    return result


class Handler(BaseHTTPRequestHandler):
    timeout = 10

    def log_message(self, *args):
        pass

    def respond(self, status, body, kind="application/json; charset=utf-8"):
        if isinstance(body, dict):
            body = json.dumps(body, ensure_ascii=False, separators=(",", ":")).encode()
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy",
                         "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; object-src 'none'")
        self.end_headers()
        self.wfile.write(body)

    def access(self):
        host = self.headers.get("Host", "").lower()
        port = self.server.server_port
        target = self.connection.getsockname()[0]
        suffix = f":{port}" if port != 80 or host.endswith(":80") else ""
        local = (self.client_address[0] == target == "127.0.0.1"
                 and host in (f"127.0.0.1{suffix}", f"localhost{suffix}"))
        lan = target in self.server.addresses and host == f"{target}{suffix}" and private(self.client_address[0])
        if len(self.headers.get_all("Host", [])) != 1 or not (local or lan):
            raise Problem("请使用启动时给出的地址。", 403)
        if self.command == "POST":
            origin = self.headers.get("Origin")
            if (origin is not None and origin != "http://" + host) or self.headers.get("Sec-Fetch-Site") == "cross-site":
                raise Problem("请在本店页面内操作。", 403)
        return local

    def read_json(self):
        if self.headers.get_content_type() != "application/json" or self.headers.get("Transfer-Encoding"):
            raise Problem("需要 JSON 请求。", 415)
        length = int(self.headers.get("Content-Length", "0"))
        if not 0 < length <= 16384:
            raise Problem("请求大小不合适。", 413)
        return json.loads(self.rfile.read(length).decode("utf-8"), object_pairs_hook=distinct_fields)

    def route(self):
        local = self.access()
        url = urlsplit(self.path)
        path = url.path
        store = self.server.store
        if path.startswith("/api/manager/") and not local:
            raise Problem("店主和后厨仅可在本机使用。", 403)
        if self.command == "GET":
            if path in FILES:
                file = FILES[path]
                return self.respond(200, file.read_bytes(), TYPES[file.suffix])
            if path == "/api/menu":
                return self.respond(200, {**store.menu(), "local": local})
            if path == "/api/manager/board":
                return self.respond(200, store.board())
            if path == "/api/manager/share":
                return self.respond(200, {"urls": self.server.urls, "lan": bool(self.server.addresses)})
            if path == "/api/manager/qr.png":
                index = int(parse_qs(url.query).get("index", ["0"])[0])
                if 0 <= index < len(self.server.codes):
                    return self.respond(200, self.server.codes[index], "image/png")
        else:
            actions = {"/api/order": store.place_order, "/api/receipt": store.receipt,
                       "/api/manager/dish": store.edit, "/api/manager/advance": store.advance}
            if path in actions:
                return self.respond(200, actions[path](self.read_json()))
        raise Problem("找不到这个页面。", 404)

    def do_GET(self):
        try:
            self.route()
        except Problem as exc:
            self.respond(exc.status, {"error": str(exc)})
        except (ValueError, RecursionError):
            self.respond(400, {"error": "请检查输入格式。"})
        except sqlite3.Error:
            self.respond(503, {"error": "暂时无法保存，请用原单重试。"})
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError, TimeoutError):
            pass

    do_POST = do_GET


def main():
    parser = argparse.ArgumentParser(description="陶仙居扫码点单 · 虚拟菜单")
    parser.add_argument("--port", type=int, default=18317)
    parser.add_argument("--no-browser", action="store_true")
    parser.add_argument("--data-dir", type=Path, default=HERE / "data")
    parser.add_argument("--lan", action="store_true", help="允许同网私有 IPv4 地址点单")
    parser.add_argument("--lan-ip", help="指定本机用于扫码的私有 IPv4 地址，须同时传入 --lan")
    args = parser.parse_args()
    if not 0 <= args.port <= 65535:
        parser.error("端口应在 0 到 65535 之间。")
    if args.lan_ip and not args.lan:
        parser.error("--lan-ip 需要同时开启 --lan。")
    addresses = []
    if args.lan:
        addresses = lan_addresses()
        if args.lan_ip:
            try:
                if not private(args.lan_ip):
                    parser.error("只支持私有 IPv4 地址。")
                with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as probe:
                    probe.bind((args.lan_ip, 0))
            except (ValueError, OSError):
                parser.error("请填写本机可用的私有 IPv4 地址。")
            addresses = [args.lan_ip]
        if not addresses:
            parser.error("未识别到私有 IPv4 地址，请连接局域网或用 --lan-ip 指定本机地址。")
    try:
        service = Service(args.data_dir, args.port, addresses)
    except (OSError, sqlite3.Error) as exc:
        parser.error(f"启动失败，请检查端口占用和数据目录。{exc}")
    with service:
        print("Local:", service.local, flush=True)
        for url in service.urls if addresses else ():
            print("LAN guest:", url, flush=True)
        if not args.no_browser:
            threading.Timer(0.35, webbrowser.open, args=[service.local]).start()
        try:
            service.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
