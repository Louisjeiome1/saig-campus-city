"""Run the two-window Bagong House demonstration on this computer."""
import argparse
import json
import logging
import re
import secrets
import threading
import time
import webbrowser
from pathlib import Path

from flask import Flask, abort, jsonify, request
from werkzeug.serving import make_server

ROOT = Path(__file__).resolve().parent
app = Flask(__name__)
app.config.update(MAX_CONTENT_LENGTH=512, TRUSTED_HOSTS=["127.0.0.1", "localhost"])
logging.getLogger("werkzeug").setLevel(logging.ERROR)


def load_guide():
    data = json.loads((ROOT / "双语知识库-完整版.json").read_text(encoding="utf8"))
    entries = {}
    # Keep the original front-desk topic codes stable.
    codes = {
        "stay_luggage_storage": "luggage", "breakfast_hours": "breakfast",
        "facilities_extra_towels": "towels", "nearby_lihuangpi_road": "road",
        "transport_metro": "metro", "history_original_use": "use"
    }
    for row in data["entries"]:
        key = codes.get(row["id"], row["id"])
        if key in entries or (not row["sources"] and row["basis"] == "public_source"):
            raise ValueError(f"Check knowledge entry: {key}")
        entries[key] = dict(
            title=row["title"],
            answer=[row["answer_zh"].removeprefix("赛事演示须知｜"),
                    row["answer_en"].removeprefix("Sample guest policy. ")],
            aliases=row["aliases_zh"] + row["aliases_en"],
            refs=row["sources"],
            desk=bool(row["handoff_topic"]),
        )
    return {"entries": entries}


guide = load_guide()
desk_key = secrets.token_urlsafe(32)
lock = threading.Lock()
last_seen = float("-inf")
tickets = {}
responses = {
    "visit": ["请到一楼大堂前台，我们会当面为您核实。", "Please come to the front desk in the lobby so we can check this with you."],
    "bags": ["前台已确认还有寄存空位。请把行李带到一楼前台，当天 22:00 前取回。", "We have space for your bags. Please bring them to the front desk and collect them by 10 pm today."],
    "pack": ["前台已确认可以打包早餐。请在用餐当天早上 7 点到庭院餐厅领取。", "We can pack breakfast for you. Please pick it up at the Courtyard Restaurant at 7 am on the day you need it."],
    "towels": ["毛巾已备好，请到一楼前台领取。", "Your towels are ready for collection at the front desk in the lobby."],
    "decline": ["很抱歉，暂时无法安排。请到一楼前台，我们可以一起看看其他办法。", "I’m sorry we can’t arrange that at the moment. Please stop by the front desk and we’ll look at other options with you."]
}
special = {"luggage": "bags", "takeaway": "pack", "towels": "towels"}


@app.after_request
def headers(response):
    response.headers["Cache-Control"] = "no-store"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Content-Security-Policy"] = "default-src 'self'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'"
    return response


@app.get("/")
def home():
    return app.send_static_file("index.html")


@app.get("/desk")
def desk():
    return app.send_static_file("desk.html")


@app.get("/guide")
def content():
    return jsonify(guide)


def fields(*keys):
    data = request.get_json(silent=True)
    if type(data) is not dict or set(data) != set(keys) or any(type(v) is not str for v in data.values()):
        abort(400)
    return (data[k] for k in keys)


def expire(now):
    for key in list(tickets):
        if now - tickets[key]["created"] >= 3600:
            del tickets[key]


def receipt(ticket):
    return dict(id=ticket["id"], topic=ticket["topic"], state=ticket["state"],
                reply=responses.get(ticket["state"]))


@app.post("/request")
def guest():
    key, topic, lang = fields("key", "topic", "lang")
    if not re.fullmatch(r"[a-f0-9]{32}", key) or lang not in ("zh", "en"):
        abort(400)
    if topic not in guide["entries"] and topic != "help":
        abort(400)
    with lock:
        now = time.monotonic()
        expire(now)
        if key in tickets:
            item = tickets[key]
            if item["topic"] != topic:
                abort(409)
            return jsonify(receipt(item))
        if now - last_seen > 12:
            return jsonify(error="offline"), 503
        options = ([special[topic]] if topic in special else []) + ["visit", "decline"]
        item = dict(id=secrets.token_hex(5), topic=topic, lang=lang, created=now,
                    state="new", options=options)
        tickets[key] = item
        return jsonify(receipt(item))


@app.post("/status")
def status():
    key, = fields("key")
    with lock:
        now = time.monotonic()
        expire(now)
        if key not in tickets:
            abort(404)
        return jsonify(**receipt(tickets[key]), online=now - last_seen <= 12)


@app.post("/queue")
def queue():
    global last_seen
    if not secrets.compare_digest(request.headers.get("X-Desk", "").encode(), desk_key.encode()):
        abort(403)
    with lock:
        now = time.monotonic()
        expire(now)
        if request.content_length:
            number, action = fields("id", "action")
            item = next((t for t in tickets.values() if t["id"] == number), None)
            if item is None:
                abort(404)
            if item["state"] != action:
                possible = ["accepted"] if item["state"] == "new" else item["options"]
                if item["state"] in responses or action not in possible:
                    abort(409)
                item["state"] = action
        last_seen = now
        listing = []
        for item in reversed(tickets.values()):
            topic = item["topic"]
            title = guide["entries"][topic]["title"][0] if topic != "help" else "请前台协助"
            listing.append(dict(**receipt(item), title=title, language=item["lang"],
                                options=item["options"], seconds=int(now - item["created"])))
        return jsonify(items=listing, replies=responses)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=5032)
    parser.add_argument("--open", action="store_true")
    args = parser.parse_args()
    server = make_server("127.0.0.1", args.port, app, threaded=True)
    url = f"http://127.0.0.1:{server.server_port}/"
    desk_url = url + "desk#" + desk_key
    print("Guest:", url, flush=True)
    print("Demo desk:", desk_url, flush=True)
    if args.open:
        webbrowser.open_new_tab(desk_url)
        webbrowser.open_new_tab(url)
    server.serve_forever()
