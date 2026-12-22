"""可选的独立 Chrome 验收；需要另外安装 Playwright，运行作品本身不需要。"""

import json
import os
from pathlib import Path

from playwright.sync_api import sync_playwright


BASE = os.environ.get("SAIG34_URL", "http://127.0.0.1:5034")
OUTPUT = Path(__file__).resolve().parent / "test-artifacts"
OUTPUT.mkdir(exist_ok=True)


def api(page, path, data=None):
    response = page.request.post(BASE + path, data=data or {}) if data is not None else page.request.get(BASE + path)
    assert response.ok, (response.status, response.text())
    return response.json()


def main():
    evidence = {}
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="chrome", executable_path=os.getenv("CHROME_PATH"), headless=True)
        page = browser.new_page(viewport={"width": 1440, "height": 1000})
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        api(page, "/api/reset", {"confirmation": "重置演示"})
        page.goto(BASE, wait_until="networkidle")
        assert page.title() == "云端伙伴 · 远程工作台"
        assert page.locator("#employeeSelect option").count() == 20
        evidence["startup"] = {"title": page.title(), "employees": 20}
        page.screenshot(path=OUTPUT / "01-workbench.png", full_page=True)

        page.locator('.main-nav [data-page="schedule"]').click()
        page.locator("#validateSchedule").click()
        page.wait_for_function("document.querySelector('#validationResult').textContent.length > 0")
        assert "没有员工冲突" in page.locator("#validationResult").inner_text()
        evidence["schedule"] = page.locator("#scheduleStats").inner_text()
        page.screenshot(path=OUTPUT / "02-schedule.png", full_page=True)

        page.locator('.main-nav [data-page="training"]').click()
        for index in range(3):
            card = page.locator(".course-card").nth(index)
            assert "undefined" not in card.inner_text()
            card.locator("summary").click()
            card.locator("input[type=checkbox]").check()
            card.locator(".course-check").click()
            expected = round((index + 1) * 100 / 3)
            page.wait_for_function(f"document.querySelector('#trainingPercent').textContent === '{expected}%'")
        page.reload(wait_until="networkidle")
        assert page.locator("#trainingPercent").inner_text() == "100%"
        evidence["training"] = "3/3 after reload"
        page.screenshot(path=OUTPUT / "03-training.png", full_page=True)

        page.locator('.main-nav [data-page="today"]').click()
        page.locator("#checkIn").click()
        page.locator('#confirmDialog button[value="cancel"]').click()
        page.locator("#checkIn").click()
        page.locator("#confirmAction").click()
        page.locator("#workActive").wait_for(state="visible")
        page.wait_for_timeout(2200)
        page.reload(wait_until="networkidle")
        assert page.locator("#workActive").is_visible()
        assert page.locator("#timer").inner_text() != "00:00:00"
        evidence["reload_timer"] = page.locator("#timer").inner_text()
        page.screenshot(path=OUTPUT / "04-active.png", full_page=True)

        page.locator("#voiceCheck").click()
        page.locator("#voiceCommand").fill("查看结算")
        page.locator("#runVoiceCommand").click()
        assert page.locator("#page-pay").is_visible()
        assert not page.locator("#confirmDialog").is_visible()
        page.locator('.main-nav [data-page="today"]').click()
        page.evaluate("""() => {
          window.testRecognition = null;
          window.SpeechRecognition = class {
            constructor() { window.testRecognition = this; }
            start() { this.onstart(); }
          };
        }""")
        page.locator("#microphoneButton").click()
        assert page.locator("#microphoneButton").get_attribute("aria-pressed") == "true"
        page.evaluate("""() => {
          const recognition = window.testRecognition;
          recognition.onresult({results: [[{transcript: '查看结算'}]]});
          recognition.onend();
        }""")
        assert page.locator("#page-pay").is_visible()
        assert not page.locator("#confirmDialog").is_visible()
        evidence["microphone"] = "SpeechRecognition result uses shared view-only command; confirmation unchanged"
        page.evaluate("""() => {
          window.SpeechRecognition = class {
            start() { this.onerror({error: 'not-allowed'}); }
          };
        }""")
        page.locator('.main-nav [data-page="today"]').click()
        page.locator("#microphoneButton").click()
        assert page.locator("#helpDialog").is_visible()
        page.locator("#helpDialog .button.full").click()
        evidence["microphone_denied"] = "permission failure falls back to text input"
        page.locator('.main-nav [data-page="today"]').click()
        page.locator("#checkOut").click()
        page.locator("#confirmAction").click()
        page.locator("#workActive").wait_for(state="hidden")
        page.locator('.main-nav [data-page="pay"]').click()
        assert "28元/时" in page.locator("#paySummary").inner_text()
        evidence["pay"] = page.locator("#payRecords").inner_text()
        page.screenshot(path=OUTPUT / "05-pay.png", full_page=True)

        page.locator("#employeeSelect").select_option("2")
        assert "30元/时" in page.locator("#paySummary").inner_text()
        page.locator("#fontToggle").click()
        assert page.locator("#fontToggle").get_attribute("aria-pressed") == "true"
        page.locator('.main-nav [data-page="today"]').press("Alt+3")
        assert page.locator("#page-training").is_visible()
        page.set_viewport_size({"width": 390, "height": 844})
        page.locator('.mobile-nav [data-goto="today"]').click()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        evidence["accessibility"] = "large text, Alt+3, 390px no horizontal overflow"
        evidence["page_errors"] = errors
        assert not errors, errors
        (OUTPUT / "ui-results.json").write_text(json.dumps(evidence, ensure_ascii=False, indent=2), encoding="utf-8")
        print(json.dumps(evidence, ensure_ascii=False, indent=2))
        browser.close()


if __name__ == "__main__":
    main()
