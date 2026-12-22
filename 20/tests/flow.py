from playwright.sync_api import expect


def demo(page, capture):
    expect(page.locator(".poster-card")).to_have_count(2)
    expect(page.get_by_text("420 × 594 mm").first).to_be_visible()
    expect(page.get_by_role("link", name="下载整包")).to_be_visible()
    capture(
        page,
        "完整交付清单",
        "页面列出两张不同的 A2 海报，每张都提供 PDF 和 SVG 下载，整包入口固定在页首。",
        True,
    )

    with page.expect_download() as download:
        page.locator(".poster-card").nth(0).get_by_role("link", name="下载 PDF").click()
    assert download.value.suggested_filename == "poster-a2-01.pdf"
    capture(
        page,
        "下载海报",
        "点击海报 A 的下载按钮，浏览器实际收到 poster-a2-01.pdf 文件。",
        True,
    )

    with page.expect_download() as download:
        page.locator(".poster-card").nth(0).get_by_role("link", name="下载 SVG").click()
    assert download.value.suggested_filename == "poster-a2-01.svg"

    page.locator(".poster-frame").first.click()
    expect(page.locator("dialog")).to_be_visible()
    capture(page, "放大预览", "点击海报进入大图预览，方便核对文字和菜品主体。", False)
    page.get_by_role("button", name="关闭").click()
    expect(page.locator("dialog")).not_to_be_visible()

    page.get_by_role("button", name="菜单").click()
    expect(page.locator(".dish-list li")).to_have_count(8)
    with page.expect_download() as download:
        page.get_by_role("link", name="下载菜单 PDF").click()
    assert download.value.suggested_filename == "menu.pdf"
    capture(page, "菜单与价格", "菜单页列出八道演示菜，价格与 #17 的虚构菜单一致。", False)

    page.get_by_role("button", name="小红书图文").click()
    expect(page.locator(".social-card")).to_have_count(6)
    page.set_viewport_size({"width": 390, "height": 844})
    expect(page.locator(".social-card").first).to_be_visible()
    with page.expect_download() as download:
        page.locator(".social-card").nth(5).get_by_role("link", name="下载 PNG").click()
    assert download.value.suggested_filename == "xiaohongshu-06.png"
    capture(page, "手机查看图文", "手机宽度下六张图文仍可逐张查看并下载。", False)
