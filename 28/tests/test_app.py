from pathlib import Path
import os
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
BASE = os.getenv("SAIG28_URL", "http://127.0.0.1:5028/")
EVIDENCE = ROOT / "evidence"
EVIDENCE.mkdir(exist_ok=True)

def choose_sample(page, title):
    if page.locator("#samples").is_visible():
        page.locator("#samples").click()
        page.locator(".sample-row").filter(has_text=title).click()
    else:
        files = {
            "正常样例": "A01-near.jpg",
            "配色错误": "A01-color.jpg",
            "缺主体": "A01-missing.jpg",
        }
        page.locator("#photoFile").set_input_files(ROOT / "samples" / files[title])
    expect(page.locator("#analysis")).to_be_visible()
    page.wait_for_timeout(350)

def submit(page):
    page.locator("#submit").click()
    expect(page.locator("#toast")).to_contain_text("已保存这次打卡", timeout=4000)
    expect(page.locator("#actions")).to_be_hidden()

def main():
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="chrome", executable_path=os.getenv("CHROME_PATH"), headless=True)
        context = browser.new_context(viewport={"width": 1440, "height": 1000}, device_scale_factor=1)
        page = context.new_page()
        page.goto(BASE, wait_until="networkidle")
        expect(page.locator("#projectName")).to_have_text("江岸灵感市集")
        page.screenshot(path=EVIDENCE / "01-desktop-overview.png", full_page=True)

        page.locator('[data-point="A01"]').click()
        choose_sample(page, "正常样例")
        expect(page.locator(".result")).to_have_class("result done")
        page.screenshot(path=EVIDENCE / "02-normal-analysis.png", full_page=True)
        submit(page)
        expect(page.locator("#percent")).to_have_text("25%")
        expect(page.locator('[data-point="A01"] .badge')).to_have_text("已完成")

        page.reload(wait_until="networkidle")
        expect(page.locator('[data-point="A01"] .badge')).to_have_text("已完成")
        page.locator('[data-point="A01"]').click()
        page.locator("#history").click()
        expect(page.locator("dialog")).to_be_visible()
        expect(page.locator(".history-list article")).to_have_count(1)
        page.locator("#closeDialog").click()

        page.locator('[data-point="A01"]').click()
        choose_sample(page, "配色错误")
        expect(page.locator(".result")).to_have_class("result mismatch")
        expect(page.locator(".result")).to_contain_text("整体配色偏差大")
        page.screenshot(path=EVIDENCE / "03-mismatch-analysis.png", full_page=True)
        submit(page)
        expect(page.locator('[data-point="A01"] .badge')).to_have_text("不符")
        page.locator("#manual").click()
        page.locator("dialog select").select_option(label="已完成")
        page.locator("dialog textarea").fill("现场已人工核对，主背景板主体完整，仅因机位变化触发提醒。")
        page.locator("dialog button", has_text="保存复核").click()
        expect(page.locator("#toast")).to_contain_text("复核已保存", timeout=4000)
        expect(page.locator('[data-point="A01"] .badge')).to_have_text("已完成")

        page.locator("#reportTab").click()
        expect(page.locator("#report")).to_be_visible()
        expect(page.locator("#rows tr")).to_have_count(4)
        page.screenshot(path=EVIDENCE / "04-progress-report.png", full_page=True)
        with page.expect_download() as download_info:
            page.locator("#export").click()
        download = download_info.value
        csv_text = Path(download.path()).read_text(encoding="utf-8-sig")
        assert "点位编号" in csv_text and "A01" in csv_text and "人工复核" not in csv_text
        assert "现场已人工核对" in csv_text
        assert csv_text.count("\n") == 5

        page.locator("#workTab").click()
        page.locator('[data-point="A01"]').click()
        choose_sample(page, "正常样例")
        expect(page.locator("#feedback")).to_contain_text("已用于 A01")

        mobile_context = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=1)
        mobile = mobile_context.new_page()
        mobile.goto(BASE, wait_until="networkidle")
        mobile.locator('[data-point="B02"]').click()
        expect(mobile.locator("body")).to_have_class("inspecting")
        expect(mobile.locator("#return")).to_be_visible()
        mobile.locator("#photoFile").set_input_files(ROOT / "samples" / "B02-near.jpg")
        expect(mobile.locator("#analysis")).to_be_visible()
        expect(mobile.locator(".result")).to_have_class("result done")
        mobile.screenshot(path=EVIDENCE / "05-mobile-draft.png", full_page=True)
        assert mobile.locator("#detail").bounding_box()["width"] > 340
        assert mobile.locator("#pointList").is_hidden()
        mobile_context.close()

        context.close()
        browser.close()
    print("PASS: desktop, persistence, mismatch, review, CSV, duplicate and mobile flows")

if __name__ == "__main__":
    main()
