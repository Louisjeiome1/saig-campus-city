"""豚豚接力。所有位置、时间和应答均属于虚拟校园。"""
from copy import deepcopy
from datetime import datetime
from math import ceil, hypot
import re


SITES = {
    "拾光食堂": [940, 350],
    "风铃驿站": [370, 450],
    "云帆图书馆": [1300, 190],
    "星海操场": [1660, 460],
    "青禾学舍": [525, 165],
    "湖畔广场": [1210, 555],
}
TYPES = ["帮忙带饭", "代取快递", "物品借用", "学习互助", "活动协助", "其他互助"]
MODES = ["按条件应答", "愿意接单", "婉拒", "未应答"]
WEIGHTS = ("distance", "free", "will", "credit")
DEFAULT_RULES = {"distance": 35, "free": 25, "will": 25, "credit": 15,
                 "batch": 3, "step": 350}


class Invalid(ValueError):
    pass


def initial_pool():
    # 代号、校园平面坐标（米）、当日空闲、意愿、信用、偏好类别、模拟策略
    rows = [
        ("小浪", 820, 224, "11:00", "13:30", 88, 96, 0, 2),
        ("泡泡", 1112, 272, "10:30", "14:00", 84, 94, 0, 3),
        ("青团", 958, 536, "11:20", "13:00", 90, 91, 3, 2),
        ("星野", 652, 410, "09:00", "16:30", 85, 95, 1, 0),
        ("橘子", 1276, 420, "11:10", "18:00", 78, 89, 4, 1),
        ("水滴", 702, 605, "08:00", "14:00", 80, 92, 2, 0),
        ("阿蓝", 1370, 105, "08:00", "22:00", 91, 97, 3, 0),
        ("小满", 498, 244, "07:00", "12:30", 73, 86, 0, 2),
        ("海盐", 320, 535, "09:00", "20:00", 84, 94, 1, 0),
        ("云朵", 1560, 566, "08:00", "21:00", 83, 92, 4, 3),
        ("阿澈", 1740, 285, "13:00", "22:30", 93, 98, 4, 1),
        ("松果", 456, 92, "14:00", "21:00", 82, 90, 2, 0),
        ("星砂", 1194, 635, "07:00", "22:30", 76, 79, 5, 0),
        ("小帆", 210, 330, "07:00", "20:00", 89, 93, 1, 1),
        ("月牙", 1820, 610, "10:00", "21:30", 86, 68, 5, 0),
    ]
    return [dict(id=i, name=name, x=x, y=y, start=start, end=end, will=will,
                 credit=credit, prefer=TYPES[pref], mode=MODES[mode], online=True)
            for i, (name, x, y, start, end, will, credit, pref, mode)
            in enumerate(rows, 1)]


def examples():
    rows = [
        ("帮忙带一份午餐到自习区", 0, 0, "12:00", 20, 300, 75),
        ("顺路取一件小包裹", 1, 1, "09:30", 15, 250, 80),
        ("借一把雨伞去学舍", 2, 5, "16:20", 30, 200, 75),
        ("一起练习英语口语", 3, 2, "18:00", 45, 300, 85),
        ("帮忙布置社团活动场地", 4, 3, "14:00", 60, 250, 80),
        ("找个搭子一起晨读", 3, 4, "08:15", 35, 150, 85),
        ("帮忙取一份晚饭", 0, 0, "17:30", 25, 230, 80),
        ("借用一支黑色签字笔", 2, 4, "15:10", 10, 400, 70),
        ("一起整理借阅资料", 5, 2, "11:45", 30, 220, 90),
        ("协助清点运动会物资", 4, 3, "11:30", 40, 300, 75),
    ]
    return [dict(title=title, kind=TYPES[kind], site=list(SITES)[site],
                 start=start, duration=minutes, radius=radius, minimum=minimum)
            for title, kind, site, start, minutes, radius, minimum in rows]


def initial_settings():
    return {"pool": initial_pool(), "rules": DEFAULT_RULES.copy(), "draft": examples()[0],
            "cases": examples(), "report": None, "current": None}


def integer(obj, key, low, high, label):
    value = obj.get(key)
    if type(value) is not int or not low <= value <= high:
        raise Invalid(f"{label}需为 {low} 至 {high} 的整数")
    return value


def choice(obj, key, options, label):
    value = obj.get(key)
    if not isinstance(value, str) or value not in options:
        raise Invalid(f"请选择{label}")
    return value


def clock(obj, key):
    value = obj.get(key)
    if not isinstance(value, str) or not re.fullmatch(r"(?:[01][0-9]|2[0-3]):[0-5][0-9]", value):
        raise Invalid("请填写有效时间，格式为时和分")
    return value


def minutes(value):
    return int(value[:2]) * 60 + int(value[3:])


def demand_from(obj):
    title = obj.get("title")
    if not isinstance(title, str) or not 2 <= len(title.strip()) <= 40:
        raise Invalid("请用 2 至 40 个字描述虚拟求助")
    if re.search(r"[^\u4e00-\u9fffA-Za-z0-9 ，。！？、：；《》（）()!?,.+\-]|[0-9]{5}|"
                 r"(电话|微信|学号|手机号|邮箱|身份证|寝室号|联系方式|住址)", title) or \
            len(re.findall(r"[0-9]", title)) > 6:
        raise Invalid("仅填写虚拟事项，请去掉联系方式、学号、长数字或特殊符号")
    start = clock(obj, "start")
    duration = integer(obj, "duration", 1, 240, "持续分钟")
    if minutes(start) + duration > 1440:
        raise Invalid("请将任务安排在同一天内")
    return dict(title=title.strip(), kind=choice(obj, "kind", TYPES, "求助类型"),
                site=choice(obj, "site", SITES, "碰面地点"), start=start, duration=duration,
                radius=integer(obj, "radius", 50, 2200, "初始半径"),
                minimum=integer(obj, "minimum", 0, 100, "最低信用"))


def member_from(obj, pool):
    member_id = integer(obj, "id", 0, 9999, "豚豚编号")
    if member_id and not any(p["id"] == member_id for p in pool):
        raise Invalid("名册中找不到该豚豚")
    if not member_id:
        if len(pool) >= 50:
            raise Invalid("名册上限为 50 位虚拟豚豚")
        member_id = max(p["id"] for p in pool) + 1
    name = obj.get("name")
    if not isinstance(name, str) or not re.fullmatch(r"[\u4e00-\u9fff]{2,6}", name):
        raise Invalid("请填写 2 至 6 个汉字的虚拟代号")
    if any(p["id"] != member_id and p["name"] == name for p in pool):
        raise Invalid("虚拟代号已存在，请使用不同的代号")
    start, end = clock(obj, "start"), clock(obj, "end")
    if start >= end:
        raise Invalid("空闲结束时间须晚于开始时间")
    if type(obj.get("online")) is not bool:
        raise Invalid("请选择是否参与派单")
    return dict(id=member_id, name=name, online=obj["online"], start=start, end=end,
                x=integer(obj, "x", 0, 2000, "向东坐标"), y=integer(obj, "y", 0, 720, "向南坐标"),
                will=integer(obj, "will", 0, 100, "基础意愿"),
                credit=integer(obj, "credit", 0, 100, "信用"),
                prefer=choice(obj, "prefer", TYPES, "偏好类型"),
                mode=choice(obj, "mode", MODES, "应答策略"))


def rules_from(obj):
    rules = {key: integer(obj, key, 0, 100, "各项权重") for key in WEIGHTS}
    if not sum(rules.values()):
        raise Invalid("请给至少一个因素设置正权重")
    rules["batch"] = integer(obj, "batch", 1, 3, "每轮询问人数")
    rules["step"] = integer(obj, "step", 50, 1500, "每轮扩围米数")
    return rules


def rank_candidates(demand, pool, rules):
    x, y = SITES[demand["site"]]
    begin = minutes(demand["start"])
    finish = begin + demand["duration"]
    total = sum(rules[k] for k in WEIGHTS)
    rows = []
    for person in pool:
        distance = round(hypot(person["x"] - x, person["y"] - y))
        margin = min(begin - minutes(person["start"]), minutes(person["end"]) - finish)
        bonus = 10 if person["prefer"] == demand["kind"] and person["will"] else 0
        intent = min(100, person["will"] + bonus)
        reasons = []
        if not person["online"]:
            reasons.append("已暂停派单")
        if margin < 0:
            reasons.append(f"空闲 {person['start']}–{person['end']} 未覆盖全程")
        if not intent:
            reasons.append("意愿为 0")
        if person["credit"] < demand["minimum"]:
            reasons.append(f"信用 {person['credit']} 低于 {demand['minimum']}")
        values = {"distance": max(0, 1 - distance / 1500),
                  "free": 0.6 + 0.4 * min(30, max(0, margin)) / 30,
                  "will": intent / 100, "credit": person["credit"] / 100}
        parts = {key: round(values[key] * rules[key] * 100 / total, 2) for key in WEIGHTS}
        rows.append(dict(person, meters=distance, margin=margin, intent=intent,
                         parts=parts, score=round(sum(parts.values()), 2), reasons=reasons))
    return sorted(rows, key=lambda p: (bool(p["reasons"]), -p["score"], p["meters"],
                                       -p["credit"], p["id"]))


def plan_round(order):
    """跳过空半径，按实际询问批次计轮。同单已问者永久排除。"""
    history = order["rounds"]
    rules = order["rules"]
    asked = {reply["id"] for turn in history for reply in turn["replies"]}
    remaining = [p for p in order["ranking"] if not p["reasons"] and p["id"] not in asked]
    if not remaining:
        return None
    step = rules["step"]
    start = history[-1]["radius"] + step if history else order["demand"]["radius"]
    nearest = min(p["meters"] for p in remaining)
    skips = max(0, ceil((nearest - start) / step))
    radius = min(2200, start + skips * step)
    inside = [p["id"] for p in remaining if p["meters"] <= radius]
    return {"number": len(history) + 1, "radius": radius, "skips": skips,
            "available": len(inside),
            "replies": [{"id": i, "status": "待应答", "via": ""} for i in inside[:rules["batch"]]]}


def preview(demand, settings):
    order = {"demand": demand, "rules": settings["rules"].copy(), "rounds": [],
             "ranking": rank_candidates(demand, settings["pool"], settings["rules"]),
             "status": "预览", "winner": None}
    order["next"] = plan_round(order)
    return order


def ask(order):
    if order["status"] not in ("预览", "待扩围") or not order["next"]:
        raise Invalid("当前不能发起新一轮询问")
    turn = order["next"]
    order["rounds"].append(turn)
    order.update(status="询问中", next=None)


def start_order(demand, settings):
    order = preview(demand, settings)
    order["created"] = datetime.now().isoformat(timespec="seconds")
    if order["next"]:
        ask(order)
    else:
        order["status"] = "无人符合"
    return order


def pending_replies(order):
    return [r for r in order["rounds"][-1]["replies"] if r["status"] == "待应答"]


def close_pending(order):
    for reply in pending_replies(order):
        reply.update(status="已撤回", via="停止询问")


def record_reply(order, member_id, status, via):
    if order["status"] != "询问中":
        raise Invalid("本轮已结束，请查看最新记录")
    reply = next((r for r in pending_replies(order) if r["id"] == member_id), None)
    if not reply or status not in ("接单", "婉拒", "超时"):
        raise Invalid("只能为本轮待应答的豚豚登记一次有效答复")
    reply.update(status=status, via=via)
    if status == "接单":
        order.update(status="已接单", winner=member_id)
        close_pending(order)
    elif not pending_replies(order):
        order["next"] = plan_round(order)
        order["status"] = "待扩围" if order["next"] else "无人接单"


def simulate_round(order, timeout=False):
    if order["status"] != "询问中":
        raise Invalid("请先发起本轮询问")
    members = {p["id"]: p for p in order["ranking"]}
    for reply in pending_replies(order):
        p = members[reply["id"]]
        if timeout:
            answer, via = "超时", "手动模拟超时"
        elif p["mode"] == "按条件应答":
            accepts = p["intent"] >= 80 and p["margin"] >= 10 and p["meters"] <= 850
            answer, via = ("接单" if accepts else "婉拒"), p["mode"]
        else:
            answer = {"愿意接单": "接单", "婉拒": "婉拒", "未应答": "超时"}[p["mode"]]
            via = "预设应答"
        record_reply(order, p["id"], answer, via)
        if order["winner"]:
            break


def finish_simulation(order):
    while order["status"] in ("询问中", "待扩围"):
        if order["status"] == "待扩围":
            ask(order)
        simulate_round(order)


def summary(order):
    turns = order["rounds"]
    ids = [r["id"] for turn in turns for r in turn["replies"]]
    winner = next((p["name"] for p in order["ranking"] if p["id"] == order["winner"]), "")
    return {"id": order.get("id"), "demand": order["demand"], "status": order["status"],
            "count": len(turns), "peak": max((len(t["replies"]) for t in turns), default=0),
            "asked": len(ids), "duplicates": len(ids) - len(set(ids)), "winner": winner,
            "created": order["created"]}


def statistics(rows):
    wins = [r for r in rows if r["winner"]]
    total = sum(r["count"] for r in wins)
    peak = max((r["peak"] for r in rows), default=0)
    duplicates = sum(r["duplicates"] for r in rows)
    return {"total": len(rows), "wins": len(wins), "sum": total,
            "average": round(total / len(wins), 2) if wins else None,
            "within": sum(r["count"] <= 3 for r in wins),
            "peak": peak, "duplicates": duplicates,
            "passed": len(rows) == len(wins) == 10 and total <= 30 and peak <= 3 and not duplicates}


def run_cases(settings):
    orders = []
    for case in settings["cases"]:
        order = start_order(deepcopy(case), settings)
        finish_simulation(order)
        orders.append(order)
    rows = [summary(o) for o in orders]
    return {"orders": orders, "stats": statistics(rows), "rows": rows,
            "time": datetime.now().isoformat(timespec="seconds")}
