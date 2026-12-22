import argparse
import io
import ipaddress
import json
import secrets
import socket
import sqlite3
import threading
import webbrowser
from contextlib import closing
from pathlib import Path

import qrcode
from flask import Flask, abort, jsonify, render_template, request, send_file, url_for
from qrcode.image.pure import PyPNGImage
from werkzeug.serving import make_server

ROOT = Path(__file__).resolve().parent

from market_data import SAMPLES, THEMES, example_text
from stall import answer_question, parse_pitch, verify_shop


def database(app):
    path = Path(app.config["DATABASE"])
    path.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(path, timeout=8)
    connection.execute(
        "CREATE TABLE IF NOT EXISTS shops (id TEXT PRIMARY KEY, payload TEXT NOT NULL, created TEXT DEFAULT CURRENT_TIMESTAMP)"
    )
    return connection


def create_app(config=None):
    app = Flask(__name__)
    app.config.update(
        DATABASE=ROOT / "data" / "shops.sqlite3",
        MAX_CONTENT_LENGTH=32 * 1024,
        TRUSTED_HOSTS=["localhost", "127.0.0.1"],
        SHARE_ORIGIN="http://127.0.0.1:5030",
        LAN_MODE=False,
    )
    if config:
        app.config.update(config)

    def require_local_owner():
        try:
            is_local = ipaddress.ip_address(request.remote_addr).is_loopback
        except ValueError:
            is_local = False
        if not is_local:
            abort(403)

    def get_shop(shop_id):
        if shop_id in SAMPLES:
            return SAMPLES[shop_id]
        if not (len(shop_id) == 12 and all(char in "abcdef0123456789" for char in shop_id)):
            abort(404)
        with closing(database(app)) as connection:
            row = connection.execute("SELECT payload FROM shops WHERE id = ?", (shop_id,)).fetchone()
        if row is None:
            abort(404)
        return json.loads(row[0])

    def share_url(shop_id):
        return app.config["SHARE_ORIGIN"] + url_for("storefront", shop_id=shop_id)

    @app.after_request
    def headers(response):
        response.headers["Content-Security-Policy"] = "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["X-Content-Type-Options"] = "nosniff"
        if request.endpoint != "static":
            response.headers["Cache-Control"] = "no-store"
        return response

    @app.route("/")
    def dashboard():
        require_local_owner()
        with closing(database(app)) as connection:
            recent = connection.execute("SELECT id, payload FROM shops ORDER BY rowid DESC LIMIT 12").fetchall()
        samples = [
            {"id": shop_id, **shop, "pitch": example_text(shop)}
            for shop_id, shop in SAMPLES.items()
        ]
        published = [{"id": shop_id, **json.loads(payload)} for shop_id, payload in recent]
        return render_template("owner.html", samples=samples, published=published, themes=THEMES)

    @app.post("/api/parse")
    def parse():
        require_local_owner()
        payload = request.get_json(silent=True)
        text = payload.get("text") if isinstance(payload, dict) else None
        if not isinstance(text, str) or not 1 <= len(text.strip()) <= 600:
            return jsonify(error="请填写三句摊位介绍，最多 600 个字。"), 400
        draft, missing = parse_pitch(text)
        return jsonify(draft=draft, missing=missing)

    @app.post("/api/shops")
    def publish():
        require_local_owner()
        try:
            shop = verify_shop(request.get_json(silent=True))
        except ValueError as exc:
            return jsonify(error=str(exc)), 400
        shop_id = secrets.token_hex(6)
        payload = json.dumps(shop, ensure_ascii=False)
        with closing(database(app)) as connection, connection:
            connection.execute("INSERT INTO shops (id, payload) VALUES (?, ?)", (shop_id, payload))
        return jsonify(
            id=shop_id, url=url_for("storefront", shop_id=shop_id), share_url=share_url(shop_id),
            qr_url=url_for("shop_qr", shop_id=shop_id), lan=app.config["LAN_MODE"],
        ), 201

    @app.get("/s/<shop_id>")
    def storefront(shop_id):
        shop = get_shop(shop_id)
        return render_template(
            "shop.html", shop=shop, shop_id=shop_id, theme=THEMES[shop["theme"]],
            share_url=share_url(shop_id), lan=app.config["LAN_MODE"],
            can_edit=request.remote_addr in ("127.0.0.1", "::1"),
        )

    @app.get("/s/<shop_id>/qr.png")
    def shop_qr(shop_id):
        get_shop(shop_id)
        stream = io.BytesIO()
        image = qrcode.make(share_url(shop_id), image_factory=PyPNGImage, box_size=9, border=4)
        image.save(stream)
        stream.seek(0)
        return send_file(stream, mimetype="image/png", download_name=f"market-{shop_id}.png",
                         as_attachment=request.args.get("download") == "1")

    @app.post("/s/<shop_id>/ask")
    def ask(shop_id):
        shop = get_shop(shop_id)
        payload = request.get_json(silent=True)
        question = payload.get("question") if isinstance(payload, dict) else None
        if not isinstance(question, str) or not 1 <= len(question.strip()) <= 180:
            return jsonify(error="请输入 1 至 180 个字的顾客问题。"), 400
        reply, product = answer_question(shop_id, shop, question, payload.get("context"))
        return jsonify(reply=reply, context={"shop": shop_id, "item": product} if product is not None else None)

    @app.errorhandler(403)
    def readonly(_error):
        return render_template("notice.html", title="摊主台在本机", detail="手机扫描摊位二维码即可查看店铺。"), 403

    @app.errorhandler(404)
    def missing(_error):
        return render_template("notice.html", title="找不到这个摊位", detail="请检查二维码或向摊主索取新地址。"), 404

    return app


def lan_address(explicit):
    networks = [ipaddress.ip_network(block) for block in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")]
    if explicit:
        try:
            address = ipaddress.IPv4Address(explicit)
        except ipaddress.AddressValueError:
            return None
        return str(address) if any(address in network for network in networks) else None
    try:
        infos = socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET)
    except OSError:
        return None
    addresses = {ipaddress.IPv4Address(info[4][0]) for info in infos}
    for network in reversed(networks):
        for address in sorted(addresses):
            if address in network:
                return str(address)
    return None


def main():
    parser = argparse.ArgumentParser(description="Local OPC market stall demo")
    parser.add_argument("--port", type=int, default=5030)
    parser.add_argument("--lan", action="store_true")
    parser.add_argument("--lan-ip", help="Private IPv4 address for the share QR code")
    parser.add_argument("--open", action="store_true", help="Open the local owner page after the server binds")
    args = parser.parse_args()
    if not 1 <= args.port <= 65535:
        parser.error("--port must be between 1 and 65535")
    if args.lan_ip and not args.lan:
        parser.error("--lan-ip requires --lan")
    address = lan_address(args.lan_ip) if args.lan else "127.0.0.1"
    if not address:
        parser.error("No LAN IPv4 address found. Check ipconfig and supply --lan-ip with --lan.")
    app = create_app({
        "TRUSTED_HOSTS": ["localhost", "127.0.0.1", address],
        "SHARE_ORIGIN": f"http://{address}:{args.port}",
        "LAN_MODE": args.lan,
    })
    owner_url = f"http://127.0.0.1:{args.port}/"
    host = "0.0.0.0" if args.lan else "127.0.0.1"
    with make_server(host, args.port, app, threaded=True) as server:
        print(f"Owner: {owner_url}", flush=True)
        if args.lan:
            print(f"Shop QR base: http://{address}:{args.port}/", flush=True)
        if args.open:
            threading.Thread(target=webbrowser.open, args=(owner_url,), daemon=True).start()
        server.serve_forever()


if __name__ == "__main__":
    main()
