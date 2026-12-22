"""两只虚拟江豚的协商规则、发言与日记。每轮以落库的发言为事实来源。"""
from datetime import datetime, timedelta, timezone
from pathlib import Path
import re
import sqlite3
from contextlib import closing

WUHAN = timezone(timedelta(hours=8))
MOODS = {
    "sun": {"name": "元气派", "hello": "元气满格，今天也要把好消息带回来！",
            "sample": "包在我身上，冲呀！"},
    "rose": {"name": "温柔派", "hello": "有什么心愿，慢慢说给我听吧。",
             "sample": "别着急，我陪你呀。"},
    "jade": {"name": "理性派", "hello": "时间、地点、积分，我会逐项核对。",
             "sample": "收到，先核对细节。"},
}
FRIENDS = {
    "foam": {"name": "泡泡", "start": "12:15", "minimum": 3, "mood": "rose"},
    "wave": {"name": "小浪", "start": "11:30", "minimum": 1, "mood": "sun"},
    "leaf": {"name": "青团", "start": None, "minimum": 0, "mood": "jade"},
}
TASKS = {"lunch": "帮带午饭", "book": "帮还图书", "umbrella": "借一把伞"}
PLACES = ["梧桐广场", "图书馆门口", "食堂外廊", "体育馆入口"]
# 话术与业务条件分离。每个主题从开场、改约到回信都使用会话创建时的性格。
VOICES = {
    "sun": {
        "offer": "嗨，{you}！能来{job}吗？{terms}，一起冲呀！",
        "counter": "我得换个条件啦！{terms}，这样就能出发！",
        "revise": "再试个新方案吧！{terms}，这回怎么样？",
        "ready": "太棒啦！{terms}，我有空，等你点头！",
        "confirm": "好耶！主人点头啦，就按{terms}！",
        "agreed": "击掌！{terms}，约好啦！",
        "decline": "这次先收队啦！下回再一起冲！",
        "busy": "哎呀，那天我有课！这次帮不上啦。",
        "opening": "出发！我去找{you}商量{job}啦。",
        "agreed_end": "击掌成功！约定记好啦，等到时候再碰面！",
        "decline_end": "听你的，这回先收队。下次再出发！",
        "busy_end": "这次没约成，咱们下回再试！",
        "changed": "{you}想换个方案，得调整{what}！{again}",
        "matched": "好消息！{you}说这个安排没问题！{again}",
        "unavailable": "赶上{you}有课啦，这回扑了个空！",
        "again": "我又去问了一轮！",
        "waiting_end": "轮到你拍板啦，我在这儿等你！",
        "title": "和浪花一起出发",
    },
    "rose": {
        "offer": "{you}，方便{job}吗？想约在{terms}，有空再答复就好。",
        "counter": "原来的安排有点难呢。换成{terms}，你看可以吗？",
        "revise": "谢谢你愿意商量。再看看{terms}，方便吗？",
        "ready": "好呀，{terms}，我有空。你们慢慢决定。",
        "confirm": "主人也觉得合适呢。就约{terms}，谢谢你呀。",
        "agreed": "记好啦，{terms}。到时候见呀。",
        "decline": "谢谢你愿意帮忙，这回先不约啦。祝你今天顺心。",
        "busy": "真想帮上忙呀，可惜那天有课，这次得婉拒了。",
        "opening": "今天，我轻轻问了问{you}，能不能{job}。",
        "agreed_end": "谢谢彼此留出时间。约好了，到时候见呀。",
        "decline_end": "照你的意思，我道了谢，这次先不约啦。",
        "busy_end": "这回没能约上。没关系，慢慢来呀。",
        "changed": "{you}想换一下{what}。{again}",
        "matched": "{you}说这样安排就好，真贴心呀。{again}",
        "unavailable": "那天{you}有课，我就没有再打扰了。",
        "again": "我又轻声问了一回。",
        "waiting_end": "还在等你的心意，慢慢决定就好。",
        "title": "把心意写进晚风",
    },
    "jade": {
        "offer": "{you}，请核对互助请求。事项为{job}，方案为{terms}。是否可行？",
        "counter": "原方案未满足条件。可行方案为{terms}，请确认。",
        "revise": "调整提议为{terms}。请再次核对。",
        "ready": "条件相符。可按{terms}安排，待你方确认。",
        "confirm": "主人已同意。确认方案为{terms}。",
        "agreed": "已复核，双方达成约定。{terms}。",
        "decline": "主人决定结束本次协商。未达成约定。",
        "busy": "当日课程冲突，无法接下本次请求。",
        "opening": "本次为{job}，我已向{you}发起协商。",
        "agreed_end": "双方确认一致。约定已成立，互助待进行。",
        "decline_end": "按你的决定结束协商。未达成约定。",
        "busy_end": "本次未达成约定。",
        "changed": "{you}提出调整{what}。{again}",
        "matched": "{you}确认原方案可行。{again}",
        "unavailable": "{you}当天有课程冲突，无法参与。",
        "again": "我提交了第二份方案。",
        "waiting_end": "对方已回复。等待你的决定，约定尚未成立。",
        "title": "今天的协商手记",
    },
}
ACTION = {"offer": "我先提议", "counter": "对方改约", "revise": "我再提议",
          "ready": "对方可接", "confirm": "我方确认", "agreed": "双方约好",
          "decline": "我方婉拒", "busy": "对方有课"}
STATUS = {"counter": "待你决定", "ready": "待你决定", "agreed": "已约好",
          "busy": "对方婉拒", "decline": "我方婉拒"}
PENDING = ("counter", "ready")
MINE = ("offer", "revise", "confirm", "decline")


class Invalid(ValueError):
    pass


class Conflict(Invalid):
    pass


def check_terms(time, points):
    if not isinstance(time, str) or not re.fullmatch(r"(?:0[89]|1[0-9]|20):[0-5][0-9]", time) or time > "20:00":
        raise Invalid("请选择 08:00 到 20:00 之间的碰面时间。")
    if type(points) is not int or not 0 <= points <= 50:
        raise Invalid("请填写 0 到 50 之间的整数虚拟积分。")


def events_for(db, talk_id):
    rows = db.execute("SELECT * FROM events WHERE talk=? ORDER BY seq", (talk_id,))
    return [dict(row) for row in rows]


def speak(db, talk, action, at, time=None, points=None):
    friend = FRIENDS[talk["friend"]]
    mine = action in MINE
    voice = talk["mood"] if mine else friend["mood"]
    terms = f"{time}、{talk['place']}、{points} 积分" if time else ""
    message = VOICES[voice][action].format(you=friend["name"], job=TASKS[talk["task"]], terms=terms)
    number = db.execute("SELECT COUNT(*)+1 FROM events WHERE talk=?", (talk["id"],)).fetchone()[0]
    db.execute("INSERT INTO events VALUES (?,?,?,?,?,?,?,?)",
               (talk["id"], number, at.isoformat(timespec="seconds"), "me" if mine else "friend",
                action, time, points, message))


def negotiate(db, talk, action, time, points, at):
    """对方只能接受空闲时段和积分下限内的方案，保留主人确认这一步。"""
    check_terms(time, points)
    speak(db, talk, action, at, time, points)
    friend = FRIENDS[talk["friend"]]
    if friend["start"] is None:
        speak(db, talk, "busy", at)
        return
    available = max(time, friend["start"])
    minimum = max(points, friend["minimum"])
    reply = "ready" if (available, minimum) == (time, points) else "counter"
    speak(db, talk, reply, at, available, minimum)


def start(db, mood, task, place, friend, time, points, at, sample=False):
    if task not in TASKS or place not in PLACES or friend not in FRIENDS:
        raise Invalid("请使用列出的虚拟事项、地点和伙伴。")
    created = db.execute("INSERT INTO talks(mood,task,place,friend,sample) VALUES (?,?,?,?,?)",
                         (mood, task, place, friend, int(sample)))
    talk = db.execute("SELECT * FROM talks WHERE id=?", (created.lastrowid,)).fetchone()
    negotiate(db, talk, "offer", time, points, at)
    return talk["id"]


def decide(db, talk_id, choice, at, time=None, points=None):
    talk = db.execute("SELECT * FROM talks WHERE id=?", (talk_id,)).fetchone()
    history = events_for(db, talk_id)
    if not talk or not history or history[-1]["action"] not in PENDING:
        raise Conflict("这场协商已经结束，请查看日记。")
    last = history[-1]
    if choice == "revise":
        if len(history) > 2:
            raise Invalid("已经重新提议过一次，请确认或婉拒。")
        check_terms(time, points)
        if (time, points) == (last["time"], last["points"]):
            raise Invalid("这和对方的条件一样。请修改时间或积分，或直接确认。")
        negotiate(db, talk, "revise", time, points, at)
    elif choice == "decline":
        speak(db, talk, choice, at)
    elif choice == "confirm":
        for step in ("confirm", "agreed"):
            speak(db, talk, step, at, last["time"], last["points"])
    else:
        raise Invalid("请选择确认、再提议或婉拒。")


def describe_reply(history, voice, friend):
    offer, reply = history[:2]
    if reply["action"] == "busy":
        return voice["unavailable"].format(you=friend)
    changes = []
    if offer["time"] != reply["time"]:
        changes.append("时间")
    if offer["points"] != reply["points"]:
        changes.append("积分")
    again = voice["again"] if any(row["action"] == "revise" for row in history) else ""
    pattern = voice["changed" if changes else "matched"]
    return pattern.format(you=friend, what="和".join(changes), again=again)


def build_diary(db, talk):
    """只从已保存的发言提取日记。逐句保留发言人、先后顺序和当时的方案。"""
    history = events_for(db, talk["id"])
    for event in history:
        event["label"] = ACTION[event["action"]]
        if event["time"]:
            event["detail"] = f"{event['time']}  ·  {event['points']} 积分"
        elif event["action"] == "busy":
            event["detail"] = "课程冲突，无法接单"
        else:
            event["detail"] = "这次先不约了"
    final = history[-1]["action"]
    voice = VOICES[talk["mood"]]
    friend = FRIENDS[talk["friend"]]["name"]
    job = TASKS[talk["task"]]
    pending = final in PENDING
    return {**dict(talk), "events": history, "status": STATUS[final], "pending": pending,
            "date": history[0]["at"][:10], "job": job, "partner": friend,
            "title": voice["title"], "opening": voice["opening"].format(you=friend, job=job),
            "reply": describe_reply(history, voice, friend),
            "ending": voice["waiting_end" if pending else final + "_end"],
            "agreement": history[-1]["detail"] if final == "agreed" else None}


def seed(db):
    at = datetime(2026, 12, 16, 9, 25, tzinfo=WUHAN)
    start(db, "jade", "book", PLACES[1], "leaf", "16:20", 2, at, True)
    at = at.replace(day=17, hour=10, minute=38)
    two = start(db, "rose", "umbrella", PLACES[3], "wave", "15:40", 1, at, True)
    decide(db, two, "confirm", at + timedelta(minutes=1))
    at = at.replace(day=18, hour=11, minute=16)
    three = start(db, "sun", "lunch", PLACES[0], "foam", "12:00", 2, at, True)
    decide(db, three, "revise", at + timedelta(minutes=1), "12:20", 3)
    decide(db, three, "confirm", at + timedelta(minutes=2))


class Store:
    def __init__(self, folder):
        folder = Path(folder)
        folder.mkdir(parents=True, exist_ok=True)
        self.path = folder / "diary.sqlite3"
        with closing(self.connect()) as db, db:
            db.executescript("""
                CREATE TABLE IF NOT EXISTS settings (
                    id INTEGER PRIMARY KEY CHECK(id=1), mood TEXT NOT NULL, version INTEGER NOT NULL);
                CREATE TABLE IF NOT EXISTS talks (
                    id INTEGER PRIMARY KEY, mood TEXT NOT NULL, task TEXT NOT NULL,
                    place TEXT NOT NULL, friend TEXT NOT NULL, sample INTEGER NOT NULL);
                CREATE TABLE IF NOT EXISTS events (
                    talk INTEGER REFERENCES talks(id), seq INTEGER, at TEXT NOT NULL,
                    speaker TEXT NOT NULL, action TEXT NOT NULL, time TEXT, points INTEGER,
                    message TEXT NOT NULL, PRIMARY KEY(talk,seq));
            """)
            db.execute("BEGIN IMMEDIATE")
            if not db.execute("SELECT 1 FROM settings").fetchone():
                db.execute("INSERT INTO settings VALUES (1,'sun',0)")
                seed(db)

    def connect(self):
        db = sqlite3.connect(self.path, timeout=5)
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys=ON")
        return db

    def state(self):
        with closing(self.connect()) as db, db:
            db.execute("BEGIN")
            settings = dict(db.execute("SELECT mood,version FROM settings").fetchone())
            talks = [build_diary(db, row) for row in db.execute("SELECT * FROM talks ORDER BY id DESC")]
            return {**settings, "talks": talks, "moods": MOODS, "friends": FRIENDS,
                    "tasks": TASKS, "places": PLACES}

    def apply(self, data):
        if not isinstance(data, dict) or type(data.get("version")) is not int:
            raise Invalid("缺少操作版本，请刷新页面。")
        action = data.get("action")
        allowed = {
            "mood": {"mood"}, "start": {"task", "place", "friend", "time", "points"},
            "revise": {"id", "time", "points"}, "confirm": {"id"}, "decline": {"id"},
        }
        if not isinstance(action, str) or action not in allowed or set(data) != allowed[action] | {"version", "action"}:
            raise Invalid("请使用页面提供的选项。")
        if any(type(value) is not (int if key in ("id", "points", "version") else str)
               for key, value in data.items()):
            raise Invalid("请核对填写内容，积分须为整数。")
        at = datetime.now(WUHAN)
        with closing(self.connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            settings = db.execute("SELECT * FROM settings").fetchone()
            if data["version"] != settings["version"]:
                raise Conflict("另一个窗口更新了日记，已重新读取，请核对后再试。")
            talk_id = data.get("id")
            if action == "mood":
                if data["mood"] not in MOODS:
                    raise Invalid("请从三种性格中选择。")
                db.execute("UPDATE settings SET mood=?", (data["mood"],))
            elif action == "start":
                latest = db.execute("SELECT action FROM events ORDER BY talk DESC,seq DESC LIMIT 1").fetchone()
                if latest and latest["action"] in PENDING:
                    raise Conflict("请先完成正在进行的协商。")
                talk_id = start(db, settings["mood"], data["task"], data["place"], data["friend"],
                                data["time"], data["points"], at)
            else:
                if not 0 < talk_id < 2**63:
                    raise Invalid("日记编号无效。")
                decide(db, talk_id, action, at, data.get("time"), data.get("points"))
            db.execute("UPDATE settings SET version=version+1")
        return talk_id
