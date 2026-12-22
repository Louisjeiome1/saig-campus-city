from __future__ import annotations

import json
import os
import re
import sys
import tempfile
import uuid
from pathlib import Path

from playwright.sync_api import sync_playwright, expect


ROOT = Path(__file__).resolve().parents[1]
EVIDENCE = ROOT / "evidence"
BASE = os.environ.get("SAIG24_BASE_URL", "http://127.0.0.1:5024")
CHROME = os.environ.get("CHROME_PATH")
EVIDENCE.mkdir(exist_ok=True)
UNIQUE = uuid.uuid4().hex[:10]


def check(condition, message):
    if not condition:
        raise AssertionError(message)


def run():
    console_errors = []
    console_error_urls = []
    with sync_playwright() as p:
        options = {"executable_path": CHROME} if CHROME else {"channel": "chrome"}
        browser = p.chromium.launch(headless=True, **options)
        desktop = browser.new_page(viewport={"width": 1440, "height": 1000}, device_scale_factor=1)
        desktop.on("console", lambda msg: console_errors.append(msg.text) if msg.type == "error" else None)
        desktop.on("response", lambda response: console_error_urls.append(response.url) if response.status >= 400 else None)
        desktop.goto(BASE, wait_until="networkidle")
        check(desktop.title().startswith("巷遇"), "desktop home title mismatch")
        desktop.click("#loadDemo")
        expect(desktop.locator("#currentTitle")).to_contain_text("黎黄陂路")
        desktop.screenshot(path=str(EVIDENCE / "01-plan-desktop.png"), full_page=True)
        with desktop.expect_download() as download_info:
            desktop.click("#downloadPoster")
        poster_file = download_info.value.path()
        poster_text = Path(poster_file).read_text(encoding="utf-8")
        check("<svg" in poster_text and "黎黄陂路" in poster_text, "poster download is not this event's SVG")

        desktop.click('[data-nav="join"]')
        desktop.wait_for_selector("#joinTitle")
        check("黎黄陂路" in desktop.locator("#joinTitle").inner_text(), "join event title mismatch")
        desktop.fill("#guestName", "林舟")
        desktop.fill("#guestContact", f"{UNIQUE}@acceptance.invalid")
        desktop.fill("#guestNeeds", "需要一只折叠椅，现场如可提供请协助。")
        desktop.check("#guestConsent")
        desktop.click("#joinSubmit")
        desktop.wait_for_selector("#receiptCard:not([hidden])")
        token = desktop.locator("#cancelToken").inner_text()
        check(len(token) > 20, "cancel token missing")
        desktop.screenshot(path=str(EVIDENCE / "02-registration-desktop.png"), full_page=True)

        desktop.click('[data-nav="manage"]')
        desktop.wait_for_selector("#attendeeList .attendee-row")
        masked_contact = f"{UNIQUE[0]}***@acceptance.invalid"
        guest_rows = desktop.locator("#attendeeList .attendee-row").filter(has_text=masked_contact)
        check(guest_rows.count() >= 1, "registered guest absent in roster")
        guest_row = guest_rows.filter(has_text="林舟").last
        guest_row.scroll_into_view_if_needed()
        check(
            guest_row.locator(".status-pill").inner_text() == "待签到",
            "new registration should start as awaiting check-in",
        )
        guest_row.get_by_role("button", name="签到").click()
        desktop.wait_for_timeout(550)
        check(
            guest_row.locator(".status-pill").inner_text() == "已签到",
            "check-in did not update this attendee",
        )
        desktop.click("#runReminders")
        desktop.wait_for_timeout(550)
        desktop.screenshot(path=str(EVIDENCE / "03-roster-desktop.png"), full_page=True)

        desktop.click('[data-nav="summary"]')
        desktop.wait_for_selector("#summaryPreview .summary-stats")
        check("有效报名" in desktop.locator("#summaryPreview").inner_text(), "summary did not render")
        with desktop.expect_popup() as summary_popup:
            desktop.click("#openSummary")
        summary = summary_popup.value
        summary.wait_for_load_state("domcontentloaded")
        check("已签到" in summary.locator("body").inner_text(), "summary page missing check-in data")
        check("example.invalid" not in summary.content(), "summary leaked contact")
        summary.screenshot(path=str(EVIDENCE / "04-summary-desktop.png"), full_page=True)
        summary.close()
        desktop.screenshot(path=str(EVIDENCE / "05-summary-workbench-desktop.png"), full_page=True)

        mobile = browser.new_page(viewport={"width": 390, "height": 844}, device_scale_factor=1, is_mobile=True)
        mobile_errors = []
        mobile.on("console", lambda msg: mobile_errors.append(msg.text) if msg.type == "error" else None)
        mobile.goto(BASE, wait_until="networkidle")
        mobile.wait_for_timeout(550)
        mobile.screenshot(path=str(EVIDENCE / "06-plan-mobile.png"), full_page=True)
        check(mobile.locator(".wayfinder").bounding_box()["width"] <= 390, "mobile nav overflow outside shell")
        mobile.click('[data-nav="join"]')
        mobile.wait_for_selector("#joinTitle")
        mobile.wait_for_timeout(550)
        check(mobile.locator("#registrationCard").bounding_box()["width"] <= 390, "mobile registration card overflow")
        mobile.screenshot(path=str(EVIDENCE / "07-registration-mobile.png"), full_page=True)

        validation = browser.new_page(viewport={"width": 1280, "height": 900})
        validation.goto(BASE, wait_until="networkidle")
        validation.click('[data-nav="join"]')
        validation.fill("#guestName", "A")
        validation.fill("#guestContact", "not-an-email")
        validation.check("#guestConsent")
        validation.click("#joinSubmit")
        validation.wait_for_selector("#joinError:not([hidden])")
        check("称呼至少需要 2 个字符" in validation.locator("#joinError").inner_text(), "inline validation missing")
        check(not validation.locator("#receiptCard").is_visible(), "invalid registration was accepted")
        validation.screenshot(path=str(EVIDENCE / "08-validation-recovery.png"), full_page=True)
        browser.close()

    check(not console_errors, f"desktop console errors: {console_errors}; URLs: {console_error_urls}")
    check(not mobile_errors, f"mobile console errors: {mobile_errors}")
    files = sorted(EVIDENCE.glob("*.png"))
    check(len(files) >= 5, "fewer than five screenshots")
    print(json.dumps({"ok": True, "screenshots": [str(path.name) for path in files]}, ensure_ascii=False))


if __name__ == "__main__":
    try:
        run()
    except Exception as error:
        print(json.dumps({"ok": False, "error": str(error)}, ensure_ascii=False), file=sys.stderr)
        raise
