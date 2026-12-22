from __future__ import annotations

import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
cases = json.loads((Path(__file__).parent / "test_cases.json").read_text(encoding="utf-8"))
places_text = (ROOT / "places.js").read_text(encoding="utf-8")
sources_text = (ROOT / "sources.js").read_text(encoding="utf-8")
app_text = (ROOT / "app.js").read_text(encoding="utf-8")
photos_text = (ROOT / "photos.js").read_text(encoding="utf-8")

checks = {
    "20 independent questions": len(cases) == 20,
    "16 place records": places_text.count('id: "') == 16,
    "official source URLs": all(domain in sources_text for domain in ("jiangan.gov.cn", "wuhan.gov.cn", "wlj.wuhan.gov.cn", "dfz.wuhan.gov.cn")),
    "source locators": "locator" in places_text and "打开原文" in app_text,
    "uncertainty path": "暂无确切资料" in places_text and "uncertain" in app_text,
    "voice fallback": "语音输入失败" in app_text and "不支持语音输入" in app_text,
    "english content": "When was it completed?" in app_text and "The Jiang’an register gives" in places_text,
    "photo license registry": "license" in photos_text and "creativecommons.org" in photos_text,
    "no old fake placeholder": "虚构数据" not in (ROOT / "index.html").read_text(encoding="utf-8"),
    "no copied development environment": not (ROOT / "node_modules").exists(),
}

failed = [name for name, passed in checks.items() if not passed]
for name, passed in checks.items():
    print(("PASS" if passed else "FAIL") + "  " + name)

if failed:
    raise SystemExit("Failed checks: " + ", ".join(failed))
