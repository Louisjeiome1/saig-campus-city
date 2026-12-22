"""在本机 Chrome 中验证桌面与手机关键流程，并生成截图。"""

from datetime import datetime
from pathlib import Path
import json
import os


ROOT = Path(__file__).resolve().parents[1]
EVIDENCE = ROOT / "evidence"
STORAGE_KEY = "saig21.repurchase.v1"

from playwright.sync_api import sync_playwright


def state(page):
    return page.evaluate("(key) => JSON.parse(localStorage.getItem(key))", STORAGE_KEY)


def select_customer(page, name):
    page.locator("#memberSearch").fill(name)
    page.locator("#memberList button").first.click()
    page.locator("#memberSearch").fill("")


def run():
    results = []
    browser_path = os.environ.get("SAIG_CHROME")
    chrome_candidates = [
        browser_path,
        str(Path(os.environ.get("LOCALAPPDATA", "")) / "Google/Chrome/Application/chrome.exe"),
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
    ]
    executable = next(
        (candidate for candidate in chrome_candidates if candidate and Path(candidate).is_file()),
        None,
    )
    with sync_playwright() as playwright:
        launch_options = {"headless": True}
        if executable:
            launch_options["executable_path"] = executable
        browser = playwright.chromium.launch(**launch_options)
        context = browser.new_context(viewport={"width": 1440, "height": 1000}, locale="zh-CN")
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(ROOT.as_uri() + "/index.html")
        page.wait_for_selector("#memberList button")
        initial = state(page)
        assert initial["members"][0]["nickname"] == "林阿姨"
        assert page.locator("#repurchaseRate").inner_text() == "66.7"
        results.append({"name": "桌面首页与真实复购率", "passed": True})
        page.screenshot(path=str(EVIDENCE / "01-desktop-overview.png"), full_page=True)

        page.locator("#openJoin").click()
        page.locator("#joinNickname").fill("测试小夏")
        page.locator("#joinPhone").fill("139 0000 2222")
        page.locator("#joinBirthday").fill("1996-06-15")
        assert page.locator("#joinConsent").is_checked() is False
        page.locator("#submitJoin").click()
        page.wait_for_selector("#joinDialog", state="hidden")
        joined = state(page)
        new_member = joined["members"][0]
        assert new_member["consent"]["status"] == "not_granted"
        assert new_member["phone"] == "13900002222"
        page.locator('[data-view="reminders"]').click()
        page.locator("#previewReminders").click()
        preview_state = state(page)
        assert not any(item["memberId"] == new_member["id"] for item in preview_state["notifications"])
        page.screenshot(path=str(EVIDENCE / "02-reminder-consent.png"), full_page=True)
        results.append({"name": "一步入会且未授权不产生提醒", "passed": True})
        page.locator('[data-view="customers"]').click()
        select_customer(page, "测试小夏")
        page.locator("#orderAmount").fill("28.5")
        page.locator("#orderForm button[type=submit]").click()
        after_order = state(page)
        new_order = after_order["orders"][0]
        assert new_order["amountCents"] == 2850
        assert new_order["pointsEarned"] == 28
        page.screenshot(path=str(EVIDENCE / "03-points-order.png"), full_page=True)
        results.append({"name": "消费金额转整数分并按实付积分", "passed": True})

        page.locator("#claimCoupon").click()
        after_claim = state(page)
        coupon = next(item for item in after_claim["coupons"] if item["memberId"] == new_member["id"])
        assert coupon["status"] == "issued"
        page.locator("#orderAmount").fill("28")
        page.locator("#couponSelect").select_option(coupon["id"])
        page.locator("#orderForm button[type=submit]").click()
        after_redeem = state(page)
        assert after_redeem["orders"][0]["paidCents"] == 2000
        assert after_redeem["orders"][0]["pointsEarned"] == 20
        assert next(item for item in after_redeem["coupons"] if item["id"] == coupon["id"])["status"] == "redeemed"
        assert page.locator("#couponSelect").locator("option").count() == 1
        page.locator('[data-view="records"]').click()
        page.wait_for_selector("#recordsView:not([hidden])")
        assert page.locator("#pointsBalance").inner_text() == "48"
        page.screenshot(path=str(EVIDENCE / "04-coupon-ledger.png"), full_page=True)
        results.append({"name": "生日券领取、核销和积分流水", "passed": True})

        page.locator('[data-view="reminders"]').click()
        page.locator("#toggleConsent").click()
        after_renew = state(page)
        assert after_renew["members"][0]["consent"]["status"] == "granted"
        page.locator("#previewReminders").click()
        after_preview = state(page)
        assert any(item["memberId"] == new_member["id"] for item in after_preview["notifications"])
        page.locator("#toggleConsent").click()
        after_unsubscribe = state(page)
        assert after_unsubscribe["members"][0]["consent"]["status"] == "withdrawn"
        assert not any(item["memberId"] == new_member["id"] for item in after_unsubscribe["notifications"])
        page.screenshot(path=str(EVIDENCE / "05-unsubscribe-refresh.png"), full_page=True)
        results.append({"name": "重新授权、生成提醒后一步退订并清空提醒", "passed": True})

        page.reload()
        page.wait_for_selector("#memberList button")
        reloaded = state(page)
        assert reloaded["members"][0]["consent"]["status"] == "withdrawn"
        assert len(reloaded["orders"]) == len(after_unsubscribe["orders"])
        assert len(reloaded["coupons"]) == len(after_unsubscribe["coupons"])
        page.locator('[data-view="records"]').click()
        assert page.locator("#pointsBalance").inner_text() == "48"
        results.append({"name": "刷新恢复会员、订单、券、积分和授权状态", "passed": True})

        page.locator('[data-view="customers"]').click()
        page.locator("#orderAmount").fill("28")
        before_double_click = state(page)
        page.locator("#orderForm button[type=submit]").dblclick()
        page.wait_for_timeout(250)
        after_double_click = state(page)
        assert len(after_double_click["orders"]) == len(before_double_click["orders"]) + 1
        results.append({"name": "双击消费提交只产生一笔订单", "passed": True})

        select_customer(page, "测试小夏")
        page.locator("#orderAmount").fill("19.99")
        page.locator("#orderForm button[type=submit]").click()
        page.wait_for_timeout(150)
        after_success = state(page)
        page.locator("#orderForm button[type=submit]").click()
        page.wait_for_timeout(150)
        after_success_resubmit = state(page)
        assert len(after_success_resubmit["orders"]) == len(after_success["orders"])
        page.locator("#orderAmount").fill("abc")
        page.locator("#orderForm button[type=submit]").click()
        assert page.locator("#orderAmountError").is_visible()
        page.locator("#orderAmount").fill("0")
        page.locator("#orderForm button[type=submit]").click()
        assert page.locator("#orderError").is_visible()
        page.locator("#orderAmount").fill("28.999")
        page.locator("#orderForm button[type=submit]").click()
        assert page.locator("#orderAmountError").is_visible()
        page.locator("#orderAmount").fill("10000.01")
        page.locator("#orderForm button[type=submit]").click()
        page.wait_for_selector("#orderError:not([hidden])")
        assert "10000" in page.locator("#orderError").inner_text()
        results.append({"name": "消费成功后重复提交、无效金额、零元、超小数位和超上限输入被阻止", "passed": True})

        page.locator("#openJoin").click()
        page.locator("#joinNickname").fill("")
        page.locator("#joinPhone").fill("")
        page.locator("#submitJoin").click()
        assert page.locator("#joinNicknameError").is_visible()
        assert page.locator("#joinPhoneError").is_visible()
        page.locator("#joinNickname").fill("重复顾客")
        page.locator("#joinPhone").fill("13900002222")
        page.locator("#joinBirthday").fill("1990-01-01")
        page.locator("#submitJoin").click()
        assert page.locator("#joinError").is_visible()
        page.locator("#cancelJoin").click()
        results.append({"name": "入会必填项与重复手机号校验", "passed": True})

        page.evaluate(
            """() => {
                const broken = JSON.parse(localStorage.getItem('saig21.repurchase.v1'));
                broken.members[1].consent.status = 'unknown';
                localStorage.setItem('saig21.repurchase.v1', JSON.stringify(broken));
            }"""
        )
        page.reload()
        page.wait_for_selector("#storageNotice:not([hidden])")
        results.append({"name": "损坏数据保留并进入可恢复提示", "passed": True})

        mobile_context = browser.new_context(
            viewport={"width": 390, "height": 844},
            is_mobile=True,
            has_touch=True,
            locale="zh-CN",
        )
        mobile = mobile_context.new_page()
        mobile_errors = []
        mobile.on("pageerror", lambda error: mobile_errors.append(str(error)))
        mobile.goto(ROOT.as_uri() + "/index.html")
        mobile.wait_for_selector("#memberList button")
        assert mobile.locator("#repurchaseRate").inner_text() == "66.7"
        mobile.locator("#openJoin").click()
        mobile.locator("#joinNickname").fill("手机测试顾客")
        mobile.locator("#joinPhone").fill("13700003333")
        mobile.locator("#joinBirthday").fill("1992-02-02")
        mobile.locator("#submitJoin").click()
        mobile.wait_for_selector("#joinDialog", state="hidden")
        mobile.locator("#openJoinSecondary").click()
        mobile.locator("#cancelJoin").click()
        mobile.locator('[data-view="reminders"]').click()
        assert mobile.locator("#consentCard").is_visible()
        mobile.locator('[data-view="customers"]').click()
        select_customer(mobile, "林阿姨")
        mobile.locator("#orderAmount").fill("28")
        mobile.locator("#orderForm button[type=submit]").click()
        mobile_state = state(mobile)
        assert mobile_state["orders"][0]["paidCents"] == 2800
        mobile.locator('[data-view="records"]').click()
        assert not mobile_errors, mobile_errors
        results.append({"name": "390px 手机入会、退订入口、消费和流水", "passed": True})

        desktop_overflow = page.evaluate(
            """() => ['.site-header', '.shop-panel', '.customer-directory', '.member-profile', '.action-panel']
                .map((selector) => {
                    const rect = document.querySelector(selector).getBoundingClientRect();
                    return {selector, left: rect.left, right: rect.right, viewport: window.innerWidth};
                })"""
        )
        results.append({
            "name": "桌面关键区块无横向溢出",
            "passed": all(item["left"] >= 0 and item["right"] <= item["viewport"] for item in desktop_overflow),
            "details": desktop_overflow,
        })
        mobile_overflow = mobile.evaluate(
            """() => ['.site-header', '.shop-panel', '.customer-directory', '.member-profile', '.action-panel', '.view-tabs']
                .map((selector) => {
                    const rect = document.querySelector(selector).getBoundingClientRect();
                    return {selector, left: rect.left, right: rect.right, viewport: window.innerWidth};
                })"""
        )
        results.append({
            "name": "手机关键区块无横向溢出",
            "passed": all(item["left"] >= 0 and item["right"] <= item["viewport"] for item in mobile_overflow),
            "details": mobile_overflow,
        })
        assert not errors, errors
        browser.close()

    report = {
        "generatedAt": datetime.now().astimezone().isoformat(),
        "browser": "本机 Chrome / Playwright",
        "results": results,
    }
    (EVIDENCE / "browser-test-results.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    run()
