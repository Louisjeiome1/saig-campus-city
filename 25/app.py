"""Local-only check and copy service. The server never stores an upload."""
import argparse
from hashlib import sha256
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
from threading import BoundedSemaphore
from urllib.parse import unquote, urlsplit
import webbrowser

from metadata import inspect_image, write_copy, MAX_BYTES, MIME
from recognition import detect

ROOT = Path(__file__).resolve().parent
FILES = {
    "/": ("index.html", "text/html; charset=utf-8"),
    "/index.html": ("index.html", "text/html; charset=utf-8"),
    "/style.css": ("style.css", "text/css; charset=utf-8"),
    "/app.js": ("app.js", "text/javascript; charset=utf-8"),
    "/register.js": ("register.js", "text/javascript; charset=utf-8"),
    "/samples/river.jpg": ("samples/river.jpg", "image/jpeg"),
    "/samples/hills.png": ("samples/hills.png", "image/png"),
    "/samples/sea.webp": ("samples/sea.webp", "image/webp"),
}
slots = BoundedSemaphore(2)


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def reply(self, status, payload, mime="application/json; charset=utf-8"):
        if isinstance(payload, dict):
            payload = json.dumps(payload, ensure_ascii=True).encode()
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Content-Security-Policy",
                         "default-src 'self'; img-src 'self' blob:; style-src 'self' 'unsafe-inline'; "
                         "object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
        self.end_headers()
        self.wfile.write(payload)

    def allowed(self):
        hosts = {f"{name}:{self.server.server_port}" for name in ("127.0.0.1", "localhost")}
        host = self.headers.get("Host")
        return host in hosts and self.headers.get("Origin", "http://" + host) == "http://" + host

    def do_GET(self):
        if self.path == "/favicon.ico":
            return self.reply(204, b"", "image/x-icon")
        route = FILES.get(urlsplit(self.path).path)
        if not self.allowed() or not route:
            return self.reply(404, {"error": "页面不存在。"})
        path, mime = route
        try:
            content = (ROOT / path).read_bytes()
        except OSError:
            return self.reply(404, {"error": "文件缺失，请检查本地目录。"})
        self.reply(200, content, mime)

    def do_POST(self):
        if not self.allowed() or self.headers.get_content_type() != "application/octet-stream":
            return self.reply(403, {"error": "请从本机检查页操作。"})
        if self.path not in ("/api/analyze", "/api/write", "/api/read"):
            return self.reply(404, {"error": "接口不存在。"})
        if not slots.acquire(blocking=False):
            return self.reply(429, {"error": "已有两张图片正在检查，请稍后重试。"})
        try:
            self.connection.settimeout(32)
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= MAX_BYTES or self.headers.get("Transfer-Encoding"):
                return self.reply(413, {"error": "请选择非空且不超过 16 MB 的图片。"})
            raw = self.rfile.read(length)
            if len(raw) != length:
                raise ValueError("传输中断，请重新选择图片。")
            if self.path == "/api/write":
                options = json.loads(unquote(self.headers.get("X-Label-Options", "{}")))
                if not isinstance(options, dict) or options.get("confirmed") is not True:
                    raise ValueError("请确认你有权为该作品首次填写标识。")
                output, kind = write_copy(raw, options.get("producer"), options.get("number"), options.get("label"))
                return self.reply(200, output, MIME[kind])
            image, meta = inspect_image(raw)
            result = {
                "width": image.width, "height": image.height, "format": meta.kind,
                "digest": sha256(raw).hexdigest(), "metadata": meta.summary(),
            }
            if self.path == "/api/analyze":
                result["ocr"] = detect(image)
            self.reply(200, result)
        except ConnectionError:
            # A reload can close the connection while OCR is running.
            pass
        except ValueError as error:
            self.reply(400, {"error": str(error)[:240]})
        except Exception:
            self.reply(500, {"error": "处理失败，请检查图片结构或重启服务后重试。"})
        finally:
            slots.release()


def main(open_by_default=True):
    parser = argparse.ArgumentParser(description="图片标识与版权自查")
    parser.add_argument("--port", type=int, default=5025)
    parser.add_argument("--no-browser", dest="launch", action="store_false")
    parser.add_argument("--open", dest="launch", action="store_true")
    parser.set_defaults(launch=open_by_default)
    args = parser.parse_args()
    if not 0 <= args.port <= 65535:
        parser.error("端口范围为 0–65535")
    try:
        server = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    except OSError as error:
        parser.error(f"端口不可用，请改用 --port 5026。{error}")
    with server:
        url = f"http://127.0.0.1:{server.server_port}/"
        print(url, flush=True)
        if args.launch:
            webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
