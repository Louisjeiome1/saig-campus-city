"""Scoped review inbox for simulated, local-only practice."""
import json
import re
import time
from pathlib import Path
from localweb import serve

ROOT = Path(__file__).resolve().parent
SEED = [row[0] for row in json.loads((ROOT / "历史回归.json").read_text(encoding="utf8"))[:50]]
CATEGORIES = ("好评","中评","差评")
TABLE = """
CREATE TABLE IF NOT EXISTS inbox(
 id INTEGER PRIMARY KEY, owner TEXT NOT NULL, text TEXT NOT NULL,
 category TEXT NOT NULL, safety INTEGER NOT NULL, published INTEGER NOT NULL,
 sent INTEGER DEFAULT 0, sent_at INTEGER, reply TEXT DEFAULT '', due INTEGER,
 version INTEGER DEFAULT 1, UNIQUE(owner,text))
"""


def next_notice(published,now):
    period = 300 if now-published < 1800 else 1800
    return published + ((now-published)//period+1)*period


def validate(text):
    if not isinstance(text,str) or not text.strip() or len(text)>400:
        raise ValueError("请核对文本长度。")
    compact=re.sub(r"[\W_]","",re.sub(r"(?:19|20)[0-9]{2}年","",text))
    if re.search(r"[0-9零一二三四五六七八九〇幺]{5}|改评|删评|返现|换好评|收件人|微信|手机号|住址|姓名|号码|身份证|订单号|门牌|(?:给|为|联系|我是|我叫|顾客|客户)[\u4e00-\u9fff]{2,3}(?:先生|女士|同学|补送|退款|补发|办理)",compact):
        raise ValueError("含疑似个人信息或不当引导。")
    return text.strip()


def add_reviews(db,session,rows,now,initial):
    if not isinstance(rows,list) or not 1<=len(rows)<=100 or not all(isinstance(r,dict) for r in rows):
        raise ValueError("请每批添加 1 至 100 条模拟评价。")
    if initial and [r["text"] for r in rows]!=SEED:
        raise ValueError("样例内容不一致。")
    added=0
    for i,row in enumerate(rows):
        category = row["category"]
        if category not in CATEGORIES or type(row["safety"]) is not bool:
            raise ValueError("请重新分类。")
        sent_time=now-10*i
        if row["safety"]:
            category="差评"
        cursor=db.execute("""INSERT OR IGNORE INTO inbox(owner,text,category,safety,published,due)
            VALUES(?,?,?,?,?,?)""",(session,validate(row["text"]),category,row["safety"],
                                    sent_time,now if category=="差评" else None))
        added+=cursor.rowcount
    return {"added":added}


def update(db,owner,key,body,now):
    row=db.execute("SELECT sent,safety,category FROM inbox WHERE id=? AND owner=?",(key,owner)).fetchone()
    if not row or row[0]:
        raise ValueError("记录已更新，请刷新。")
    if body.get("version")!=db.execute("SELECT version FROM inbox WHERE id=?",(key,)).fetchone()[0]:
        raise ValueError("其他窗口已修改本条评价，请刷新。")
    if body.get("confirmed") is True:
        reply=validate(body["reply"])
        if len(reply)>300 or row[1] and ("停止食用" not in reply or re.search("券|赠品|送您",reply)):
            raise ValueError("请核对字数和食安提示。")
        db.execute("""UPDATE inbox SET sent=1,sent_at=?,reply=?,due=NULL,version=version+1
            WHERE owner=? AND id=?""",(now,reply,owner,key))
    elif body.get("category") in CATEGORIES and not row[1]:
        category=body["category"]
        db.execute("UPDATE inbox SET category=?,due=?,version=version+1 WHERE owner=? AND id=?",
                   (category,now if category=="差评" else None,owner,key))
    else:
        raise ValueError("需要店主确认。")
    return {"ok":True}


def api(action,body,db,session):
    now=int(time.time())
    db.execute(TABLE)
    if action=="poll":
        entries=db.execute("""SELECT id,text,category,safety,published,sent,sent_at,reply,due,version FROM inbox
                              WHERE owner=? ORDER BY published DESC,id DESC""",(session,)).fetchall()
        if not entries:
            return {"seed":SEED}
        alerts=[]
        reviews=[]
        for key,text,category,safety,published,sent,sent_at,reply,due,version in entries:
            if due is not None and due<=now and body.get("visible") is True:
                alerts.append(key)
                db.execute("UPDATE inbox SET due=? WHERE id=?",(next_notice(published,now),key))
            reviews.append(dict(id=key,text=text,category=category,published=published,version=version,
                                sent=sent,sent_at=sent_at,reply=reply,platform="练习",recent=True))
        revision=[sum(r["version"] for r in reviews),len(reviews)]
        return dict(now=now,revision=revision,alerts=alerts,older_pending=[],
                    reviews=reviews if body.get("revision")!=revision else None)
    if action in {"init","import"}:
        return add_reviews(db,session,body["rows"],now,action=="init")
    if re.fullmatch("reviews/[0-9]+",action):
        return update(db,session,int(action.split("/")[1]),body,now)
    raise ValueError("未知操作。")


if __name__=="__main__":
    serve(api,18319,ROOT,160_000)
