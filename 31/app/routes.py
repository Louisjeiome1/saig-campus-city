import json
from pathlib import Path

from flask import Blueprint, render_template, request, jsonify
from app.engine import QUESTIONS, generate_report

bp = Blueprint("main", __name__)


def _load_samples():
    directory = Path(__file__).resolve().parents[1] / "samples"
    return [json.loads(path.read_text(encoding="utf-8")) for path in sorted(directory.glob("*.json"))]


@bp.route("/")
def index():
    return render_template("index.html", questions=QUESTIONS)


@bp.route("/api/samples", methods=["GET"])
def get_samples():
    return jsonify(_load_samples())


@bp.route("/api/report", methods=["POST"])
def get_report():
    answers = request.get_json(silent=True)
    report = generate_report(answers)
    if "error" in report:
        return jsonify({"ok": False, "error": report["error"]}), 400
    return jsonify({"ok": True, "report": report})
