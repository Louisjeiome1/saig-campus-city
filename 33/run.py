"""Mark 印时间胶囊 · 本地服务。

服务器只做两件事：分发静态页面，保存「短 ID → 密文」。
信件在浏览器内用 WebCrypto 加密，口令从不离开浏览器，也从不写入磁盘。
因此 data/capsules.json 里只有密文，服务器日志也不记录路径与参数。
"""

import argparse
import http.server
import json
import os
import secrets
import socketserver
import threading
import time
import urllib.parse
import webbrowser


ROOT = os.path.dirname(os.path.abspath(__file__))
STATIC_DIR = os.path.join(ROOT, "static")
DATA_DIR = os.path.join(ROOT, "data")

PAGE_PATHS = {"", "/", "/index.html", "/card", "/nfc"}
API_SEAL = "/api/seal"
API_OPEN = "/api/open/"
MAX_ENVELOPE = 400_000
STORE_LOCK = threading.RLock()
FILE_LOCK = threading.Lock()


class StoreError(Exception):
    """密文库无法读取或格式损坏，调用方必须中止，不能覆盖原文件。"""


def store_path():
    return os.path.join(DATA_DIR, "capsules.json")


def load_store():
    """读取密文索引。文件里只有密文，没有口令，也没有明文。

    文件不存在视为空库；文件损坏时抛出 StoreError，避免覆盖已有密文。
    """
    with FILE_LOCK:
        target = store_path()
        if not os.path.exists(target):
            return {}
        try:
            with open(target, "r", encoding="utf-8") as handle:
                data = json.load(handle)
        except (OSError, ValueError) as error:
            raise StoreError("capsule store unreadable") from error
        if not isinstance(data, dict):
            raise StoreError("capsule store malformed")
        return data


def save_store(store):
    os.makedirs(DATA_DIR, exist_ok=True)
    target = store_path()
    tmp = target + "." + secrets.token_hex(4) + ".tmp"
    with FILE_LOCK:
        with open(tmp, "w", encoding="utf-8") as handle:
            json.dump(store, handle, ensure_ascii=False)
        # Windows 上目标文件若正被其它线程读取，os.replace 会抛 PermissionError，短暂重试。
        for attempt in range(8):
            try:
                os.replace(tmp, target)
                return
            except PermissionError:
                if attempt == 7:
                    raise
                time.sleep(0.05 * (attempt + 1))


def valid_envelope(envelope):
    if not isinstance(envelope, dict):
        return False
    for key in ("salt", "iv", "data"):
        value = envelope.get(key)
        if not isinstance(value, str) or not value:
            return False
    return len(envelope["data"]) <= MAX_ENVELOPE


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=STATIC_DIR, **kwargs)

    def log_message(self, fmt, *args):
        # 不记录路径、查询串或 hash，短 ID 与密文都不进日志。
        pass

    def log_error(self, fmt, *args):
        # 只输出异常类型与堆栈到本机终端，不记录 URL、短 ID 或密文。
        import traceback

        traceback.print_exc()

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        super().end_headers()

    def serve_page(self):
        try:
            with open(os.path.join(STATIC_DIR, "index.html"), "rb") as handle:
                body = handle.read()
        except OSError:
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def send_json(self, payload, status=200):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        split = urllib.parse.urlsplit(self.path)
        path = split.path

        if path.startswith(API_OPEN):
            capsule_id = path[len(API_OPEN):].strip("/")
            if not capsule_id.isalnum():
                return self.send_json({"ok": False}, 404)
            try:
                envelope = load_store().get(capsule_id)
            except StoreError:
                return self.send_json({"ok": False, "error": "store unavailable"}, 503)
            if not envelope:
                return self.send_json({"ok": False}, 404)
            return self.send_json({"ok": True, "envelope": envelope})

        # 短链 /c/<id> 与普通入口都返回同一个页面，由前端按地址取密文。
        if path in PAGE_PATHS or path.startswith("/c/"):
            return self.serve_page()

        return super().do_GET()

    def do_POST(self):
        if urllib.parse.urlsplit(self.path).path != API_SEAL:
            return self.send_json({"ok": False, "error": "not found"}, 404)

        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            length = 0
        if length <= 0 or length > MAX_ENVELOPE * 2:
            return self.send_json({"ok": False, "error": "bad request"}, 400)

        try:
            payload = json.loads(self.rfile.read(length).decode("utf-8"))
        except (UnicodeDecodeError, ValueError):
            return self.send_json({"ok": False, "error": "bad request"}, 400)

        envelope = payload.get("envelope") if isinstance(payload, dict) else None
        if not valid_envelope(envelope):
            return self.send_json({"ok": False, "error": "bad envelope"}, 400)

        try:
            with STORE_LOCK:
                store = load_store()
                for _ in range(8):
                    capsule_id = secrets.token_urlsafe(9).replace("-", "a").replace("_", "b")[:11]
                    if capsule_id and capsule_id not in store:
                        break
                else:
                    return self.send_json({"ok": False, "error": "id unavailable"}, 500)

                store[capsule_id] = {
                    "v": 1,
                    "salt": envelope["salt"],
                    "iv": envelope["iv"],
                    "data": envelope["data"],
                }
                save_store(store)
        except StoreError:
            return self.send_json({"ok": False, "error": "store unavailable"}, 503)
        except OSError:
            return self.send_json({"ok": False, "error": "storage unavailable"}, 500)
        return self.send_json({"ok": True, "id": capsule_id})


class Server(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True


def lan_ip():
    import socket

    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
            probe.connect(("8.8.8.8", 80))
            return probe.getsockname()[0]
    except OSError:
        return None


def main():
    parser = argparse.ArgumentParser(description="Mark 印时间胶囊")
    parser.add_argument("--port", type=int, default=5033)
    parser.add_argument("--host", default="127.0.0.1", help="默认只监听本机")
    parser.add_argument("--open", action="store_true", help="启动后打开浏览器")
    args = parser.parse_args()

    if not os.path.isfile(os.path.join(STATIC_DIR, "index.html")):
        raise SystemExit("缺少 static/index.html，请确认文件完整。")

    os.makedirs(DATA_DIR, exist_ok=True)

    with Server((args.host, args.port), Handler) as httpd:
        url = f"http://127.0.0.1:{args.port}/"
        print("Mark 印时间胶囊:", url)
        print("信件在浏览器内加密；服务器只存密文和随机短 ID，不存口令。")
        if args.host == "0.0.0.0":
            ip = lan_ip()
            if ip:
                print("手机同网段入口: http://%s:%d/" % (ip, args.port))
            print("提示：手机浏览器的 http 局域网地址不是安全上下文，WebCrypto 可能被禁用。")
            print("      手机端请改用「下载离线卡片」，或把页面放到 https 下。")
        print("按 Ctrl+C 停止。")
        if args.open:
            threading.Timer(0.6, lambda: webbrowser.open(url)).start()
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
