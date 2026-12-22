"""启动 #20 本地服务并运行浏览器流程，输出关键截图和 ui-flow.json。"""
from __future__ import annotations

import json
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

from playwright.sync_api import sync_playwright  # noqa: E402
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer  # noqa: E402


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def log_message(self, format, *args):
        pass


def main() -> None:
    from flow import demo
    import threading
    import urllib.request

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    url = f"http://127.0.0.1:{server.server_port}/"
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    opener.open(url, timeout=3).read()
    out = ROOT / "evidence"
    out.mkdir(exist_ok=True)
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="chrome", executable_path=os.getenv("CHROME_PATH"), headless=True)
        context = browser.new_context(
            viewport={"width": 1366, "height": 840},
            accept_downloads=True,
            locale="zh-CN",
            timezone_id="Asia/Shanghai",
        )
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(url, wait_until="networkidle")
        captures = []

        def capture(page, title, narration, key=False):
            path = out / f"{len(captures) + 1:02d}-{title}.png"
            page.screenshot(path=str(path), full_page=True)
            captures.append(
                {
                    "title": title,
                    "key": key,
                    "path": str(path),
                    "narration": narration,
                }
            )

        demo(page, capture)
        context.close()
        browser.close()
    server.shutdown()
    server.server_close()
    assert not errors, errors
    (out / "ui-flow.json").write_text(
        json.dumps(captures, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    print(f"PASS：{len(captures)} 张截图，无页面错误。")


if __name__ == "__main__":
    main()
