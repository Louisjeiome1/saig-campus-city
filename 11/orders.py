"""虚拟校园。所有时间都是任务所在的模拟日，价格只表示跑腿积分。"""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone, timedelta
from decimal import Decimal
import json
import re
import secrets
import unicodedata

CAMPUS = {
    "东苑一栋": (2, 1), "东苑二栋": (3, 2), "竹园三栋": (5, 1),
    "桂园四栋": (6, 2), "南苑五栋": (5, 5), "西苑六栋": (1, 4),
    "图书馆": (3, 3), "体育馆": (2, 5), "教学楼": (4, 2), "校门": (0, 3)
}
NAMES = "阿澈 木子 星遥 安安 海盐 陆陆 雨竹 冬青 夏沫 棠棠 栗子 乐川 芋圆 乔北 小树 艾米 轻舟 白露 小满 石青 山茶 飞鱼 小朵 阿森".split()
WINDOWS = [("10:30","13:10"), ("11:10","13:50"), ("16:30","19:40"),
           ("09:00","18:30"), ("07:00","11:30"), ("11:00","20:00")]
MOODS = ("热心", "细致", "爽快", "安静")
STARTS = ("我正好顺路，问问主人愿不愿意跑一趟。", "时间和楼下的交接点都合适，等主人确认。", "这趟能赶上！等主人点头。", "条件合适，已请主人看一眼。")
PEOPLE = []
for i, name in enumerate(NAMES):
    start, end = WINDOWS[(i + i // 6) % 6]
    PEOPLE.append(dict(id=f"P{i+1:02}", name=name, block=list(CAMPUS)[i % 6],
                       mood=MOODS[i % 4], start=start, end=end, minimum=[2,3,4,5,6,1][(i+i//6)%6],
                       line=STARTS[i%4]))
PEOPLE_BY_ID = {p["id"]:p for p in PEOPLE}
PHASES = {"asking":"等待接单", "offered":"确认约定", "enroute":"正在带饭",
          "arrived":"等待交接", "rating":"双方互评", "done":"已完成", "cancelled":"已撤回"}
OWNER = "P00"
DIGITS = "零一二三四五六七八九"
MEAL = re.compile(r"[\u3400-\u9fffA-Za-z0-9、＋+（）()·， ,\-]{1,32}")


def number(value):
    value = value.replace("两", "二").replace("〇", "零")
    if value.isdecimal():
        return int(value)
    if value.count("十") == 1:
        left, right = value.split("十")
        return (DIGITS.index(left) if left else 1) * 10 + (DIGITS.index(right) if right else 0)
    return int("".join(str(DIGITS.index(ch)) for ch in value))


def clock(value):
    if not isinstance(value, str) or not re.fullmatch(r"(?:[01]\d|2[0-3]):[0-5]\d",value):
        raise ValueError("请补充有效的送达时间。")
    return int(value[:2])*60 + int(value[-2:])


def parse(sentence):
    if not isinstance(sentence, str) or not 1 <= len(sentence.strip()) <= 160:
        raise ValueError("用一句话告诉我想吃什么，最多 160 个字。")
    text = unicodedata.normalize("NFKC", sentence).strip()
    digits = r"[0-9零〇一二两三四五六七八九十]+"
    time = re.search(rf"(上午|中午|下午|傍晚|晚上|早上)?\s*({digits})\s*[:点时]\s*(半|一刻|三刻|{digits})?分?", text)
    due = ""
    if time:
        part, hour, minute = time.groups()
        h = number(hour)
        if (part in {"下午","傍晚","晚上"} and h < 12) or (part == "中午" and h < 4):
            h += 12
        quarters = {None:0, "半":30,"一刻":15,"三刻":45}
        m = quarters[minute] if minute in quarters else number(minute)
        if 0 <= h < 24 and 0 <= m < 60:
            due = f"{h:02}:{m:02}"
    fee = re.search(rf"(?<![.\d\-])({digits}(?:\.\d+)?)\s*(?:个?积分|块钱?|元|跑腿分)",text)
    price = ""
    if fee:
        raw = fee[1]
        price = raw if raw.isascii() else str(number(raw))
    if not fee:
        extra = re.search(rf"(?:跑腿费|酬谢|给你|积分)\s*({digits}(?:\.\d+)?)",text)
        if extra:
            fee = extra
            price = extra[1] if extra[1].isascii() else str(number(extra[1]))
    place = next((name for name in CAMPUS if name in text), "")
    if not place:
        for i, name in enumerate(CAMPUS, 1):
            if i <= 6 and re.search(rf"(?<!\d)(?:{i}|{DIGITS[i]})号?[楼栋]",text):
                place = name
                break
    # Remove matched terms only from the private draft, never forward the raw request.
    words = text
    for match in sorted([item for item in (time,fee) if item], key=lambda x:x.start(), reverse=True):
        words = words[:match.start()] + "，" + words[match.end():]
    if place:
        words = words.replace(place, "，")
    words = re.sub(r"(?:[东西南]苑|竹园|桂园)?[一二三四五六1-6]号?[栋楼](?:楼下|门口)?", "，", words)
    meal = ""
    pieces = re.split(r"[,，。!！?？;；]|送到|带到|拿到|送至|跑腿费|酬谢|愿意[给付]|[给付]你",words)
    for part in sorted(pieces, key=lambda p: not bool(re.search("饭|面|粉|粥|饺|饼|包子|餐|汉堡|奶茶|三明治|米线|馄饨",p))):
        value = re.sub(r"^.*?(?:帮我带|帮忙带|顺路带|带回|带来|想吃|想要|买|带|来)(?:一下|一份|份|一碗|碗|个|一杯)?","",part.strip())
        value = re.sub(r"^(?:麻烦|帮忙|我|请|一份|一碗|份|带)+|(?:谢谢|可以吗|吗|吧|就行|在|到|于|请|前|给我|送)$","",value).strip()
        if value and not re.search("楼|栋|苑|门口|馆|交接|送达|下午|中午|早上|今天|明天|之前|愿意|酬|跑腿|给|付|谢谢",value) and MEAL.fullmatch(value):
            if len(value)>1 or value in ("饭","面","粉","粥"):
                meal = value
                break
    return dict(meal=meal, dest=place, due=due, price=price)


def terms(raw):
    meal = raw.get("meal","").strip()
    if not MEAL.fullmatch(meal) or re.search(r"\d{5}|[一二三四五六七八九零]{5}|电话|微信|手机|宿舍|房号|课表|寝室",meal):
        raise ValueError("只填写餐品和口味，最多 32 字，别填写联系方式。")
    if raw.get("dest") not in CAMPUS:
        raise ValueError("请选择一个校内公共交接点。")
    clock(raw.get("due"))
    fee = str(raw.get("price","")).strip()
    if not re.fullmatch(r"\d{1,2}(?:\.\d{1,2})?",fee) or not 0 < Decimal(fee) <= 50:
        raise ValueError("跑腿费应在 0.01 到 50 积分之间，最多两位小数。")
    return dict(meal=meal, dest=raw["dest"], due=raw["due"], price=f"{Decimal(fee):.2f}")


def evaluate(person, task):
    x,y = CAMPUS[person["block"]]
    dx,dy = CAMPUS[task["dest"]]
    metres = 120 * (abs(dx-x)+abs(dy-y)+1)
    reason = ""
    if not clock(person["start"]) + 5 + metres//70 <= clock(task["due"]) <= clock(person["end"]):
        reason = "空闲时间赶不上这次交接，先不打扰主人了。"
    elif Decimal(task["price"]) < person["minimum"]:
        reason = f"主人设置了至少 {person['minimum']} 积分，这次先跳过。"
    return dict(agent=person["id"], metres=metres, reply=reason or person["line"],
                status="skip" if reason else "pending")


def emit(task, source, target, kind, text, **meta):
    seq = len(task["events"])+1
    task["events"].append({"protocol":"fin/1.0", "id":f"{task['id']}-{seq:03}",
        "task":task["id"], "seq":seq, "at":datetime.now(timezone(timedelta(hours=8))).isoformat(timespec="seconds"),
        "from":source, "to":target, "type":kind, "text":text, "data":meta})


def invite(task):
    asked = {c["agent"] for c in task["contacts"]}
    remaining = [person for person in PEOPLE if person["id"] not in asked]
    if not remaining:
        raise ValueError("这轮已问完，可以撤回后换个时间或调整积分。")
    task["round"] += 1
    # Routing uses the campus grid only. Each invited agent checks its own policy.
    def distance(person):
        x,y = CAMPUS[person["block"]]
        dx,dy = CAMPUS[task["terms"]["dest"]]
        return abs(dx-x)+abs(dy-y)
    group = sorted(remaining, key=distance)[:3]
    for person in group:
        emit(task, OWNER, person["id"], "request", f"方便帮忙带一份{task['terms']['meal']}吗？",
             terms=task["terms"], round=task["round"])
    with ThreadPoolExecutor(max_workers=3) as workers:
        for contact in workers.map(lambda p:evaluate(p,task["terms"]),group):
            contact["round"] = task["round"]
            task["contacts"].append(contact)
            emit(task, contact["agent"], OWNER, "decline" if contact["status"]=="skip" else "eligible",
                 contact["reply"], metres=contact["metres"])


def check(flag, message="这一步需要主人亲自确认。"):
    if not flag:
        raise ValueError(message)


def change(task, action, body):
    phase = task["phase"]
    agent = body.get("actor")
    partner = task.get("partner")
    candidates = [c for c in task["contacts"] if c["status"]=="pending"]
    if action=="cancel" and phase in {"asking","offered"}:
        check(agent==OWNER and body.get("confirm") is True)
        task["phase"]="cancelled"
        emit(task, OWNER, "*", "cancel", "这次先撤回，辛苦大家了。")
    elif phase=="asking" and action=="more":
        check(agent==OWNER and body.get("confirm") is True)
        check(not candidates,"请先等本轮主人答复。")
        invite(task)
    elif phase=="asking" and action in {"offer","pass"}:
        contact = next((c for c in candidates if c["agent"]==agent),None)
        check(contact is not None,"只有本轮受邀且通过偏好筛选的主人可以答复。")
        name = PEOPLE_BY_ID[agent]["name"]
        if action=="pass":
            contact["status"]="pass"
            emit(task,agent,OWNER,"decline", f"{name}这次不太方便，祝你早点找到人。")
        else:
            check(body.get("confirm") is True)
            offer = terms({**body["terms"],"meal":task["terms"]["meal"]})
            check(offer["dest"]==task["terms"]["dest"],"交接点改变需要重新发单。")
            check(clock(offer["due"])<=clock(task["terms"]["due"]),"请在约定期限内送到。")
            gate = evaluate(PEOPLE_BY_ID[agent],offer)
            check(gate["status"]=="pending",gate["reply"])
            contact["status"]="offered"
            task.update(phase="offered", partner=agent, offer=offer)
            emit(task, agent, OWNER, "offer", f"{name}愿意帮忙，{offer['due']} 到{offer['dest']}门口，跑腿费 {offer['price']} 积分。你看行吗？",
                 terms=offer, approved=True)
    elif phase=="offered" and action in {"accept","reject"}:
        check(agent==OWNER)
        contact = next(c for c in task["contacts"] if c["agent"]==partner)
        if action=="reject":
            contact["status"]="rejected"
            task.update(phase="asking", partner=None, offer=None)
            emit(task, OWNER, partner, "reject", "这次时间或费用不合适，谢谢你。")
        else:
            check(body.get("confirm") is True and body.get("terms")==task["offer"],"请重新核对当前约定。")
            task["phase"]="enroute"
            contact["status"]="accepted"
            for other in candidates:
                other["status"]="closed"
                emit(task, OWNER, other["agent"], "close", "已经有人接单，谢谢你！")
            emit(task, OWNER, partner, "accept", "时间、见面地点和积分都确认了，麻烦你啦。",terms=task["offer"], approved=True)
    elif phase=="enroute" and action=="arrive":
        check(agent==partner and body.get("confirm") is True)
        task["phase"]="arrived"
        emit(task, partner, OWNER, "arrive", f"我到{task['offer']['dest']}门口啦，见面时记得核对一下餐品。")
    elif phase=="arrived" and action=="receive":
        check(agent==OWNER and body.get("confirm") is True)
        task["phase"]="rating"
        task["paid"] = task["offer"]["price"]
        emit(task, OWNER, partner, "receive", f"餐品收到啦，谢谢！已记 {task['paid']} 虚拟积分。",price=task["paid"], approved=True)
    elif phase=="rating" and action=="rate":
        check(agent in {OWNER,partner} and agent not in task["ratings"],"本单每人只能评价一次。")
        stars = body.get("stars")
        check(type(stars) is int and 1<=stars<=5, "请选择一到五星。")
        task["ratings"][agent] = stars
        emit(task,agent,partner if agent==OWNER else OWNER,"rate", f"已提交 {stars} 星评价。",stars=stars)
        if len(task["ratings"])==2:
            task["phase"]="done"
    else:
        raise ValueError("当前状态无法执行这一步，请刷新进度。")
    task["version"] += 1


def api(action, body, db, session):
    if action=="parse":
        return parse(body.get("text"))
    db.execute("CREATE TABLE IF NOT EXISTS tasks(owner TEXT, id TEXT PRIMARY KEY, payload TEXT)")
    tid = body.get("id")
    task = None
    if action=="send":
        check(body.get("confirm") is True and body.get("actor")==OWNER)
        tid = body["id"]
        check(isinstance(tid,str) and re.fullmatch("[a-f0-9]{24}",tid),"请重新确认任务卡。")
        agreement = terms(body["terms"])
        prior = db.execute("SELECT payload FROM tasks WHERE id=? AND owner=?",(tid,session)).fetchone()
        if prior:
            task = json.loads(prior[0])
            check(task["terms"]==agreement,"同一个任务不能用两套约定发出。")
        else:
            task = dict(id=tid, version=1, phase="asking", terms=agreement,
                        contacts=[], events=[], round=0, paid="0.00", ratings={})
            emit(task, OWNER, OWNER, "consent", "小禾同意发送任务卡。只告诉受邀同学公共地点、时间、餐品和积分。", terms=agreement,approved=True)
            invite(task)
            db.execute("INSERT INTO tasks VALUES(?,?,?)",(session,tid,json.dumps(task,ensure_ascii=False)))
    elif tid:
        row = db.execute("SELECT payload FROM tasks WHERE owner=? AND id=?",(session,tid)).fetchone()
        check(row is not None,"请在发单时使用的浏览器里打开。")
        task = json.loads(row[0])
        if action!="state":
            check(task["version"]==body.get("version"),"进度刚有更新，请刷新后核对。")
            change(task,action,body)
            db.execute("UPDATE tasks SET payload=? WHERE owner=? AND id=?",(json.dumps(task,ensure_ascii=False),session,tid))
    elif action!="state":
        raise ValueError("请先选择任务。")
    history = []
    for key, raw in db.execute("SELECT id,payload FROM tasks WHERE owner=? ORDER BY rowid DESC",(session,)):
        record = json.loads(raw)
        history.append(dict(id=key, meal=record["terms"]["meal"], phase=PHASES[record["phase"]]))
        if not tid and not body.get("new") and task is None:
            task = record
    return dict(task=task, history=history, people=PEOPLE, phases=PHASES, points=list(CAMPUS),
                nonce=secrets.token_hex(12))
