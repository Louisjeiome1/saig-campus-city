from __future__ import annotations

import json
import os
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
EVIDENCE = ROOT / "evidence"
EVIDENCE.mkdir(exist_ok=True)
PORT = os.environ.get("SAIG23_TEST_PORT", "5027")
server = subprocess.Popen(
    [sys.executable, str(ROOT / "run.py"), "--port", PORT, "--no-browser"],
    cwd=ROOT,
    stdout=subprocess.PIPE,
    stderr=subprocess.PIPE,
    text=True,
)
base_url = "http://127.0.0.1:" + PORT + "/"
try:
    for _ in range(30):
        try:
            urllib.request.urlopen(base_url, timeout=1)
            break
        except OSError:
            time.sleep(0.2)
    else:
        raise RuntimeError("local server did not start")

    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="chrome", executable_path=os.getenv("CHROME_PATH"), headless=True)
        page = browser.new_page(viewport={"width": 1440, "height": 1000}, device_scale_factor=1)
        console_errors = []
        page.on("pageerror", lambda error: console_errors.append(str(error)))
        page.goto(base_url, wait_until="networkidle")
        page.screenshot(path=str(EVIDENCE / "01-desktop-start.png"), full_page=True)

        option_count = page.locator("#place-select option").count()
        assert option_count == 16, "expected 16 place options"

        cases = json.loads((ROOT / "tests" / "test_cases.json").read_text(encoding="utf-8"))
        for case in cases:
            page.select_option("#place-select", case["place"])
            page.fill("#question", case["question"])
            page.click("#ask")
            answer = page.locator("#answer").inner_text()
            for required in case["must"]:
                assert required in answer, f"{case['place']} / {case['question']} missing {required!r}: {answer!r}"

        page.select_option("#place-select", "bagong")
        page.fill("#question", "它是哪一年建成的？")
        page.click("#ask")
        assert page.locator("#source-list .source-row").count() >= 1
        assert page.locator("#source-list a").first.get_attribute("href").startswith("https://")
        page.screenshot(path=str(EVIDENCE / "02-desktop-answer-with-sources.png"), full_page=True)

        page.fill("#question", "它的建筑师是谁？")
        page.click("#ask")
        assert "暂无确切资料" in page.locator("#answer").inner_text()
        page.screenshot(path=str(EVIDENCE / "03-desktop-unknown-question.png"), full_page=True)

        page.select_option("#place-select", "customs")
        page.click("[data-lang='en']")
        page.fill("#question", "When was it completed?")
        page.click("#ask")
        assert "completed in 1924" in page.locator("#answer").inner_text()
        page.screenshot(path=str(EVIDENCE / "04-desktop-english-answer.png"), full_page=True)

        page.click("#clear")
        assert page.locator("#question").input_value() == ""
        assert "请问这处建筑" in page.locator("#answer").inner_text() or "Ask about this place" in page.locator("#answer").inner_text()

        page.set_viewport_size({"width": 390, "height": 844})
        page.select_option("#place-select", "street")
        page.click("[data-lang='zh']")
        page.fill("#question", "黎黄陂路有多长，有多少栋建筑？")
        page.click("#ask")
        assert "604" in page.locator("#answer").inner_text()
        assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
        page.screenshot(path=str(EVIDENCE / "05-mobile-street-answer.png"), full_page=True)

        page.evaluate("""() => {
          window.SpeechRecognition = undefined;
          window.webkitSpeechRecognition = undefined;
        }""")
        page.click("#voice")
        assert page.locator("#status").inner_text() == "当前浏览器不支持语音输入，请直接输入问题。"
        page.evaluate("""() => {
          window.SpeechRecognition = class {
            start() { this.onerror({error: "not-allowed"}); this.onend(); }
          };
        }""")
        page.click("#voice")
        assert page.locator("#status").inner_text() == "语音输入失败，请直接输入问题。"
        assert not console_errors, "browser page errors: " + "; ".join(console_errors)
        browser.close()

    print("PASS 20 independent questions")
    print("PASS desktop initial, answer, uncertainty and English flows")
    print("PASS mobile street answer and no horizontal overflow")
    print("PASS clear recovery and voice fallback path")
    print("PASS no browser page errors")
finally:
    server.terminate()
    try:
        server.wait(timeout=5)
    except subprocess.TimeoutExpired:
        server.kill()
