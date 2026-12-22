import datetime as dt
import json
import mimetypes
import os
import sqlite3
import threading
import uuid
from contextlib import contextmanager
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse


ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"
STATIC = ROOT / "static"
DB_PATH = Path(os.environ.get("SAIG34_DB", DATA / "cafe.db"))
UTC = dt.timezone.utc
_RATES = {"吧台协作": 28, "出品协助": 30, "桌面整理": 26}
ROLE_SHORT = {"吧台协作": "吧台", "出品协助": "出品", "桌面整理": "桌面"}
ROLE_COLOR = {"吧台协作": "blue", "出品协助": "coral", "桌面整理": "sage"}
SLOTS = [
    ("08:00", "10:00", "早间"),
    ("10:00", "12:00", "午前"),
    ("12:00", "14:00", "午间"),
    ("14:00", "16:00", "午后"),
    ("16:00", "18:00", "傍晚"),
    ("18:00", "20:00", "晚间"),
]
EMPLOYEE_NAMES = [
    "林晓雨", "周子安", "陈思远", "许明月", "沈嘉木",
    "方知夏", "陆清和", "叶书宁", "何景行", "唐悦然",
    "苏念初", "江星河", "温以宁", "顾云舟", "宋知微",
    "韩松言", "蒋望舒", "秦乐水", "杜若溪", "袁青禾",
]
COURSES = [
    ("safe", "安全协作与应急暂停", "了解机器人远程协作边界，能在需要时暂停操作并联系值班伙伴。", "暂停 · 求助 · 确认", "先确认工作区无人靠近运动部件，再开始远程操作。遇到异常声音、画面延迟或位置不确定时，立即停止动作，不反复尝试；保留现场提示并联系值班伙伴。恢复前重新确认环境与设备状态。"),
    ("welcome", "友好点单与沟通", "练习点单确认、复述需求，以及让每位顾客都感到被尊重的表达。", "倾听 · 复述 · 确认", "先询问顾客是否需要协助，不替顾客作决定。复述品项、数量和特殊需求，请顾客确认后再提交。沟通出现困难时放慢速度、提供文字选项，不使用命令式或催促表达。"),
    ("handover", "交接班与设备检查", "掌握上岗检查、交接记录，以及遇到网络波动时的处理方法。", "检查 · 记录 · 交接", "上岗前检查网络、画面、音频和急停提示。交接时记录未完成的点单、设备异常与待跟进事项。网络波动时暂停操作并告知现场伙伴，恢复后核对当前状态再继续，避免重复执行。"),
]
LOCK = threading.RLock()


def utc_now():
    return dt.datetime.now(UTC)


def iso(value):
    return value.astimezone(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def parse_time(value):
    if not isinstance(value, str):
        raise ValueError("时间格式不正确")
    return dt.datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(UTC)


def local_iso(value):
    return value.astimezone().isoformat(timespec="seconds")


def money(value):
    return value // 100, value % 100


def get_db():
    connection = sqlite3.connect(DB_PATH, timeout=10)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    return connection


@contextmanager
def db_session():
    connection = get_db()
    try:
        with connection:
            yield connection
    finally:
        connection.close()


@contextmanager
def read_db():
    connection = get_db()
    try:
        yield connection
    finally:
        connection.close()


def json_rows(rows):
    return [dict(row) for row in rows]


def init_db():
    DATA.mkdir(parents=True, exist_ok=True)
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    with db_session() as db:
        db.executescript("""
            CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS employees (
                id INTEGER PRIMARY KEY,
                name TEXT NOT NULL,
                code TEXT NOT NULL UNIQUE,
                role TEXT NOT NULL,
                rate INTEGER NOT NULL,
                preference TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS availability (
                id INTEGER PRIMARY KEY,
                employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
                work_date TEXT NOT NULL,
                slot INTEGER NOT NULL CHECK(slot BETWEEN 0 AND 5),
                UNIQUE(employee_id, work_date, slot)
            );
            CREATE TABLE IF NOT EXISTS shifts (
                id INTEGER PRIMARY KEY,
                work_date TEXT NOT NULL,
                slot INTEGER NOT NULL,
                role TEXT NOT NULL,
                employee_id INTEGER REFERENCES employees(id),
                status TEXT NOT NULL DEFAULT 'assigned',
                revision INTEGER NOT NULL DEFAULT 1,
                UNIQUE(work_date, slot, role)
            );
            CREATE TABLE IF NOT EXISTS training (
                employee_id INTEGER NOT NULL,
                course TEXT NOT NULL,
                completed_at TEXT NOT NULL,
                UNIQUE(employee_id, course)
            );
            CREATE TABLE IF NOT EXISTS attendance (
                id INTEGER PRIMARY KEY,
                employee_id INTEGER NOT NULL REFERENCES employees(id),
                shift_id INTEGER REFERENCES shifts(id),
                check_in TEXT NOT NULL,
                check_out TEXT,
                seconds INTEGER,
                pay_cents INTEGER,
                idempotency TEXT NOT NULL,
                created_at TEXT NOT NULL,
                UNIQUE(employee_id, idempotency),
                UNIQUE(shift_id, check_out)
            );
            CREATE TABLE IF NOT EXISTS audit_log (
                id INTEGER PRIMARY KEY,
                action TEXT NOT NULL,
                detail TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
        """)
        if db.execute("SELECT COUNT(*) FROM employees").fetchone()[0] == 0:
            preferences = ["专注连续操作", "短时灵活协作", "安静环境友好", "清晰步骤支持"]
            db.executemany(
                "INSERT INTO employees VALUES (?, ?, ?, ?, ?, ?)",
                [(index, name, f"F{index:02d}", list(_RATES)[(index - 1) % 3], list(_RATES.values())[(index - 1) % 3] * 100, preferences[(index - 1) % 4]) for index, name in enumerate(EMPLOYEE_NAMES, 1)],
            )
            today = utc_now().astimezone().date()
            start = today - dt.timedelta(days=today.weekday())
            for day in range(7):
                date = (start + dt.timedelta(days=day)).isoformat()
                for employee_id in range(1, 21):
                    allowed = {(employee_id + day * 2) % 6, (employee_id + day * 2 + 2) % 6, (employee_id + day * 2 + 4) % 6}
                    if employee_id % 3 == 0:
                        allowed.add((employee_id + day + 1) % 6)
                    db.executemany(
                        "INSERT INTO availability(employee_id, work_date, slot) VALUES (?, ?, ?)",
                        [(employee_id, date, slot) for slot in allowed],
                    )
            db.execute("INSERT OR REPLACE INTO meta VALUES ('seed_date', ?)", (start.isoformat(),))
            db.execute("INSERT INTO audit_log VALUES (NULL, '初始化', '已生成20位完全虚构员工及本周可用时段', ?)", (iso(utc_now()),))


def current_week():
    with db_session() as db:
        row = db.execute("SELECT value FROM meta WHERE key='week_start'").fetchone()
        if row:
            return row[0]
        return db.execute("SELECT value FROM meta WHERE key='seed_date'").fetchone()[0]


def log(db, action, detail):
    db.execute("INSERT INTO audit_log(action, detail, created_at) VALUES (?, ?, ?)", (action, detail, iso(utc_now())))


def employee_state(db, employee_id):
    row = db.execute("SELECT * FROM employees WHERE id=?", (employee_id,)).fetchone()
    return dict(row) if row else None


def shift_start(work_date, slot):
    hour = 8 + slot * 2
    local = dt.datetime.fromisoformat(work_date).astimezone()
    return local.replace(hour=hour, minute=0, second=0, microsecond=0).astimezone(UTC)


def overlap(a_start, a_end, b_start, b_end):
    return a_start < b_end and b_start < a_end


def validate_assignments(db, week_start):
    problems = []
    rows = db.execute("SELECT * FROM shifts WHERE work_date BETWEEN ? AND ?", (week_start, (dt.datetime.fromisoformat(week_start).date() + dt.timedelta(days=6)).isoformat())).fetchall()
    seen = {}
    for row in rows:
        if not row["employee_id"]:
            problems.append(f"空缺 {row['work_date']} 时段{row['slot']+1} {row['role']}")
            continue
        if not db.execute("SELECT 1 FROM availability WHERE employee_id=? AND work_date=? AND slot=?", (row["employee_id"], row["work_date"], row["slot"])).fetchone():
            problems.append(f"超出可用时段 员工{row['employee_id']} 班次{row['id']}")
        key = (row["employee_id"], row["work_date"], row["slot"])
        if key in seen:
            problems.append(f"员工冲突 员工{row['employee_id']} {row['work_date']} 时段{row['slot']+1}")
        seen[key] = row["id"]
    return problems


def schedule(db, week_start):
    dt.datetime.fromisoformat(week_start)
    employees = json_rows(db.execute("SELECT * FROM employees ORDER BY id"))
    availability = json_rows(db.execute("SELECT * FROM availability WHERE work_date BETWEEN ? AND ?", (week_start, (dt.datetime.fromisoformat(week_start).date() + dt.timedelta(days=6)).isoformat())))
    existing = json_rows(db.execute("SELECT * FROM shifts WHERE work_date BETWEEN ? AND ?", (week_start, (dt.datetime.fromisoformat(week_start).date() + dt.timedelta(days=6)).isoformat())))
    protected = {}
    for shift in existing:
        attendance = db.execute("SELECT 1 FROM attendance WHERE shift_id=?", (shift["id"],)).fetchone()
        if attendance or shift["status"] in ("working", "completed"):
            protected[(shift["work_date"], shift["slot"], shift["role"])] = shift
        else:
            db.execute("UPDATE shifts SET employee_id=NULL, status='assigned', revision=revision+1 WHERE id=?", (shift["id"],))
    counts = {employee["id"]: 0 for employee in employees}
    assignments = {}
    for key, shift in protected.items():
        if shift["employee_id"]:
            counts[shift["employee_id"]] += 1
        assignments[key] = shift["employee_id"]
    for day in range(7):
        work_date = (dt.datetime.fromisoformat(week_start).date() + dt.timedelta(days=day)).isoformat()
        available = {(row["employee_id"], row["slot"]) for row in availability if row["work_date"] == work_date}
        for slot_index in range(len(SLOTS)):
            daily_assigned = {assigned_id for (assigned_date, assigned_slot, _), assigned_id in assignments.items() if assigned_date == work_date and assigned_slot == slot_index and assigned_id}
            for role_name in _RATES:
                if (work_date, slot_index, role_name) in protected:
                    continue
                candidates = [employee for employee in employees if (employee["id"], slot_index) in available and employee["id"] not in daily_assigned]
                candidates.sort(key=lambda employee: (
                    counts[employee["id"]],
                    sum(1 for other_slot in range(len(SLOTS)) if (employee["id"], other_slot) in available),
                    0 if employee["role"] == role_name else 1,
                    (employee["id"] + day + slot_index) % len(employees),
                    employee["id"],
                ))
                employee = candidates[0] if candidates else None
                if employee:
                    counts[employee["id"]] += 1
                    daily_assigned.add(employee["id"])
                assignments[(work_date, slot_index, role_name)] = employee["id"] if employee else None
    for (shift_date, slot_index, role_name), employee_id in assignments.items():
        if (shift_date, slot_index, role_name) in protected:
            continue
        db.execute("INSERT INTO shifts(work_date, slot, role, employee_id) VALUES (?, ?, ?, ?) ON CONFLICT(work_date, slot, role) DO UPDATE SET employee_id=excluded.employee_id, status='assigned', revision=shifts.revision+1", (shift_date, slot_index, role_name, employee_id))
    final = db.execute("SELECT employee_id, COUNT(*) AS count FROM shifts WHERE work_date BETWEEN ? AND ? AND employee_id IS NOT NULL GROUP BY employee_id", (week_start, (dt.datetime.fromisoformat(week_start).date() + dt.timedelta(days=6)).isoformat())).fetchall()
    return {
        "assigned": sum(row["count"] for row in final),
        "gaps": len(assignments) - sum(row["count"] for row in final),
        "distribution": [row["count"] for row in final],
    }


def serialize_state(db):
    week_start = current_week()
    dates = [(dt.datetime.fromisoformat(week_start).date() + dt.timedelta(days=index)).isoformat() for index in range(7)]
    shifts = json_rows(db.execute("""
        SELECT shifts.*, employees.name, employees.code, employees.preference
        FROM shifts LEFT JOIN employees ON employees.id=shifts.employee_id
        WHERE work_date BETWEEN ? AND ? ORDER BY work_date, slot, role
    """, (dates[0], dates[-1])))
    availability = json_rows(db.execute("SELECT * FROM availability WHERE work_date BETWEEN ? AND ?", (dates[0], dates[-1])))
    records = json_rows(db.execute("""
        SELECT attendance.*, employees.name, employees.code, employees.rate
        FROM attendance JOIN employees ON employees.id=attendance.employee_id
        ORDER BY check_in DESC
    """))
    active = next((row for row in records if not row["check_out"]), None)
    return {
        "weekStart": week_start,
        "dates": dates,
        "slots": [{"index": index, "start": start, "end": end, "label": label} for index, (start, end, label) in enumerate(SLOTS)],
        "roles": [{"name": role_name, "referenceRate": _RATES[role_name], "short": ROLE_SHORT[role_name], "color": ROLE_COLOR[role_name]} for role_name in _RATES],
        "employees": json_rows(db.execute("SELECT * FROM employees ORDER BY id")),
        "availability": availability,
        "shifts": shifts,
        "training": json_rows(db.execute("SELECT * FROM training")),
        "courses": [{"id": id, "title": title, "description": description, "keywords": keywords, "lesson": lesson} for id, title, description, keywords, lesson in COURSES],
        "attendance": records,
        "active": active,
        "serverTime": iso(utc_now()),
        "localTimezone": dt.datetime.now().astimezone().tzname(),
    }


def check_in(db, data, now):
    try:
        employee_id = int(data.get("employee_id", 0))
        shift_id = int(data["shift_id"]) if data.get("shift_id") else None
    except (TypeError, ValueError):
        raise ValueError("请选择有效的员工和班次") from None
    token = str(data.get("token") or uuid.uuid4())
    if not employee_state(db, employee_id):
        raise ValueError("员工不存在")
    shift = db.execute("SELECT * FROM shifts WHERE id=?", (shift_id,)).fetchone() if shift_id else None
    if shift_id and not shift:
        raise ValueError("班次不存在")
    if not shift_id:
        shift = db.execute("SELECT * FROM shifts WHERE employee_id=? ORDER BY work_date, slot LIMIT 1", (employee_id,)).fetchone()
        if not shift:
            raise ValueError("当前没有可上岗的排班")
    if shift["employee_id"] != employee_id:
        raise ValueError("请选择分配给本人的班次")
    available = db.execute(
        "SELECT 1 FROM availability WHERE employee_id=? AND work_date=? AND slot=?",
        (employee_id, shift["work_date"], shift["slot"]),
    ).fetchone()
    if not available:
        raise ValueError("该班次已超出可用时段，请先重新排班")
    if shift["status"] == "completed" or db.execute("SELECT 1 FROM attendance WHERE shift_id=? AND check_out IS NOT NULL", (shift["id"],)).fetchone():
        raise ValueError("这个班次已经完成，请选择其他班次")
    active = db.execute("SELECT * FROM attendance WHERE employee_id=? AND check_out IS NULL", (employee_id,)).fetchone()
    if active:
        return {"ok": True, "duplicate": True, "message": "您已在上岗中，未重复计时", "attendanceId": active["id"]}
    if shift["status"] == "working" or db.execute("SELECT 1 FROM attendance WHERE shift_id=? AND check_out IS NULL", (shift["id"],)).fetchone():
        raise ValueError("这个班次已有进行中的计时")
    if db.execute("SELECT COUNT(*) FROM training WHERE employee_id=?", (employee_id,)).fetchone()[0] < 3:
        raise ValueError("请先完成三门培训与打卡")
    cursor = db.execute(
        "INSERT INTO attendance(employee_id, shift_id, check_in, idempotency, created_at) VALUES (?, ?, ?, ?, ?)",
        (employee_id, shift["id"], iso(now), token, iso(now)),
    )
    db.execute("UPDATE shifts SET status='working' WHERE id=?", (shift["id"],))
    log(db, "上岗", f"{employee_state(db, employee_id)['name']}开始班次#{shift['id']}")
    return {"ok": True, "duplicate": False, "message": "已上岗，计时开始", "attendanceId": cursor.lastrowid}


def check_out(db, data, now):
    try:
        employee_id = int(data.get("employee_id", 0))
    except (TypeError, ValueError):
        raise ValueError("请选择有效的员工") from None
    if not employee_state(db, employee_id):
        raise ValueError("员工不存在")
    active = db.execute("SELECT * FROM attendance WHERE employee_id=? AND check_out IS NULL", (employee_id,)).fetchone()
    if not active:
        return {"ok": True, "duplicate": True, "message": "当前已下岗，没有重复计时"}
    if data.get("shift_id") is not None and int(data["shift_id"]) != active["shift_id"]:
        raise ValueError("当前班次已变化，请刷新后核对计时")
    start = parse_time(active["check_in"])
    if now < start:
        raise ValueError("下岗时间不能早于上岗时间")
    seconds = round((now - start).total_seconds())
    cents = (employee_state(db, employee_id)["rate"] * seconds + 1800) // 3600
    db.execute(
        "UPDATE attendance SET check_out=?, seconds=?, pay_cents=? WHERE id=? AND check_out IS NULL",
        (iso(now), seconds, cents, active["id"]),
    )
    db.execute("UPDATE shifts SET status='completed' WHERE id=?", (active["shift_id"],))
    log(db, "下岗", f"{employee_state(db, employee_id)['name']}完成计时{seconds}秒，结算{cents}分")
    return {"ok": True, "duplicate": False, "message": f"已下岗，计时{seconds}秒，结算{money(cents)[0]}.{money(cents)[1]:02d}元", "seconds": seconds, "payCents": cents}


def change_availability(db, data):
    employee_id = int(data["employee_id"])
    work_date = data["work_date"]
    slot = int(data["slot"])
    dt.date.fromisoformat(work_date)
    if not 0 <= slot < len(SLOTS):
        raise ValueError("时段无效")
    if not employee_state(db, employee_id):
        raise ValueError("员工不存在")
    exists = db.execute("SELECT 1 FROM availability WHERE employee_id=? AND work_date=? AND slot=?", (employee_id, work_date, slot)).fetchone()
    protected_shift = db.execute("SELECT shifts.id FROM shifts JOIN attendance ON attendance.shift_id=shifts.id WHERE shifts.employee_id=? AND shifts.work_date=? AND shifts.slot=? AND attendance.check_out IS NULL", (employee_id, work_date, slot)).fetchone()
    if protected_shift:
        raise ValueError("该时段正在计时，请先结束上岗再修改可用时段")
    completed_shift = db.execute("SELECT shifts.id FROM shifts JOIN attendance ON attendance.shift_id=shifts.id WHERE shifts.employee_id=? AND shifts.work_date=? AND shifts.slot=? AND attendance.check_out IS NOT NULL", (employee_id, work_date, slot)).fetchone()
    if completed_shift:
        raise ValueError("该时段已完成上岗，历史时段不可取消")
    if exists:
        db.execute("DELETE FROM availability WHERE employee_id=? AND work_date=? AND slot=?", (employee_id, work_date, slot))
    else:
        db.execute("INSERT INTO availability VALUES (NULL, ?, ?, ?)", (employee_id, work_date, slot))
    log(db, "修改时段", f"{employee_state(db, employee_id)['name']} {work_date} 时段{slot+1} {'取消' if exists else '添加'}")
    return {"ok": True, "available": not exists}


class Handler(SimpleHTTPRequestHandler):
    server_version = "SAIG34/1.0"

    def log_message(self, format, *args):
        if self.server.verbose:
            super().log_message(format, *args)

    def send_json(self, payload, status=200):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def read_json(self):
        length = int(self.headers.get("Content-Length", 0))
        if length > 100_000:
            raise ValueError("请求内容过大")
        data = json.loads(self.rfile.read(length) or b"{}")
        if not isinstance(data, dict):
            raise ValueError("请求格式不正确")
        return data

    def do_GET(self):
        path = urlparse(self.path).path
        if path == "/api/state":
            with LOCK, read_db() as db:
                self.send_json(serialize_state(db))
            return
        if path == "/api/health":
            self.send_json({"ok": True, "service": "SAIG34", "version": "1.1", "pid": os.getpid(), "time": iso(utc_now())})
            return
        if path == "/api/export":
            with read_db() as db:
                records = json_rows(db.execute("SELECT attendance.*, employees.name, employees.code FROM attendance JOIN employees ON employees.id=attendance.employee_id WHERE seconds IS NOT NULL ORDER BY check_in"))
            import csv
            import io
            buffer = io.StringIO()
            writer = csv.writer(buffer)
            writer.writerow(["员工编号", "虚构员工", "上岗UTC", "下岗UTC", "计时秒数", "结算分"])
            for row in records:
                writer.writerow([row["code"], row["name"], row["check_in"], row["check_out"], row["seconds"], row["pay_cents"]])
            body = ("\ufeff" + buffer.getvalue()).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "text/csv; charset=utf-8")
            self.send_header("Content-Disposition", "attachment; filename=attendance-demo.csv")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        if path == "/":
            path = "/index.html"
        file_path = (STATIC / path.lstrip("/")).resolve()
        if not file_path.is_relative_to(STATIC.resolve()) or not file_path.is_file():
            self.send_error(HTTPStatus.NOT_FOUND)
            return
        body = file_path.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", mimetypes.guess_type(file_path.name)[0] or "application/octet-stream")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        path = urlparse(self.path).path
        if path == "/__preview_stop__":
            self.send_json({"ok": True})
            threading.Thread(target=self.server.shutdown, daemon=True).start()
            return
        try:
            data = self.read_json()
            with LOCK, db_session() as db:
                if path == "/api/schedule":
                    result = schedule(db, data.get("week_start") or current_week())
                    log(db, "自动排班", f"已排{result['assigned']}个岗位，空缺{result['gaps']}个")
                    self.send_json({"ok": True, **result})
                elif path == "/api/availability":
                    self.send_json(change_availability(db, data))
                elif path == "/api/training":
                    employee_id = int(data["employee_id"])
                    course = data["course"]
                    if not employee_state(db, employee_id):
                        raise ValueError("员工不存在")
                    if course not in {row[0] for row in COURSES}:
                        raise ValueError("课程不存在")
                    db.execute("INSERT OR IGNORE INTO training VALUES (?, ?, ?)", (employee_id, course, iso(utc_now())))
                    log(db, "培训打卡", f"{employee_state(db, employee_id)['name']}完成课程{course}")
                    self.send_json({"ok": True, "message": "培训打卡成功"})
                elif path == "/api/validate":
                    self.send_json({"ok": True, "problems": validate_assignments(db, current_week())})
                elif path == "/api/check-in":
                    self.send_json(check_in(db, data, utc_now()))
                elif path == "/api/check-out":
                    self.send_json(check_out(db, data, utc_now()))
                elif path == "/api/reset":
                    confirmation = data.get("confirmation")
                    if confirmation != "重置演示":
                        raise ValueError("请输入“重置演示”确认")
                    db.execute("DELETE FROM attendance")
                    db.execute("DELETE FROM training")
                    db.execute("DELETE FROM shifts")
                    db.execute("DELETE FROM audit_log")
                    result = schedule(db, current_week())
                    log(db, "重置演示", "培训与计时已清空，排班已重建")
                    self.send_json({"ok": True, **result})
                else:
                    self.send_json({"ok": False, "error": "接口不存在"}, 404)
        except (ValueError, KeyError, TypeError, json.JSONDecodeError) as error:
            self.send_json({"ok": False, "error": str(error) or "请求格式不正确"}, 400)
        except sqlite3.IntegrityError:
            self.send_json({"ok": True, "duplicate": True, "message": "请求已处理，未重复写入"})


def serve(port=5034, open_browser=False):
    init_db()
    with db_session() as db:
        if db.execute("SELECT COUNT(*) FROM shifts").fetchone()[0] == 0:
            schedule(db, current_week())
    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    server.verbose = False
    address = f"http://127.0.0.1:{port}"
    print(f"云端伙伴 · 助残机器人咖啡厅远程工作台")
    print(f"打开 {address}", flush=True)
    print("全部数据为虚构演示，仅保存在本机 SQLite。按 Ctrl+C 停止。")
    if open_browser:
        import webbrowser
        threading.Timer(0.2, lambda: webbrowser.open(address)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
