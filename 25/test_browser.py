"""Exercise image registration, export and labelled copies on a temporary local port."""
import csv
import hashlib
import os
from http.server import ThreadingHTTPServer
from io import BytesIO
from threading import Thread

from PIL import Image
from playwright.sync_api import expect, sync_playwright

from app import Handler
from metadata import inspect_image


def sample(name, color):
    data = BytesIO()
    Image.new("RGB", (128, 96), color).save(data, "PNG")
    return {"name": name, "mimeType": "image/png", "buffer": data.getvalue()}


def check_registration(page, pictures):
    page.set_input_files("#fileInput", pictures)
    page.select_option("#human", label="确认未见显式标识")
    page.click("#sourceLink")
    page.fill("#work", '=花园,"春"')
    page.fill("#sourceText", "自绘示意\n作者甲")
    page.select_option("#scope", label="公开展示")
    page.select_option("#rights", label="自有原创")
    page.check("#usage")
    page.check("#third")
    page.click("#save")
    expect(page.locator("#count")).to_have_text("1")

    page.reload()
    page.set_input_files("#fileInput", pictures)
    expect(page.locator("#human")).to_have_value("确认未见显式标识")
    page.click("#sourceLink")
    expect(page.locator("#work")).to_have_value('=花园,"春"')
    expect(page.locator("#third")).to_be_checked()
    page.fill("#sourceText", "自绘示意\n作者乙")
    page.click("#save")
    expect(page.locator("#count")).to_have_text("1")

    page.click('[data-index="1"]')
    page.click("#sourceLink")
    expect(page.locator("#sourceText")).to_be_empty()
    expect(page.locator("#usage")).not_to_be_checked()
    page.fill("#sourceText", "独立样例")
    page.click("#save")
    expect(page.locator("#count")).to_have_text("2")
    page.click("#openLog")
    expect(page.locator("#entries .ledger-item")).to_have_count(2)
    with page.expect_download() as result:
        page.click("#export")
    with result.value.path().open(encoding="utf-8-sig", newline="") as handle:
        rows = list(csv.DictReader(handle))
    assert len(rows) == 2
    digest = hashlib.sha256(pictures[0]["buffer"]).hexdigest()
    row = next(row for row in rows if row["原图 SHA-256"] == digest)
    assert row["作品名称"] == "'=花园,\"春\""
    assert row["素材、作者与出处"] == "自绘示意\n作者乙"
    assert row["核对状态"] == "已完成人工勾选"
    page.click("#ledger [data-close]")


def check_copy(page, original):
    page.click('[data-index="0"]')
    page.click("#metaLink")
    page.select_option("#labelType", "2")
    page.fill("#producer", "Demo-Studio")
    page.fill("#number", "DEMO-01")
    page.check("#confirmed")
    page.click("#write")
    with page.expect_download() as result:
        page.click("#download")
    copy = result.value.path().read_bytes()
    before, _ = inspect_image(original)
    after, metadata = inspect_image(copy)
    assert before.tobytes() == after.tobytes()
    assert metadata.entries[0]["data"]["ProduceID"] == "DEMO-01"
    page.click('[data-index="1"]')
    page.click("#metaLink")
    expect(page.locator("#downloadBox")).to_be_hidden()
    expect(page.locator("#confirmed")).not_to_be_checked()
    page.set_input_files("#fileInput", {"name": "marked.png", "mimeType": "image/png", "buffer": copy})
    page.click("#metaLink")
    expect(page.locator("#records")).to_contain_text("DEMO-01")
    expect(page.locator("#writeForm")).to_be_hidden()


def main():
    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server, sync_playwright() as driver:
        worker = Thread(target=server.serve_forever, daemon=True)
        worker.start()
        try:
            browser = driver.chromium.launch(channel="chrome", executable_path=os.getenv("CHROME_PATH"))
            page = browser.new_page(accept_downloads=True)
            problems = []
            page.on("pageerror", lambda error: problems.append(str(error)))
            page.on("response", lambda response: problems.append(response.url) if response.status >= 400 else None)
            page.goto(f"http://127.0.0.1:{server.server_port}/")
            expect(page.locator("#sourceLink")).to_be_visible(timeout=40000)
            expect(page.locator(".thumb")).to_have_count(3)
            pictures = [sample("first.png", "pink"), sample("second.png", "plum")]
            check_registration(page, pictures)
            check_copy(page, pictures[0]["buffer"])
            browser.close()
            assert not problems, problems
        finally:
            server.shutdown()
            worker.join()
    print("PASS: register, reopen, update, export, switch images and verify marked copy")


if __name__ == "__main__":
    main()
