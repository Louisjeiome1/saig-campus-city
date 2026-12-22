"""Read-only launcher. Project photos stay in the browser's IndexedDB."""
import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from ipaddress import IPv4Address, IPv4Network
from pathlib import Path
from urllib.parse import urlsplit
import webbrowser

ROOT = Path(__file__).resolve().parent
ASSETS = {
    "index.html": "text/html; charset=utf-8",
    "style.css": "text/css; charset=utf-8",
    "assets/rig.png": "image/png",
    **{f"{name}.js": "text/javascript; charset=utf-8"
       for name in ("app", "comparison", "records", "assets/references")},
    **{f"samples/{name}.jpg": "image/jpeg"
       for name in ("A01-near", "A01-color", "A01-missing", "A02-near", "B01-near", "B02-near")},
}
LOCAL = [IPv4Network(subnet) for subnet in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")]


def local_ip(value):
    address = IPv4Address(value)
    if not address.is_loopback and not any(address in net for net in LOCAL):
        raise argparse.ArgumentTypeError("请指定本机的回环地址或局域网 IPv4 地址。")
    return str(address)


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        self.serve(head=False)

    def do_HEAD(self):
        self.serve(head=True)

    def serve(self, head):
        request = urlsplit(self.path).path
        name = "index.html" if request == "/" else request.removeprefix("/")
        if name not in ASSETS:
            self.send_error(404)
            return
        try:
            content = (ROOT / name).read_bytes()
        except OSError:
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header("Content-Type", ASSETS[name])
        self.send_header("Content-Length", str(len(content)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        if not head:
            self.wfile.write(content)


def main(open_browser=True):
    parser = argparse.ArgumentParser(description="勘位 · 施工验收")
    parser.add_argument("--port", type=int, default=5028)
    parser.add_argument("--host", type=local_ip, default="127.0.0.1")
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--no-browser", dest="launch", action="store_false")
    group.add_argument("--open", dest="launch", action="store_true")
    parser.set_defaults(launch=open_browser)
    args = parser.parse_args()
    if not 0 <= args.port <= 65535:
        parser.error("端口范围为 0 至 65535。")
    try:
        server = ThreadingHTTPServer((args.host, args.port), Handler)
    except OSError as error:
        parser.error(f"无法启动，请检查本机地址或换用空闲端口。{error}")
    with server:
        url = f"http://{args.host}:{server.server_port}/"
        print(url, flush=True)
        if args.launch:
            webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
