"""陶仙居的虚拟菜单、订单和后厨队列。金额一律使用整数分。"""
import json
import re
import sqlite3
import time
from contextlib import contextmanager
from pathlib import Path

GROUPS = ("面食", "小菜", "饮品")
FLAVORS = ("不辣", "微辣", "香辣")
STAGES = ("已收单", "制作中", "已出餐")
DISHES = (
    ("鱼籽炸酱面", "面食", "鱼籽、肉酱、黄瓜丝", "不辣", 1800, "roe"),
    ("红烧牛肉面", "面食", "牛腩、青菜、红汤", "微辣", 2200, "beef"),
    ("葱油拌面", "面食", "小葱、酱油、葱油", "不辣", 1200, "onion"),
    ("香辣鸡丝面", "面食", "鸡丝、花生、辣油", "香辣", 1600, "chicken"),
    ("五香卤蛋", "小菜", "鸡蛋、酱油、八角", "不辣", 300, "egg"),
    ("拍黄瓜", "小菜", "黄瓜、蒜末、香醋", "不辣", 600, "cucumber"),
    ("桂花酸梅汤", "饮品", "乌梅、山楂、桂花", "不辣", 500, "plum"),
    ("热豆浆", "饮品", "黄豆、水", "不辣", 400, "soy"),
)


class Problem(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


def integer(value, limit=2**31 - 1):
    if type(value) is not int or not 1 <= value <= limit:
        raise Problem("请核对编号、版本和份数。")
    return value


def fields(data, *names):
    if not isinstance(data, dict) or set(data) != set(names):
        raise Problem("信息不完整，请核对后再试。")


def menu_text(value, size):
    if not isinstance(value, str) or not 1 <= len(value.strip()) <= size:
        raise Problem(f"请填写 1 至 {size} 字的虚拟菜品信息。")
    if not re.fullmatch(r"[\u3400-\u9fffA-Za-z0-9 、，。·（）()+\- /]+", value.strip()):
        raise Problem("请使用中文、字母、数字和常用菜名标点。")
    if re.search(r"\d{6}|最|第一|顶级|绝对|国家级|功效|养生|治病|疗效|降糖|降压|减肥|美容|保健|治愈|补血|排毒", value):
        raise Problem("请只填虚拟菜名和食材，去掉联系方式、宣传或功效用语。")
    return value.strip()


def request_key(value):
    if not isinstance(value, str) or not re.fullmatch(r"[a-f0-9]{32}", value):
        raise Problem("点单凭据无效，请重新核对。")
    return value


def normalize_order(data):
    fields(data, "key", "mode", "items")
    key = request_key(data["key"])
    if data["mode"] not in ("堂食", "打包"):
        raise Problem("请选择堂食或打包。")
    items = data["items"]
    if not isinstance(items, list) or not 1 <= len(items) <= 30:
        raise Problem("一单可选 1 至 30 种餐品。")
    seen = set()
    for item in items:
        fields(item, "id", "version", "price", "qty")
        dish_id = integer(item["id"])
        integer(item["version"])
        integer(item["price"], 99999)
        integer(item["qty"], 20)
        if dish_id in seen:
            raise Problem("同一道菜请合并份数。")
        seen.add(dish_id)
    items = sorted(items, key=lambda item: item["id"])
    body = json.dumps([data["mode"], items], sort_keys=True, separators=(",", ":"))
    return key, items, body


def ticket(row):
    return {
        "id": row["id"], "mode": row["mode"], "stage": STAGES[row["stage"]],
        "created": row["created"], "items": json.loads(row["lines"]), "total": row["total"],
    }


class Store:
    def __init__(self, directory):
        directory = Path(directory)
        directory.mkdir(parents=True, exist_ok=True)
        self.path = directory / "taoxianju.sqlite3"
        with self.connect() as db:
            db.execute("PRAGMA journal_mode=WAL")
            db.executescript("""
                CREATE TABLE IF NOT EXISTS dishes (
                    id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE,
                    category TEXT NOT NULL, description TEXT NOT NULL,
                    flavor TEXT NOT NULL, price INTEGER NOT NULL CHECK(price BETWEEN 1 AND 99999),
                    art TEXT NOT NULL, sold INTEGER NOT NULL DEFAULT 0,
                    version INTEGER NOT NULL DEFAULT 1
                );
                CREATE TABLE IF NOT EXISTS orders (
                    id INTEGER PRIMARY KEY AUTOINCREMENT, request_key TEXT UNIQUE NOT NULL,
                    payload TEXT NOT NULL, mode TEXT NOT NULL, created INTEGER NOT NULL,
                    lines TEXT NOT NULL, total INTEGER NOT NULL CHECK(total > 0),
                    stage INTEGER NOT NULL DEFAULT 0 CHECK(stage IN (0,1,2))
                );
                CREATE INDEX IF NOT EXISTS orders_stage ON orders(stage, id);
            """)
            db.execute("BEGIN IMMEDIATE")
            if not db.execute("SELECT 1 FROM dishes LIMIT 1").fetchone():
                db.executemany(
                    "INSERT INTO dishes(name,category,description,flavor,price,art) VALUES(?,?,?,?,?,?)",
                    DISHES,
                )

    @contextmanager
    def connect(self, write=False):
        db = sqlite3.connect(self.path, timeout=8, isolation_level=None)
        db.row_factory = sqlite3.Row
        try:
            if write:
                db.execute("BEGIN IMMEDIATE")
            yield db
            db.commit()
        except Exception:
            db.rollback()
            raise
        finally:
            db.close()

    def menu(self):
        with self.connect() as db:
            dishes = [dict(row) for row in db.execute("SELECT * FROM dishes ORDER BY id")]
            return {"dishes": dishes}

    def edit(self, data):
        fields(data, "id", "version", "name", "category", "description", "flavor", "price", "sold")
        name = menu_text(data["name"], 14)
        description = menu_text(data["description"], 36)
        category = data["category"]
        if category not in GROUPS or data["flavor"] not in FLAVORS or type(data["sold"]) is not bool:
            raise Problem("请核对分类、辣度和供应状态。")
        args = (name, category, description, data["flavor"], integer(data["price"], 99999), data["sold"])
        with self.connect(write=True) as db:
            if data["id"] is None:
                if data["version"] is not None:
                    raise Problem("新增菜品请重新打开表单。")
                art = {"面食": "onion", "小菜": "cucumber", "饮品": "soy"}[category]
                try:
                    row = db.execute("""
                        INSERT INTO dishes(name,category,description,flavor,price,sold,art)
                        VALUES(?,?,?,?,?,?,?) RETURNING *
                    """, (*args, art)).fetchone()
                except sqlite3.IntegrityError:
                    raise Problem("菜名已存在，请换一个名称。", 409) from None
            else:
                dish_id = integer(data["id"])
                version = integer(data["version"])
                try:
                    row = db.execute("""
                        UPDATE dishes SET name=?,category=?,description=?,flavor=?,price=?,
                            sold=?, version=version+1
                        WHERE id=? AND version=? RETURNING *
                    """, (*args, dish_id, version)).fetchone()
                except sqlite3.IntegrityError:
                    raise Problem("菜名已存在，请换一个名称。", 409) from None
                if not row:
                    raise Problem("菜品已在别处修改，请关闭编辑框后重新核对。", 409)
            return dict(row)

    def place_order(self, data):
        key, items, payload = normalize_order(data)
        # 先取得写锁。重试先查原单，再验当前菜单，避免改价后丢失已成功的回执。
        with self.connect(write=True) as db:
            saved = db.execute("SELECT * FROM orders WHERE request_key=?", (key,)).fetchone()
            if saved:
                if saved["payload"] != payload:
                    raise Problem("此凭据已用于另一份订单，请先查看原单。", 409)
                return ticket(saved)
            lines = []
            total = 0
            for item in items:
                dish = db.execute("SELECT * FROM dishes WHERE id=?", (item["id"],)).fetchone()
                if not dish or dish["sold"]:
                    raise Problem("有菜品已售罄，请移除后再下单。", 409)
                if (dish["version"], dish["price"]) != (item["version"], item["price"]):
                    raise Problem("菜单已更新，请核对菜名和新价后再下单。", 409)
                lines.append({"id": dish["id"], "name": dish["name"], "price": dish["price"],
                              "qty": item["qty"], "version": dish["version"]})
                total += dish["price"] * item["qty"]
            row = db.execute("""
                INSERT INTO orders(request_key,payload,mode,created,lines,total)
                VALUES (?,?,?,?,?,?) RETURNING *
            """, (key, payload, data["mode"], int(time.time() * 1000),
                  json.dumps(lines, ensure_ascii=False), total)).fetchone()
            return ticket(row)

    def receipt(self, data):
        fields(data, "key")
        with self.connect() as db:
            row = db.execute("SELECT * FROM orders WHERE request_key=?", (request_key(data["key"]),)).fetchone()
            if not row:
                raise Problem("尚未找到这张小票。", 404)
            return ticket(row)

    def board(self):
        with self.connect() as db:
            rows = db.execute("""
                SELECT * FROM orders
                WHERE stage < 2 OR id IN (SELECT id FROM orders WHERE stage=2 ORDER BY id DESC LIMIT 20)
                ORDER BY id DESC
            """)
            return {"orders": [ticket(row) for row in rows]}

    def advance(self, data):
        fields(data, "id", "stage")
        if data["stage"] not in STAGES[:2]:
            raise Problem("请选择有效的后厨步骤。")
        with self.connect(write=True) as db:
            row = db.execute(
                "UPDATE orders SET stage=stage+1 WHERE id=? AND stage=? RETURNING *",
                (integer(data["id"]), STAGES.index(data["stage"])),
            ).fetchone()
            if not row:
                raise Problem("这张单的状态已改变，请看最新进度。", 409)
            return ticket(row)
