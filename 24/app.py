from __future__ import annotations

import argparse
import json
import re
import threading
import webbrowser
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import unquote, urlsplit

from activity_store import ActivityStore, AppError, now_in_timezone


ROOT = Path(__file__).resolve().parent
DEFAULT_DB = ROOT / "data" / "activities.sqlite3"
STATIC_FILES = {
    "/": ("index.html", "text/html; charset=utf-8"),
    "/index.html": ("index.html", "text/html; charset=utf-8"),
    "/app.js": ("app.js", "text/javascript; charset=utf-8"),
    "/style.css": ("style.css", "text/css; charset=utf-8"),
}
SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "X-Frame-Options": "DENY",
    "Content-Security-Policy": (
        "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; "
        "script-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"
    ),
}


def mask_public_event(event: dict[str, Any]) -> dict[str, Any]:
    allowed = {
        "id",
        "slug",
        "title",
        "start_at",
        "end_at",
        "registration_deadline",
        "venue",
        "capacity",
        "audience",
        "objective",
        "tone",
        "accessibility",
        "organizer_contact",
        "poster_style",
        "status",
        "registration_open",
        "metrics",
        "start_label",
        "deadline_label",
        "plan",
        "poster_url",
        "join_path",
    }
    return {key: value for key, value in event.items() if key in allowed}


class ActivityRequestHandler(BaseHTTPRequestHandler):
    server_version = "SAIG24/1.0"
    store: ActivityStore

    def log_message(self, format: str, *args: Any) -> None:
        return

    def _send_bytes(
        self,
        status: int,
        body: bytes,
        content_type: str,
        *,
        headers: dict[str, str] | None = None,
        download_name: str | None = None,
    ) -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        for key, value in SECURITY_HEADERS.items():
            self.send_header(key, value)
        if download_name:
            self.send_header("Content-Disposition", f'attachment; filename="{download_name}"')
        if headers:
            for key, value in headers.items():
                self.send_header(key, value)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def _send_json(self, status: int, payload: dict[str, Any]) -> None:
        body = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        self._send_bytes(status, body, "application/json; charset=utf-8")

    def _error(self, error: AppError) -> None:
        self._send_json(
            error.status,
            {
                "ok": False,
                "error": {
                    "code": error.code,
                    "message": error.message,
                    "field": error.field,
                },
            },
        )

    def _json_body(self) -> dict[str, Any]:
        raw_length = self.headers.get("Content-Length")
        if not raw_length:
            raise AppError(411, "请求内容为空", "length_required")
        try:
            length = int(raw_length)
        except ValueError as exc:
            raise AppError(400, "请求长度无效", "invalid_length") from exc
        if length <= 0 or length > 64 * 1024:
            raise AppError(413, "请求内容过大", "payload_too_large")
        body = self.rfile.read(length)
        try:
            payload = json.loads(body.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            raise AppError(400, "请求内容必须是有效 JSON", "invalid_json") from exc
        if not isinstance(payload, dict):
            raise AppError(400, "请求内容必须是对象", "invalid_json")
        return payload

    def _route(self) -> tuple[str, list[str]]:
        path = unquote(urlsplit(self.path).path)
        return path, [part for part in path.split("/") if part]

    def do_GET(self) -> None:
        try:
            path, parts = self._route()
            if path in STATIC_FILES:
                filename, content_type = STATIC_FILES[path]
                body = (ROOT / filename).read_bytes()
                self._send_bytes(200, body, content_type)
                return
            if path == "/api/events" and len(parts) == 2:
                event = self.store.get_current_event()
                self._send_json(200, {"ok": True, "event": event})
                return
            if len(parts) >= 3 and parts[:2] == ["api", "events"]:
                event_id = parts[2]
                if len(parts) == 3:
                    self._send_json(200, {"ok": True, "event": self.store.get_event(event_id)})
                    return
                if len(parts) == 4 and parts[3] == "attendees":
                    self._send_json(200, {"ok": True, **self.store.list_attendees(event_id)})
                    return
                if len(parts) == 4 and parts[3] == "poster.svg":
                    svg = self.store.render_poster(event_id)
                    self._send_bytes(
                        200,
                        svg.encode("utf-8"),
                        "image/svg+xml; charset=utf-8",
                        download_name="saig-24-poster.svg",
                    )
                    return
                if len(parts) == 4 and parts[3] == "summary.html":
                    page = self.store.render_summary(event_id)
                    self._send_bytes(200, page.encode("utf-8"), "text/html; charset=utf-8")
                    return
            if len(parts) == 3 and parts[:2] == ["api", "join"]:
                self._send_json(200, {"ok": True, "event": mask_public_event(self.store.get_event_by_slug(parts[2]))})
                return
            if path == "/health":
                self._send_json(200, {"ok": True, "time": now_in_timezone().isoformat()})
                return
            raise AppError(404, "页面或接口不存在", "not_found")
        except AppError as error:
            self._error(error)
        except (BrokenPipeError, ConnectionResetError):
            return
        except Exception:
            self._error(AppError(500, "服务暂时无法处理，请稍后重试", "internal_error"))

    def do_HEAD(self) -> None:
        self.do_GET()

    def do_POST(self) -> None:
        try:
            host = self.headers.get("Host")
            origin = self.headers.get("Origin")
            if self.headers.get_content_type() != "application/json" or (origin and origin != f"http://{host}"):
                raise AppError(403, "请在活动页面提交。", "wrong_origin")
            path, parts = self._route()
            payload = self._json_body()
            if path == "/api/demo":
                event = self.store.create_demo()
                self._send_json(200, {"ok": True, "event": event})
                return
            if len(parts) == 4 and parts[:2] == ["api", "join"] and parts[3] == "inbox":
                result = self.store.inbox(parts[2], payload.get("token"), payload.get("read_id"))
                self._send_json(200, {"ok": True, **result})
                return
            if path == "/api/events" and len(parts) == 2:
                event = self.store.create_event(payload)
                self._send_json(201, {"ok": True, "event": event})
                return
            if len(parts) == 3 and parts[:2] == ["api", "join"]:
                receipt = self.store.register(parts[2], payload)
                self._send_json(201, {"ok": True, **receipt})
                return
            if len(parts) >= 4 and parts[:2] == ["api", "events"]:
                event_id = parts[2]
                if len(parts) == 6 and parts[3] == "attendees" and parts[5] == "check-in":
                    attendee_id = payload.get("attendee_id")
                    if not isinstance(attendee_id, str) or attendee_id != parts[4]:
                        raise AppError(422, "请选择要签到的人员", "missing_attendee", "attendee_id")
                    result = self.store.check_in(event_id, attendee_id)
                    self._send_json(200, result)
                    return
                if len(parts) == 6 and parts[3] == "attendees" and parts[5] == "cancel":
                    result = self.store.cancel_attendee(event_id, parts[4])
                    self._send_json(200, result)
                    return
                if len(parts) == 4 and parts[3] == "reminders":
                    result = self.store.run_reminders(event_id)
                    self._send_json(200, {"ok": True, **result})
                    return
            if len(parts) == 4 and parts[:2] == ["api", "join"] and parts[3] == "cancel":
                token = payload.get("token")
                if not isinstance(token, str):
                    raise AppError(422, "取消凭证无效", "invalid_cancel_token")
                result = self.store.cancel_by_token(parts[2], token)
                self._send_json(200, result)
                return
            raise AppError(404, "页面或接口不存在", "not_found")
        except AppError as error:
            self._error(error)
        except (BrokenPipeError, ConnectionResetError):
            return
        except Exception:
            self._error(AppError(500, "服务暂时无法处理，请稍后重试", "internal_error"))

    def do_OPTIONS(self) -> None:
        self._send_json(204, {})


def create_server(host: str, port: int, db_path: str | Path = DEFAULT_DB) -> ThreadingHTTPServer:
    handler = type(
        "BoundActivityRequestHandler",
        (ActivityRequestHandler,),
        {"store": ActivityStore(db_path)},
    )
    return ThreadingHTTPServer((host, port), handler)


def main() -> None:
    parser = argparse.ArgumentParser(description="SAIG #24 文化活动策划和报名助手")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=5024)
    parser.add_argument("--db", default=str(DEFAULT_DB))
    parser.add_argument("--no-browser", action="store_true")
    parser.add_argument("--open", action="store_true", help="兼容旧启动参数")
    parser.add_argument("--demo", action="store_true", help="无活动时创建完整样例")
    args = parser.parse_args()
    server = create_server(args.host, args.port, args.db)
    store = server.RequestHandlerClass.store
    if args.demo and not store.get_current_event():
        store.create_demo()
    reminder_thread = threading.Thread(target=_reminder_loop, args=(store,), daemon=True)
    reminder_thread.start()
    url = f"http://{args.host}:{args.port}/"
    print(f"SAIG #24 已启动：{url}", flush=True)
    if args.open and not args.no_browser:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


def _reminder_loop(store: ActivityStore) -> None:
    stop = threading.Event()
    while True:
        try:
            store.run_all_due_reminders()
        except Exception as error:
            print(f"提醒扫描失败，将在一分钟后重试。{type(error).__name__}", flush=True)
        stop.wait(60)


if __name__ == "__main__":
    main()
