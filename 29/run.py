"""Local-only print desk. User images stay in the request and are never stored."""
import argparse
import base64
import io
import json
import mimetypes
import re
import threading
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit
from zipfile import ZipFile

from press import BASE, export_batch, export_pdf, parse_jobs, read_csv

SOURCE = BASE / "source"
SAMPLES = read_csv((SOURCE / "sizes.csv").read_bytes())
ARTWORK = {item.file for item in SAMPLES}
FILES = {"index.html", "app.js", "style.css", "source/sizes.csv"} | {"source/" + file for file in ARTWORK}
PRODUCTION = threading.Lock()


def produce(payload):
    if not isinstance(payload, dict) or not isinstance(payload.get("files"), dict):
        raise ValueError("请检查导出请求。")
    jobs = parse_jobs(payload.get("rows"))
    assets = {}
    for name in {job.file for job in jobs}:
        encoded = payload["files"].get(name)
        if isinstance(encoded, str) and encoded:
            try:
                assets[name] = base64.b64decode(encoded, validate=True)
            except ValueError:
                raise ValueError(f"{name} 编码无效，请重新选择。") from None
        elif encoded is None and name in ARTWORK and payload.get("samples") is True:
            assets[name] = (SOURCE / name).read_bytes()
        else:
            raise ValueError(f"请补选设计稿 {name}。")
    if payload.get("single") is True and len(jobs) == 1:
        return export_pdf(jobs[0], assets[jobs[0].file])[0], "application/pdf"
    return export_batch(jobs, assets), "application/zip"


class Handler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        pass

    def send(self, data, mime, status=200):
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy", "default-src 'self'; img-src 'self' blob:; style-src 'self' 'unsafe-inline'; "
                         "connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'")
        self.end_headers()
        self.wfile.write(data)

    def local(self):
        valid = {f"{name}:{self.server.server_port}" for name in ("127.0.0.1", "localhost")}
        host = self.headers.get("Host")
        origin = self.headers.get("Origin")
        if host in valid and (not origin or origin == f"http://{host}"):
            return True
        self.send(b"Local only", "text/plain", 403)
        return False

    def do_GET(self):
        if not self.local():
            return
        file = urlsplit(self.path).path[1:] or "index.html"
        if file == "samples.zip":
            content = io.BytesIO()
            with ZipFile(content, "w") as bundle:
                for name in sorted(ARTWORK | {"sizes.csv"}):
                    bundle.write(SOURCE / name, name)
            self.send(content.getvalue(), "application/zip")
        elif file in FILES:
            self.send((BASE / file).read_bytes(), mimetypes.guess_type(file)[0] or "application/octet-stream")
        else:
            self.send(b"Not found", "text/plain", 404)

    def do_POST(self):
        if not self.local():
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length <= 0 or length > 84 * 1024 * 1024:
                raise ValueError("请把文件分批导入，每批图片合计至多 60 MB。")
            if self.path == "/table" and length <= 100000:
                jobs = read_csv(self.rfile.read(length))
                self.send(json.dumps([j.row() for j in jobs]).encode(), "application/json")
            elif self.path == "/export" and self.headers.get_content_type() == "application/json":
                payload = json.loads(self.rfile.read(length))
                # ReportLab fonts hold document-specific subset state.
                with PRODUCTION:
                    data, mime = produce(payload)
                self.send(data, mime)
            else:
                raise ValueError("请核对文件格式与大小。")
        except (ValueError, TypeError, OverflowError) as exc:
            self.send(str(exc).encode("utf-8"), "text/plain; charset=utf-8", 400)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=5029)
    parser.add_argument("--open", action="store_true")
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", args.port), Handler) as server:
        url = f"http://127.0.0.1:{server.server_port}/"
        print(url, flush=True)
        if args.open and not args.no_browser:
            webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
