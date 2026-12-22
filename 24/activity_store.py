from __future__ import annotations

import hashlib
import html
import json
import math
import re
import secrets
import sqlite3
import threading
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any
from urllib.parse import quote


TIMEZONE = timezone(timedelta(hours=8))
ACTIVE_STATUSES = ("registered", "checked_in")
POSTER_STYLES = {"river", "lane", "night"}
TONES = {"邻里亲切", "文化雅致", "年轻活力"}


class AppError(Exception):
    def __init__(self, status: int, message: str, code: str = "bad_request", field: str | None = None):
        super().__init__(message)
        self.status = status
        self.message = message
        self.code = code
        self.field = field


def now_in_timezone(value: datetime | None = None) -> datetime:
    if value is None:
        return datetime.now(TIMEZONE).replace(microsecond=0)
    if value.tzinfo is None:
        return value.replace(tzinfo=TIMEZONE, microsecond=0)
    return value.astimezone(TIMEZONE).replace(microsecond=0)


def to_datetime(value: Any, field: str) -> datetime:
    if isinstance(value, (int, float)):
        try:
            return datetime.fromtimestamp(value, tz=TIMEZONE).replace(microsecond=0)
        except (OverflowError, OSError, ValueError) as exc:
            raise AppError(422, "日期时间格式无效", "invalid_datetime", field) from exc
    if not isinstance(value, str) or not value.strip():
        raise AppError(422, "请填写日期和时间", "invalid_datetime", field)
    text = value.strip()
    if text.endswith("Z"):
        text = f"{text[:-1]}+00:00"
    try:
        parsed = datetime.fromisoformat(text)
    except ValueError as exc:
        raise AppError(422, "日期时间格式无效", "invalid_datetime", field) from exc
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=TIMEZONE)
    return parsed.astimezone(TIMEZONE).replace(microsecond=0)


def to_iso(value: datetime) -> str:
    return value.astimezone(TIMEZONE).isoformat(timespec="seconds")


def clean_text(payload: dict[str, Any], field: str, label: str, minimum: int, maximum: int) -> str:
    value = payload.get(field)
    if not isinstance(value, str):
        raise AppError(422, f"请填写{label}", "missing_field", field)
    value = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", value).strip()
    if len(value) < minimum:
        raise AppError(422, f"{label}至少需要 {minimum} 个字符", "invalid_length", field)
    if len(value) > maximum:
        raise AppError(422, f"{label}不能超过 {maximum} 个字符", "invalid_length", field)
    return value


def optional_text(payload: dict[str, Any], field: str, label: str, maximum: int) -> str:
    value = payload.get(field, "")
    if value is None:
        return ""
    if not isinstance(value, str):
        raise AppError(422, f"{label}格式无效", "invalid_text", field)
    value = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", value).strip()
    if len(value) > maximum:
        raise AppError(422, f"{label}不能超过 {maximum} 个字符", "invalid_length", field)
    return value


def normalize_contact(contact: str) -> tuple[str, str]:
    normalized = contact.strip()
    if not normalized:
        raise AppError(422, "请填写手机号或邮箱", "invalid_contact", "contact")
    if "@" in normalized:
        if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", normalized) or len(normalized) > 120:
            raise AppError(422, "邮箱格式不正确", "invalid_contact", "contact")
        normalized = normalized.lower()
    else:
        digits = re.sub(r"[\s\-()]", "", normalized)
        if digits.startswith("0086") and len(digits) == 15:
            digits = digits[4:]
        elif digits.startswith("+86") and len(digits) == 14:
            digits = digits[3:]
        if not re.fullmatch(r"\+?\d{6,15}", digits):
            raise AppError(422, "请填写有效的手机号或邮箱", "invalid_contact", "contact")
        normalized = digits
    signature = hashlib.sha256(normalized.encode("utf-8")).hexdigest()
    return normalized, signature


def mask_contact(contact: str) -> str:
    if "@" in contact:
        local, domain = contact.split("@", 1)
        visible = local[:1] if local else ""
        return f"{visible}***@{domain}"
    if len(contact) <= 7:
        return f"{contact[:2]}***{contact[-2:]}"
    return f"{contact[:3]}****{contact[-4:]}"


def format_cn_datetime(value: datetime) -> str:
    weekdays = "一二三四五六日"
    return f"{value.year}年{value.month}月{value.day}日（周{weekdays[value.weekday()]}）{value:%H:%M}"


def short_datetime(value: datetime) -> str:
    return f"{value.month}月{value.day}日 {value:%H:%M}"


def html_escape(value: Any) -> str:
    return html.escape(str(value), quote=True)


def _wrap_cn(text: str, limit: int, max_lines: int = 3) -> list[str]:
    text = " ".join(text.split())
    lines = [text[index:index + limit] for index in range(0, len(text), limit)]
    if len(lines) > max_lines:
        lines = lines[:max_lines]
        lines[-1] = lines[-1][:max(1, limit - 1)] + "…"
    return lines or [""]


def _allocate(total: int, weights: list[int]) -> list[int]:
    allocated: list[int] = []
    spent = 0
    for weight in weights[:-1]:
        share = round(total * weight / sum(weights))
        allocated.append(share)
        spent += share
    allocated.append(total - spent)
    return allocated


class ActivityStore:
    def __init__(self, db_path: str | Path):
        self.db_path = str(db_path)
        self._lock = threading.RLock()
        self._initialize()

    def _connect(self) -> sqlite3.Connection:
        connection = sqlite3.connect(self.db_path, timeout=15)
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA foreign_keys = ON")
        connection.execute("PRAGMA busy_timeout = 15000")
        return connection

    @contextmanager
    def _connection(self):
        connection = self._connect()
        try:
            yield connection
        finally:
            connection.close()

    def _initialize(self) -> None:
        if self.db_path != ":memory:":
            Path(self.db_path).parent.mkdir(parents=True, exist_ok=True)
        with self._lock, self._connection() as connection:
            connection.execute("PRAGMA journal_mode = WAL")
            connection.executescript(
                """
                CREATE TABLE IF NOT EXISTS events (
                    id TEXT PRIMARY KEY,
                    slug TEXT NOT NULL UNIQUE,
                    title TEXT NOT NULL,
                    start_at TEXT NOT NULL,
                    end_at TEXT NOT NULL,
                    registration_deadline TEXT NOT NULL,
                    venue TEXT NOT NULL,
                    capacity INTEGER NOT NULL CHECK (capacity > 0),
                    budget INTEGER NOT NULL CHECK (budget > 0),
                    audience TEXT NOT NULL,
                    objective TEXT NOT NULL,
                    tone TEXT NOT NULL,
                    accessibility TEXT NOT NULL DEFAULT '',
                    organizer_contact TEXT NOT NULL DEFAULT '',
                    poster_style TEXT NOT NULL DEFAULT 'river',
                    is_demo INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS attendees (
                    id TEXT PRIMARY KEY,
                    event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
                    name TEXT NOT NULL,
                    contact TEXT NOT NULL,
                    contact_norm TEXT NOT NULL,
                    signature TEXT NOT NULL,
                    emergency_contact TEXT NOT NULL DEFAULT '',
                    needs TEXT NOT NULL DEFAULT '',
                    note TEXT NOT NULL DEFAULT '',
                    consent_at TEXT NOT NULL,
                    status TEXT NOT NULL CHECK (status IN ('registered', 'cancelled', 'checked_in')),
                    cancel_token TEXT NOT NULL UNIQUE,
                    registered_at TEXT NOT NULL,
                    cancelled_at TEXT,
                    checked_in_at TEXT
                );

                CREATE UNIQUE INDEX IF NOT EXISTS attendees_active_signature
                ON attendees(event_id, signature)
                WHERE status <> 'cancelled';

                CREATE INDEX IF NOT EXISTS attendees_event_status
                ON attendees(event_id, status, registered_at);

                CREATE TABLE IF NOT EXISTS reminder_logs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
                    attendee_id TEXT NOT NULL REFERENCES attendees(id) ON DELETE CASCADE,
                    kind TEXT NOT NULL CHECK (kind IN ('24h', '2h')),
                    scheduled_for TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    message TEXT NOT NULL,
                    delivery_state TEXT NOT NULL DEFAULT 'queued',
                    UNIQUE(event_id, attendee_id, kind, scheduled_for)
                );
                """
            )
            connection.commit()

    def create_event(self, payload: dict[str, Any], *, is_demo: bool = False) -> dict[str, Any]:
        title = clean_text(payload, "title", "活动主题", 2, 50)
        start_at = to_datetime(payload.get("start_at"), "start_at")
        end_at = to_datetime(payload.get("end_at"), "end_at")
        deadline = to_datetime(payload.get("registration_deadline", payload.get("start_at")), "registration_deadline")
        if end_at <= start_at:
            raise AppError(422, "结束时间必须晚于开始时间", "invalid_time_range", "end_at")
        if not (timedelta(minutes=90) <= end_at - start_at <= timedelta(hours=8)):
            raise AppError(422, "活动时长应在 90 分钟至 8 小时之间", "invalid_duration", "end_at")
        if deadline > start_at:
            raise AppError(422, "报名截止时间不能晚于活动开始时间", "invalid_deadline", "registration_deadline")

        venue = clean_text(payload, "venue", "活动场地", 4, 80)
        audience = clean_text(payload, "audience", "参与对象", 4, 160)
        objective = clean_text(payload, "objective", "活动目标", 6, 240)
        tone = payload.get("tone", "邻里亲切")
        if tone not in TONES:
            raise AppError(422, "请选择有效的文案语气", "invalid_tone", "tone")
        poster_style = payload.get("poster_style", "river")
        if poster_style not in POSTER_STYLES:
            raise AppError(422, "请选择有效的海报样式", "invalid_poster_style", "poster_style")

        try:
            capacity = int(payload.get("capacity"))
        except (TypeError, ValueError) as exc:
            raise AppError(422, "活动人数必须是整数", "invalid_capacity", "capacity") from exc
        if not 1 <= capacity <= 300:
            raise AppError(422, "活动人数应在 1 至 300 人之间", "invalid_capacity", "capacity")

        try:
            budget = round(float(payload.get("budget")))
        except (TypeError, ValueError) as exc:
            raise AppError(422, "预算必须是数字", "invalid_budget", "budget") from exc
        if not 100 <= budget <= 500_000:
            raise AppError(422, "预算应在 100 至 500000 元之间", "invalid_budget", "budget")

        accessibility = optional_text(payload, "accessibility", "无障碍与参与需求", 240)
        organizer_contact = optional_text(payload, "organizer_contact", "主办方联系说明", 120)
        now = now_in_timezone()
        event_id = f"evt_{secrets.token_hex(8)}"
        slug_base = re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")[:28]
        slug = f"{slug_base or 'activity'}-{secrets.token_hex(3)}"
        values = (
            event_id,
            slug,
            title,
            to_iso(start_at),
            to_iso(end_at),
            to_iso(deadline),
            venue,
            capacity,
            budget,
            audience,
            objective,
            tone,
            accessibility,
            organizer_contact,
            poster_style,
            1 if is_demo else 0,
            to_iso(now),
        )
        with self._lock, self._connection() as connection:
            connection.execute(
                """
                INSERT INTO events (
                    id, slug, title, start_at, end_at, registration_deadline,
                    venue, capacity, budget, audience, objective, tone,
                    accessibility, organizer_contact, poster_style, is_demo, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                values,
            )
            connection.commit()
        return self.get_event(event_id)

    def get_event(self, event_id: str) -> dict[str, Any]:
        with self._connection() as connection:
            row = connection.execute("SELECT * FROM events WHERE id = ?", (event_id,)).fetchone()
            if row is None:
                raise AppError(404, "未找到该活动", "event_not_found")
            return self._serialize_event(connection, row)

    def get_event_by_slug(self, slug: str) -> dict[str, Any]:
        with self._connection() as connection:
            row = connection.execute("SELECT * FROM events WHERE slug = ?", (slug,)).fetchone()
            if row is None:
                raise AppError(404, "报名页不存在或活动已移除", "event_not_found")
            return self._serialize_event(connection, row)

    def get_current_event(self) -> dict[str, Any] | None:
        with self._connection() as connection:
            row = connection.execute(
                "SELECT * FROM events ORDER BY created_at DESC LIMIT 1"
            ).fetchone()
            return self._serialize_event(connection, row) if row else None

    def _metrics(self, connection: sqlite3.Connection, event_id: str, capacity: int) -> dict[str, Any]:
        row = connection.execute(
            """
            SELECT
                SUM(CASE WHEN status <> 'cancelled' THEN 1 ELSE 0 END) AS active,
                SUM(CASE WHEN status = 'registered' THEN 1 ELSE 0 END) AS awaiting_checkin,
                SUM(CASE WHEN status = 'checked_in' THEN 1 ELSE 0 END) AS checked_in,
                SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled
            FROM attendees WHERE event_id = ?
            """,
            (event_id,),
        ).fetchone()
        active = int(row["active"] or 0)
        checked_in = int(row["checked_in"] or 0)
        return {
            "capacity": capacity,
            "active": active,
            "awaiting_checkin": int(row["awaiting_checkin"] or 0),
            "checked_in": checked_in,
            "cancelled": int(row["cancelled"] or 0),
            "seats_left": max(0, capacity - active),
            "fill_rate": round(active / capacity, 3) if capacity else 0,
            "attendance_rate": round(checked_in / active, 3) if active else 0,
        }

    def _serialize_event(
        self,
        connection: sqlite3.Connection,
        row: sqlite3.Row,
        now: datetime | None = None,
    ) -> dict[str, Any]:
        event = dict(row)
        event["is_demo"] = bool(event["is_demo"])
        current = now_in_timezone(now)
        start = to_datetime(event["start_at"], "start_at")
        end = to_datetime(event["end_at"], "end_at")
        deadline = to_datetime(event["registration_deadline"], "registration_deadline")
        metrics = self._metrics(connection, event["id"], event["capacity"])
        if current >= end:
            status = "已结束"
        elif current >= start:
            status = "进行中"
        elif current > deadline:
            status = "报名截止"
        elif metrics["seats_left"] == 0:
            status = "名额已满"
        else:
            status = "报名中"
        event["status"] = status
        event["registration_open"] = status == "报名中"
        event["metrics"] = metrics
        event["start_label"] = format_cn_datetime(start)
        event["deadline_label"] = format_cn_datetime(deadline)
        event["plan"] = build_plan(event)
        event["poster_url"] = f"/api/events/{event['id']}/poster.svg"
        event["summary_url"] = f"/api/events/{event['id']}/summary.html"
        event["join_path"] = f"/#join/{event['slug']}"
        return event

    def register(self, slug: str, payload: dict[str, Any], now: datetime | None = None) -> dict[str, Any]:
        name = clean_text(payload, "name", "姓名", 2, 40)
        contact = clean_text(payload, "contact", "手机号或邮箱", 6, 120)
        contact_norm, signature = normalize_contact(contact)
        emergency_contact = optional_text(payload, "emergency_contact", "紧急联系人", 80)
        needs = optional_text(payload, "needs", "参与需求", 240)
        note = optional_text(payload, "note", "备注", 240)
        if payload.get("consent") is not True:
            raise AppError(422, "请确认报名信息仅用于本活动", "consent_required", "consent")

        current = now_in_timezone(now)
        now_text = to_iso(current)
        attendee_id = f"att_{secrets.token_hex(8)}"
        cancel_token = secrets.token_urlsafe(24)
        with self._lock:
            connection = self._connect()
            try:
                connection.execute("BEGIN IMMEDIATE")
                event_row = connection.execute("SELECT * FROM events WHERE slug = ?", (slug,)).fetchone()
                if event_row is None:
                    raise AppError(404, "报名页不存在或活动已移除", "event_not_found")
                event = self._serialize_event(connection, event_row, current)
                if not event["registration_open"]:
                    if event["metrics"]["seats_left"] == 0 and event["status"] == "名额已满":
                        raise AppError(409, "本活动名额已满", "capacity_full")
                    messages = {
                        "报名截止": "本活动已到报名截止时间",
                        "名额已满": "本活动名额已满",
                        "进行中": "活动已经开始，报名已关闭",
                        "已结束": "活动已经结束",
                    }
                    raise AppError(409, messages.get(event["status"], "本活动当前不能报名"), "registration_closed")
                duplicate = connection.execute(
                    """
                    SELECT id FROM attendees
                    WHERE event_id = ? AND signature = ? AND status <> 'cancelled'
                    """,
                    (event["id"], signature),
                ).fetchone()
                if duplicate:
                    raise AppError(409, "这个手机号或邮箱已经报名本活动", "duplicate_registration", "contact")
                active_count = connection.execute(
                    "SELECT COUNT(*) FROM attendees WHERE event_id = ? AND status <> 'cancelled'",
                    (event["id"],),
                ).fetchone()[0]
                if active_count >= event["capacity"]:
                    raise AppError(409, "本活动名额已满", "capacity_full")
                connection.execute(
                    """
                    INSERT INTO attendees (
                        id, event_id, name, contact, contact_norm, signature,
                        emergency_contact, needs, note, consent_at, status,
                        cancel_token, registered_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'registered', ?, ?)
                    """,
                    (
                        attendee_id,
                        event["id"],
                        name,
                        contact,
                        contact_norm,
                        signature,
                        emergency_contact,
                        needs,
                        note,
                        now_text,
                        cancel_token,
                        now_text,
                    ),
                )
                connection.commit()
            except sqlite3.IntegrityError as exc:
                connection.rollback()
                raise AppError(409, "这个手机号或邮箱已经报名本活动", "duplicate_registration", "contact") from exc
            except Exception:
                connection.rollback()
                raise
            finally:
                connection.close()
        refreshed = self.get_event_by_slug(slug)
        return {
            "attendee": {
                "id": attendee_id,
                "name": name,
                "status": "registered",
                "contact_masked": mask_contact(contact),
                "registered_at": now_text,
            },
            "cancel_token": cancel_token,
            "event": refreshed,
            "receipt": (
                f"报名成功。你已占用 {refreshed['title']} 的 1 个名额，"
                f"活动开始前系统会生成本活动提醒。请保留取消凭证。"
            ),
        }

    def list_attendees(self, event_id: str) -> dict[str, Any]:
        with self._connection() as connection:
            event_row = connection.execute("SELECT * FROM events WHERE id = ?", (event_id,)).fetchone()
            if event_row is None:
                raise AppError(404, "未找到该活动", "event_not_found")
            rows = connection.execute(
                "SELECT * FROM attendees WHERE event_id = ? ORDER BY registered_at ASC",
                (event_id,),
            ).fetchall()
            reminders = connection.execute(
                """
                SELECT r.*, a.name
                FROM reminder_logs r
                JOIN attendees a ON a.id = r.attendee_id
                WHERE r.event_id = ?
                ORDER BY r.created_at DESC, r.id DESC
                """,
                (event_id,),
            ).fetchall()
            attendees = []
            for row in rows:
                item = dict(row)
                item["contact_masked"] = mask_contact(item["contact"])
                item.pop("contact", None)
                item.pop("cancel_token", None)
                item.pop("contact_norm", None)
                item.pop("signature", None)
                item.pop("emergency_contact", None)
                attendees.append(item)
            return {
                "attendees": attendees,
                "reminders": [dict(row) for row in reminders],
                "event": self._serialize_event(connection, event_row),
            }

    def inbox(self, slug: str, token: str, read_id: int | None = None) -> dict[str, Any]:
        """A receipt can fetch only its own current reminder. Acknowledge after display."""
        if not isinstance(token, str) or not 20 <= len(token) <= 100:
            raise AppError(422, "请使用本活动的报名凭证。", "invalid_token")
        if read_id is not None and type(read_id) is not int:
            raise AppError(422, "无效的提醒编号。", "invalid_id")
        with self._lock, self._connection() as connection:
            connection.execute("BEGIN IMMEDIATE")
            guest = connection.execute(
                """SELECT a.id, a.status, e.start_at FROM attendees a
                JOIN events e ON a.event_id = e.id WHERE e.slug = ? AND a.cancel_token = ?""",
                (slug, token),
            ).fetchone()
            if not guest:
                raise AppError(404, "凭证与本活动不匹配。", "wrong_event")
            if read_id is not None:
                connection.execute(
                    """UPDATE reminder_logs SET delivery_state = 'read'
                    WHERE id = ? AND attendee_id = ? AND delivery_state = 'queued'""",
                    (read_id, guest["id"]),
                )
            message = None
            if guest["status"] == "registered" and now_in_timezone() < to_datetime(guest["start_at"], "start_at"):
                message = connection.execute(
                    """SELECT id, message, delivery_state FROM reminder_logs
                    WHERE attendee_id = ? AND delivery_state IN ('queued', 'read')
                    ORDER BY scheduled_for DESC LIMIT 1""", (guest["id"],)
                ).fetchone()
            connection.commit()
            return {"status": guest["status"], "reminder": dict(message) if message else None}

    def cancel_by_token(self, slug: str, token: str, now: datetime | None = None) -> dict[str, Any]:
        if not isinstance(token, str) or not 20 <= len(token) <= 100:
            raise AppError(422, "取消凭证无效", "invalid_cancel_token")
        current = now_in_timezone(now)
        with self._lock, self._connection() as connection:
            connection.execute("BEGIN IMMEDIATE")
            event_row = connection.execute("SELECT * FROM events WHERE slug = ?", (slug,)).fetchone()
            if event_row is None:
                raise AppError(404, "报名页不存在或活动已移除", "event_not_found")
            row = connection.execute(
                "SELECT * FROM attendees WHERE event_id = ? AND cancel_token = ?",
                (event_row["id"], token),
            ).fetchone()
            if row is None:
                raise AppError(404, "取消凭证与当前活动不匹配", "cancel_token_not_found")
            if row["status"] == "checked_in":
                raise AppError(409, "该报名已签到，不能在线取消，请联系现场工作人员", "already_checked_in")
            if row["status"] != "cancelled":
                connection.execute(
                    "UPDATE attendees SET status = 'cancelled', cancelled_at = ? WHERE id = ?",
                    (to_iso(current), row["id"]),
                )
                connection.execute(
                    """
                    UPDATE reminder_logs SET delivery_state = 'cancelled'
                    WHERE attendee_id = ? AND delivery_state = 'queued'
                    """,
                    (row["id"],),
                )
            connection.commit()
        return {"ok": True, "message": "报名已取消，名额已释放。" if row["status"] != "cancelled" else "报名此前已取消。"}

    def cancel_attendee(self, event_id: str, attendee_id: str, now: datetime | None = None) -> dict[str, Any]:
        current = now_in_timezone(now)
        with self._lock, self._connection() as connection:
            connection.execute("BEGIN IMMEDIATE")
            row = connection.execute(
                "SELECT * FROM attendees WHERE id = ? AND event_id = ?",
                (attendee_id, event_id),
            ).fetchone()
            if row is None:
                raise AppError(404, "未找到该报名记录", "attendee_not_found")
            if row["status"] == "checked_in":
                raise AppError(409, "已签到记录不能取消", "already_checked_in")
            if row["status"] != "cancelled":
                connection.execute(
                    "UPDATE attendees SET status = 'cancelled', cancelled_at = ? WHERE id = ?",
                    (to_iso(current), attendee_id),
                )
                connection.execute(
                    """
                    UPDATE reminder_logs SET delivery_state = 'cancelled'
                    WHERE attendee_id = ? AND delivery_state = 'queued'
                    """,
                    (attendee_id,),
                )
            connection.commit()
        return {"ok": True, "message": "报名已取消，名额已释放。"}

    def check_in(self, event_id: str, attendee_id: str, now: datetime | None = None) -> dict[str, Any]:
        current = now_in_timezone(now)
        with self._lock:
            connection = self._connect()
            try:
                connection.execute("BEGIN IMMEDIATE")
                event_row = connection.execute("SELECT * FROM events WHERE id = ?", (event_id,)).fetchone()
                if event_row is None:
                    raise AppError(404, "未找到该活动", "event_not_found")
                row = connection.execute(
                    "SELECT * FROM attendees WHERE id = ? AND event_id = ?",
                    (attendee_id, event_id),
                ).fetchone()
                if row is None:
                    raise AppError(404, "未找到该报名记录", "attendee_not_found")
                if row["status"] == "cancelled":
                    raise AppError(409, "该报名已取消，不能签到", "registration_cancelled")
                if row["status"] == "checked_in":
                    result = "duplicate"
                else:
                    connection.execute(
                        "UPDATE attendees SET status = 'checked_in', checked_in_at = ? WHERE id = ?",
                        (to_iso(current), attendee_id),
                    )
                    result = "checked_in"
                connection.commit()
            except Exception:
                connection.rollback()
                raise
            finally:
                connection.close()
        return {
            "ok": True,
            "result": result,
            "message": "签到成功。" if result == "checked_in" else "该参与者已经签到。",
            "attendee_id": attendee_id,
        }

    def run_reminders(self, event_id: str, now: datetime | None = None) -> dict[str, Any]:
        current = now_in_timezone(now)
        with self._lock:
            connection = self._connect()
            try:
                connection.execute("BEGIN IMMEDIATE")
                event_row = connection.execute("SELECT * FROM events WHERE id = ?", (event_id,)).fetchone()
                if event_row is None:
                    raise AppError(404, "未找到该活动", "event_not_found")
                event = self._serialize_event(connection, event_row, current)
                start = to_datetime(event["start_at"], "start_at")
                seconds_until_start = (start - current).total_seconds()
                if seconds_until_start <= 0:
                    connection.commit()
                    return {"created": 0, "message": "活动已开始，不再生成开场提醒。", "kind": None}
                if seconds_until_start <= 2 * 3600:
                    kind = "2h"
                    hours_before = 2
                elif seconds_until_start <= 24 * 3600:
                    kind = "24h"
                    hours_before = 24
                else:
                    connection.commit()
                    return {"created": 0, "message": "尚未到活动前 24 小时提醒时间。", "kind": None}
                scheduled_for = to_iso(start - timedelta(hours=hours_before))
                attendees = connection.execute(
                    """
                    SELECT id, name FROM attendees
                    WHERE event_id = ? AND status = 'registered'
                    ORDER BY registered_at ASC
                    """,
                    (event_id,),
                ).fetchall()
                created = 0
                for attendee in attendees:
                    if kind == "2h":
                        time_phrase = "将在 2 小时内开始"
                    else:
                        time_phrase = "将在 24 小时内开始"
                    message = (
                        f"{attendee['name']}，你报名的「{event['title']}」{time_phrase}。"
                        f"时间：{event['start_label']}；地点：{event['venue']}。"
                        "如无法参加，请使用本活动取消凭证释放名额。"
                    )
                    cursor = connection.execute(
                        """
                        INSERT OR IGNORE INTO reminder_logs (
                            event_id, attendee_id, kind, scheduled_for, created_at,
                            message, delivery_state
                        ) VALUES (?, ?, ?, ?, ?, ?, 'queued')
                        """,
                        (event_id, attendee["id"], kind, scheduled_for, to_iso(current), message),
                    )
                    created += cursor.rowcount
                connection.commit()
            except Exception:
                connection.rollback()
                raise
            finally:
                connection.close()
        return {
            "created": created,
            "message": f"已生成本活动 {created} 条待发送提醒。" if created else "当前批次提醒均已入队。",
            "kind": kind,
            "scheduled_for": scheduled_for,
        }

    def run_all_due_reminders(self, now: datetime | None = None) -> int:
        with self._connection() as connection:
            event_ids = [row["id"] for row in connection.execute("SELECT id FROM events").fetchall()]
        created = 0
        for event_id in event_ids:
            try:
                created += int(self.run_reminders(event_id, now)["created"])
            except AppError:
                continue
        return created

    def render_poster(self, event_id: str) -> str:
        event = self.get_event(event_id)
        plan = event["plan"]
        palettes = {
            "river": {
                "bg": "#E9EFEA",
                "ink": "#173F39",
                "accent": "#BF573E",
                "soft": "#86AAA2",
                "paper": "#F8F3E7",
                "mark": "#D9B96C",
            },
            "lane": {
                "bg": "#F0E2CA",
                "ink": "#542E26",
                "accent": "#A94330",
                "soft": "#B58A6F",
                "paper": "#FFF8EA",
                "mark": "#2F6A5E",
            },
            "night": {
                "bg": "#102E3A",
                "ink": "#F2E7CB",
                "accent": "#D59A57",
                "soft": "#5B8991",
                "paper": "#173D49",
                "mark": "#F2E7CB",
            },
        }
        palette = palettes[event["poster_style"]]
        title_lines = _wrap_cn(event["title"], 9, 3)
        title_size = 91 if max(len(line) for line in title_lines) <= 7 else 71
        title_svg = "".join(
            f'<tspan x="88" dy="{0 if index == 0 else title_size + 12}">{html_escape(line)}</tspan>'
            for index, line in enumerate(title_lines)
        )
        start = to_datetime(event["start_at"], "start_at")
        date_lines = [f"{start.month:02d}.{start.day:02d}", f"{start:%H:%M}", f"周{'一二三四五六日'[start.weekday()]}"]
        venue_lines = _wrap_cn(event["venue"], 23, 3)
        venue_svg = "".join(
            f'<tspan x="28" dy="{0 if index == 0 else 26}">{html_escape(line)}</tspan>'
            for index, line in enumerate(venue_lines)
        )
        audience_line = _wrap_cn(plan["copy"]["hook"], 28, 2)
        hook_svg = "".join(
            f'<tspan x="88" dy="{0 if index == 0 else 38}">{html_escape(line)}</tspan>'
            for index, line in enumerate(audience_line)
        )
        return f"""<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1440" viewBox="0 0 1080 1440" role="img" aria-labelledby="posterTitle posterDesc">
  <title id="posterTitle">{html_escape(event["title"])} 活动海报</title>
  <desc id="posterDesc">{html_escape(event["start_label"])}，{html_escape(event["venue"])}，限额 {event["capacity"]} 人。</desc>
  <defs>
    <pattern id="grid" width="32" height="32" patternUnits="userSpaceOnUse">
      <path d="M 32 0 L 0 0 0 32" fill="none" stroke="{palette["soft"]}" stroke-opacity=".16" stroke-width="1"/>
    </pattern>
    <linearGradient id="river" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="{palette["soft"]}"/>
      <stop offset="1" stop-color="{palette["accent"]}"/>
    </linearGradient>
  </defs>
  <rect width="1080" height="1440" fill="{palette["bg"]}"/>
  <rect width="1080" height="1440" fill="url(#grid)"/>
  <path d="M0 1030 C220 940 350 1110 570 1010 S870 920 1080 1030 L1080 1440 L0 1440 Z" fill="{palette["ink"]}" opacity=".96"/>
  <path d="M0 1068 C230 976 370 1142 594 1040 S872 970 1080 1060" fill="none" stroke="url(#river)" stroke-width="9" opacity=".9"/>
  <g opacity=".92">
    <rect x="760" y="170" width="220" height="290" rx="4" fill="{palette["paper"]}"/>
    <rect x="792" y="210" width="68" height="92" fill="{palette["soft"]}" opacity=".65"/>
    <rect x="884" y="210" width="68" height="92" fill="{palette["accent"]}" opacity=".6"/>
    <rect x="792" y="330" width="160" height="12" fill="{palette["ink"]}" opacity=".22"/>
    <rect x="792" y="362" width="112" height="12" fill="{palette["ink"]}" opacity=".22"/>
  </g>
  <circle cx="908" cy="64" r="13" fill="{palette["accent"]}"/>
  <circle cx="948" cy="64" r="13" fill="{palette["mark"]}"/>
  <text x="88" y="88" fill="{palette["ink"]}" font-family="Microsoft YaHei, sans-serif" font-size="25" font-weight="700" letter-spacing="5">江岸 · 街巷文化计划</text>
  <text x="88" y="294" fill="{palette["ink"]}" font-family="STSong, Songti SC, serif" font-size="{title_size}" font-weight="700">{title_svg}</text>
  <rect x="88" y="604" width="108" height="7" fill="{palette["accent"]}"/>
  <text x="88" y="682" fill="{palette["ink"]}" font-family="STSong, Songti SC, serif" font-size="35" font-weight="600">{hook_svg}</text>
  <g transform="translate(88 822)">
    <rect width="278" height="158" rx="4" fill="{palette["paper"]}" opacity=".94"/>
    <text x="28" y="53" fill="{palette["accent"]}" font-family="Microsoft YaHei, sans-serif" font-size="18" font-weight="700">活动时间</text>
    <text x="28" y="112" fill="{palette["ink"]}" font-family="Microsoft YaHei, sans-serif" font-size="37" font-weight="800">{date_lines[0]}  {date_lines[1]}</text>
    <text x="195" y="53" fill="{palette["ink"]}" font-family="Microsoft YaHei, sans-serif" font-size="20">{date_lines[2]}</text>
  </g>
  <g transform="translate(394 822)">
    <rect width="598" height="158" rx="4" fill="{palette["paper"]}" opacity=".94"/>
    <text x="28" y="53" fill="{palette["accent"]}" font-family="Microsoft YaHei, sans-serif" font-size="18" font-weight="700">集合地点</text>
    <text x="28" y="85" fill="{palette["ink"]}" font-family="Microsoft YaHei, sans-serif" font-size="22" font-weight="600">{venue_svg}</text>
  </g>
  <text x="88" y="1128" fill="{palette["paper"]}" font-family="Microsoft YaHei, sans-serif" font-size="21" font-weight="700">限额 {event["capacity"]} 人 · 报名截止 {html_escape(short_datetime(to_datetime(event["registration_deadline"], "registration_deadline")))}</text>
  <text x="88" y="1186" fill="{palette["paper"]}" font-family="Microsoft YaHei, sans-serif" font-size="22" font-weight="600">在线报名：{html_escape(event["join_path"])}</text>
  <text x="88" y="1240" fill="{palette["paper"]}" font-family="Microsoft YaHei, sans-serif" font-size="18">报名信息仅用于本活动。如需协助，请在报名时说明。</text>
  <text x="88" y="1345" fill="{palette["paper"]}" font-family="Microsoft YaHei, sans-serif" font-size="20" font-weight="700">墨以文化 · 江岸活动</text>
  <text x="990" y="1345" text-anchor="end" fill="{palette["paper"]}" font-family="Microsoft YaHei, sans-serif" font-size="24">AI 生成</text>
</svg>"""

    def render_summary(self, event_id: str, now: datetime | None = None) -> str:
        current = now_in_timezone(now)
        with self._connection() as connection:
            row = connection.execute("SELECT * FROM events WHERE id = ?", (event_id,)).fetchone()
            if row is None:
                raise AppError(404, "未找到该活动", "event_not_found")
            event = self._serialize_event(connection, row, current)
            reminder_count = connection.execute(
                "SELECT COUNT(*) FROM reminder_logs WHERE event_id = ?",
                (event_id,),
            ).fetchone()[0]
        metrics = event["metrics"]
        plan = event["plan"]
        suggestions = []
        if metrics["fill_rate"] >= 0.9:
            suggestions.append("报名接近满额，下一场可保留 2 个机动名额并提前确认场地承载。")
        elif metrics["fill_rate"] < 0.5 and metrics["active"] > 0:
            suggestions.append("距满额仍有空间，下一场可提前 3 天加强社区渠道和在地社群发布。")
        if metrics["active"] and metrics["attendance_rate"] < 0.7:
            suggestions.append("签到率偏低，下一场在开场前 2 小时增加一次确认提醒。")
        if metrics["cancelled"]:
            suggestions.append(f"本场有 {metrics['cancelled']} 人取消，发布页应继续写清取消与名额释放规则。")
        if not suggestions:
            suggestions.append("本场数据无明显异常，下一场沿用现有提醒节点并复核无障碍说明。")
        budget_rows = "".join(
            f"<tr><td>{html_escape(item['name'])}</td><td>{html_escape(item['basis'])}</td><td>¥{item['amount']:,}</td></tr>"
            for item in plan["budget"]
        )
        schedule_rows = "".join(
            f"<tr><td>{html_escape(item['time'])}</td><td>{html_escape(item['item'])}</td><td>{html_escape(item['owner'])}</td></tr>"
            for item in plan["schedule"]
        )
        suggestion_items = "".join(f"<li>{html_escape(item)}</li>" for item in suggestions)
        return f"""<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{html_escape(event["title"])} · 活动小结</title>
<style>
@page {{ size: A4; margin: 12mm; }}
* {{ box-sizing: border-box; }}
body {{ margin: 0; color: #183832; background: #ece9df; font-family: "Microsoft YaHei", sans-serif; }}
.page {{ width: 210mm; min-height: 297mm; margin: 16px auto; padding: 34px 38px; background: #fffdf7; border-top: 10px solid #1c4b43; }}
.head {{ display: flex; justify-content: space-between; gap: 24px; border-bottom: 1px solid #b8c4be; padding-bottom: 22px; }}
.brand {{ color: #a84a35; font-weight: 800; letter-spacing: .12em; font-size: 12px; }}
h1 {{ margin: 8px 0 7px; font-family: "STSong", "Songti SC", serif; font-size: 30px; line-height: 1.25; }}
.meta {{ color: #5f726d; font-size: 13px; line-height: 1.8; }}
.stamp {{ align-self: flex-start; border: 2px solid #a84a35; color: #a84a35; padding: 8px 12px; transform: rotate(2deg); font-weight: 800; white-space: nowrap; }}
.metrics {{ display: grid; grid-template-columns: repeat(4, 1fr); gap: 1px; margin: 24px 0; background: #cad4cf; border: 1px solid #cad4cf; }}
.metric {{ background: #f4f0e5; padding: 16px; }}
.metric b {{ display: block; font-size: 28px; color: #173f39; }}
.metric span {{ color: #6c7b76; font-size: 12px; }}
.columns {{ display: grid; grid-template-columns: 1.2fr .8fr; gap: 26px; }}
h2 {{ margin: 0 0 10px; font-size: 16px; color: #1b5148; }}
p, li {{ font-size: 12px; line-height: 1.7; }}
.goal {{ background: #edf3ef; border-left: 4px solid #5c958a; padding: 13px 15px; }}
table {{ width: 100%; border-collapse: collapse; font-size: 11px; }}
th, td {{ padding: 7px 6px; text-align: left; border-bottom: 1px solid #dbe1dd; }}
th {{ color: #687771; font-weight: 600; }}
.bar {{ height: 10px; background: #d9e1dd; margin: 8px 0 14px; }}
.bar i {{ display: block; height: 100%; background: #b64d36; }}
ul {{ padding-left: 18px; margin: 8px 0 0; }}
.footer {{ margin-top: 26px; padding-top: 11px; border-top: 1px solid #b8c4be; color: #73827d; font-size: 10px; display: flex; justify-content: space-between; }}
@media print {{ body {{ background: white; }} .page {{ margin: 0; box-shadow: none; }} }}
@media (max-width: 760px) {{ .page {{ width: 100%; min-height: 0; margin: 0; padding: 22px 18px; }} .columns {{ grid-template-columns: 1fr; }} .metrics {{ grid-template-columns: 1fr 1fr; }} .head {{ flex-direction: column; }} }}
</style>
</head>
<body>
<main class="page">
  <header class="head">
    <div>
      <div class="brand">江岸区墨以文化 · 一页活动小结</div>
      <h1>{html_escape(event["title"])}</h1>
      <div class="meta">{html_escape(event["start_label"])}<br>{html_escape(event["venue"])}<br>数据截点：{html_escape(current.strftime("%Y年%m月%d日 %H:%M"))}</div>
    </div>
    <div class="stamp">{html_escape(event["status"])}</div>
  </header>
  <section class="metrics">
    <div class="metric"><b>{metrics["active"]}</b><span>有效报名 / {metrics["capacity"]} 个名额</span></div>
    <div class="metric"><b>{metrics["checked_in"]}</b><span>已签到</span></div>
    <div class="metric"><b>{metrics["attendance_rate"] * 100:.0f}%</b><span>到场率</span></div>
    <div class="metric"><b>{reminder_count}</b><span>本活动提醒入队</span></div>
  </section>
  <div class="columns">
    <div>
      <h2>执行结果</h2>
      <p class="goal"><b>活动目标：</b>{html_escape(event["objective"])}</p>
      <p>报名使用率 {metrics["fill_rate"] * 100:.0f}%</p>
      <div class="bar"><i style="width:{min(100, metrics["fill_rate"] * 100):.1f}%"></i></div>
      <table>
        <thead><tr><th>环节</th><th>内容</th><th>负责人</th></tr></thead>
        <tbody>{schedule_rows}</tbody>
      </table>
    </div>
    <div>
      <h2>预算计划</h2>
      <table>
        <thead><tr><th>项目</th><th>依据</th><th>金额</th></tr></thead>
        <tbody>{budget_rows}</tbody>
      </table>
      <h2 style="margin-top:22px">下一场建议</h2>
      <ul>{suggestion_items}</ul>
    </div>
  </div>
  <div class="footer"><span>仅统计本活动，不含个人联系方式</span><span>墨以文化 · SAIG #24</span></div>
</main>
</body>
</html>"""

    def create_demo(self) -> dict[str, Any]:
        demo_start = now_in_timezone() + timedelta(days=7)
        if demo_start.hour > 13:
            demo_start += timedelta(days=1)
        demo_start = demo_start.replace(hour=14, minute=30, second=0, microsecond=0)
        demo_title = "江岸旧影 · 黎黄陂路街巷故事会"
        with self._connection() as connection:
            existing = connection.execute(
                """
                SELECT id FROM events
                WHERE is_demo = 1 AND title = ? AND start_at = ?
                ORDER BY created_at DESC LIMIT 1
                """,
                (demo_title, to_iso(demo_start)),
            ).fetchone()
        if existing:
            return self.get_event(existing["id"])
        start = demo_start
        event = self.create_event(
            {
                "title": demo_title,
                "start_at": to_iso(start),
                "end_at": to_iso(start + timedelta(hours=3)),
                "registration_deadline": to_iso(start - timedelta(hours=4)),
                "venue": "武汉市江岸区黎黄陂路街头博物馆（黎黄陂路 38 号前集合）",
                "capacity": 24,
                "budget": 4800,
                "audience": "在江岸生活、工作或来访的 18—65 岁公众，优先欢迎第一次参加街区文化活动的居民",
                "objective": "用街巷建筑细节和居民记忆，建立参与者与江岸老街区之间的具体联系。",
                "tone": "邻里亲切",
                "accessibility": "集合点有无障碍入口。需要字幕、放大资料或陪同入场，请在报名时说明。",
                "organizer_contact": "墨以文化活动组（演示）",
                "poster_style": "river",
            },
            is_demo=True,
        )
        contacts = [
            ("林岸", "demo.01@example.invalid"),
            ("周桥", "demo.02@example.invalid"),
            ("何小满", "demo.03@example.invalid"),
            ("陈里", "demo.04@example.invalid"),
            ("徐秋", "demo.05@example.invalid"),
            ("孟川", "demo.06@example.invalid"),
        ]
        cancelled_token = ""
        for name, contact in contacts:
            receipt = self.register(
                event["slug"],
                {
                    "name": name,
                    "contact": contact,
                    "needs": "样例记录，仅用于本活动演示。",
                    "note": "虚构参与者",
                    "consent": True,
                },
            )
            if name == "孟川":
                cancelled_token = receipt["cancel_token"]
        if cancelled_token:
            self.cancel_by_token(event["slug"], cancelled_token)
        return self.get_event(event["id"])


def build_plan(event: dict[str, Any]) -> dict[str, Any]:
    start = to_datetime(event["start_at"], "start_at")
    end = to_datetime(event["end_at"], "end_at")
    duration = int((end - start).total_seconds() // 60)
    segment_specs = [
        ("签到与领取活动手册", 15, "接待组", "核对报名、完成签到，说明离场与紧急集合点。"),
        ("开场与街区礼仪", 10, "主持组", "介绍活动目标、行走边界、拍摄与居民隐私边界。"),
        ("街巷故事导览", 30, "讲解组", "按预设路线观察建筑细节，穿插两处居民口述故事。"),
        ("自由观察与速记", 12, "引导组", "参与者用一句话或一张速写记录最有感的街角。"),
        ("小组分享", 15, "协作组", "每组选出一个共同记忆点，由引导员记录关键词。"),
        ("在地共创", 10, "主持组", "把关键词整理为下一场社区展示的内容线索。"),
        ("收尾与离场", 8, "接待组", "归还物料、确认遗漏物品、引导分批离场。"),
    ]
    minutes = _allocate(duration, [item[1] for item in segment_specs])
    schedule = []
    cursor = start
    for (label, _weight, owner, detail), minutes_for_item in zip(segment_specs, minutes):
        segment_end = cursor + timedelta(minutes=minutes_for_item)
        schedule.append(
            {
                "time": f"{cursor:%H:%M}—{segment_end:%H:%M}",
                "item": label,
                "owner": owner,
                "detail": detail,
                "minutes": minutes_for_item,
            }
        )
        cursor = segment_end
    weights = [24, 30, 18, 10, 18]
    names = [
        ("场地与基础保障", "场地、保险、清洁与现场标识"),
        ("内容与嘉宾", "导览设计、讲述者与现场协作"),
        ("参与者物料", "手册、书写工具、简易扩音与应急包"),
        ("社区传播", "社区渠道图文、海报打印与报名页维护"),
        ("机动预备金", "临时交通、补印与不可预见支出"),
    ]
    amounts = _allocate(int(event["budget"]), weights)
    budget = [
        {"name": name, "basis": basis, "amount": amount}
        for (name, basis), amount in zip(names, amounts)
    ]
    task_specs = [
        (-14, "确认场地、动线与基础保险，锁定备用方案"),
        (-10, "完成讲解路线踏勘，记录居民拍摄与访谈边界"),
        (-7, "定稿宣传文案与海报，发布本活动报名入口"),
        (-4, "复核报名需求与无障碍安排，补齐现场物料"),
        (-3, "检查报名余量，按实际人数调整分组与扩音设备"),
        (0, "开场前 90 分钟到场，完成签到台和应急点布置"),
        (1, "核对签到与提醒记录，生成仅含本活动数据的一页小结"),
    ]
    tasks = []
    for offset, label in task_specs:
        due = (start + timedelta(days=offset)).date()
        tasks.append(
            {
                "due": f"{due.month}月{due.day}日",
                "label": label,
                "state": "活动当天" if offset == 0 else ("活动次日" if offset > 0 else "活动前完成"),
            }
        )
    staff_count = max(3, math.ceil(int(event["capacity"]) / 12) + 2)
    tone_copy = {
        "邻里亲切": {
            "hook": "走一段熟悉的路，听几位邻居讲这条街的故事。",
            "lead": "不用做功课，也不必担心听不懂。带着好奇心出门，跟我们一起慢慢看、慢慢聊。",
        },
        "文化雅致": {
            "hook": "沿街读城，在砖墙与窗棂之间辨认江岸的时间。",
            "lead": "从一处檐口、一扇旧窗和一段口述出发，把城市记忆放回具体街巷。",
        },
        "年轻活力": {
            "hook": "换一种方式逛江岸，把老建筑变成今天的灵感现场。",
            "lead": "边走边看、边聊边记，用一张速写或一句话留下你与街角的新连接。",
        },
    }[event["tone"]]
    copy = {
        "headline": event["title"],
        "hook": tone_copy["hook"],
        "body": (
            f"{tone_copy['lead']}\n\n"
            f"本次面向{event['audience']}。{event['objective']}\n"
            f"活动于{event['start_label']}在{event['venue']}举行，限额 {event['capacity']} 人。"
        ),
        "call_to_action": (
            f"报名截止：{event['deadline_label']}。名额锁定以报名成功为准，"
            "无法参加时请使用本活动取消凭证释放名额。"
        ),
        "accessibility": event["accessibility"] or "如有行动、听觉、阅读或陪同需求，请在报名时说明。",
        "privacy": "姓名、联系方式与参与需求只用于本场活动的名额确认、提醒和签到，不进入其他活动。",
    }
    return {
        "overview": {
            "format": "主题导览 + 自由观察 + 小组分享",
            "duration_minutes": duration,
            "staff_count": staff_count,
            "objective": event["objective"],
            "audience": event["audience"],
            "accessibility": event["accessibility"] or "无额外说明，报名时可提出需求。",
        },
        "schedule": schedule,
        "tasks": tasks,
        "budget": budget,
        "budget_total": int(event["budget"]),
        "staffing": {
            "count": staff_count,
            "roles": ["总协调 1 人", "签到与动线 1 人", "讲解引导 1 人", "机动协作 1 人"],
            "note": "超过 20 人时增派 1 名机动人员，确保队尾与集合点始终有人照应。",
        },
        "materials": [
            "签到设备与离线纸质名单",
            "活动手册、速写卡与书写工具",
            "便携扩音、小组标识与急救包",
            "雨天备用雨披与室内替代路线图",
        ],
        "risks": [
            "遇降雨或道路施工，立即启用备用路线并在报名页同步通知。",
            "现场人数接近承载上限时停止继续进场，优先保障已签到参与者。",
            "涉及居民与参与者肖像时先征得同意，不拍摄明确拒绝者。",
            "报名需求中的无障碍与陪同信息由当天总协调在开场前逐项复核。",
        ],
        "success_metrics": [
            f"有效报名达到 {event['capacity']} 人上限的 70% 以上",
            "签到记录、取消记录与提醒队列均可追溯",
            "活动次日用真实记录生成一页小结并完成内部复核",
        ],
        "copy": copy,
    }
