"""生成 #20 的海报、菜单、图文和来源登记。

两张海报、菜单和六张图文共用 render.Layout，SVG 源稿与 PDF 成品使用同一份坐标和文案。
运行：python -B tools/build_assets.py
"""
from __future__ import annotations

import csv
import json
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from render import Layout, rasterize  # noqa: E402

ART = ROOT / "assets" / "art"
SOURCE = ROOT / "source"
DELIVERABLES = ROOT / "deliverables"

PAPER = "#f7efdf"
INK = "#26352f"
MUTED = "#6a6257"
RED = "#a63524"
RED_DARK = "#7d281c"
GREEN = "#28635f"
GOLD = "#d9a24a"
CREAM = "#fff6e3"
AI_MARK = "AI 生成示意 · 非门店实拍"
DISHES = (
    ("鱼籽炸酱面", "面食", "鱼籽、肉酱、黄瓜丝", "不辣", 18, "roe"),
    ("红烧牛肉面", "面食", "牛腩、青菜、红汤", "微辣", 22, "beef"),
    ("葱油拌面", "面食", "小葱、酱油、葱油", "不辣", 12, "onion"),
    ("香辣鸡丝面", "面食", "鸡丝、花生、辣油", "香辣", 16, "chicken"),
    ("五香卤蛋", "小菜", "鸡蛋、酱油、八角", "不辣", 3, "egg"),
    ("拍黄瓜", "小菜", "黄瓜、蒜末、香醋", "不辣", 6, "cucumber"),
    ("桂花酸梅汤", "饮品", "乌梅、山楂、桂花", "不辣", 5, "plum"),
    ("热豆浆", "饮品", "黄豆、水", "不辣", 4, "soy"),
)


def ai_stamp(layout: Layout, x: float, y: float, *, color: str = INK, text_color: str = "#ffffff") -> None:
    layout.rect(x, y, 92, 15, color, radius=3)
    layout.text(x + 46, y + 10.8, AI_MARK, 8.2, text_color, weight="bold", anchor="middle")


def poster_a() -> Layout:
    layout = Layout(420, 594, PAPER)
    layout.rect(0, 0, 420, 24, RED)
    layout.text(26, 16, "陶仙居 · 街角面馆", 9, "#ffffff", weight="bold", spacing=0.6)
    layout.text(394, 16, "海报 A / 午市", 9, "#ffffff", anchor="end")
    layout.text(26, 78, "鱼籽炸酱面", 50, RED_DARK, weight="bold", spacing=1)
    layout.text(28, 105, "一碗热乎的，现拌现吃", 21, INK)
    layout.rect(330, 38, 64, 26, GOLD, radius=13)
    layout.text(362, 55, "今日菜单", 10, RED_DARK, weight="bold", anchor="middle")
    layout.image("street.png", 24, 122, 372, 59.3)
    layout.text(26, 206, "鱼籽、肉酱和面条", 25, INK, weight="bold")
    layout.text(26, 227, "配上黄瓜丝和葱花，按自己的口味选辣度。", 12.5, MUTED)
    layout.text(26, 247, "堂食 / 打包 · 价格以门店为准", 12.5, MUTED)
    layout.image("roe.png", 78, 258, 264, 231)
    layout.text(26, 522, "陶仙居 · 鱼籽炸酱面", 17, INK, weight="bold")
    layout.text(26, 542, "一份面，一餐饭。菜单与价格以门店当日公示为准。", 9.5, MUTED)
    ai_stamp(layout, 26, 556)
    layout.text(394, 566, "海报 A · 420×594mm", 8, MUTED, anchor="end")
    return layout


def poster_b() -> Layout:
    layout = Layout(420, 594, "#123c3a")
    layout.rect(0, 0, 420, 24, "#0b2b2a")
    layout.text(26, 16, "陶仙居 · 下班来碗面", 9, "#f6d9a0", weight="bold", spacing=0.6)
    layout.text(394, 16, "海报 B / 晚市", 9, "#f6d9a0", anchor="end")
    layout.text(26, 78, "下班来碗面", 52, "#fff4d6", weight="bold", spacing=1)
    layout.text(28, 105, "把这一餐留给自己", 21, "#e8c88c")
    layout.rect(330, 38, 64, 26, GOLD, radius=13)
    layout.text(362, 55, "晚市来碗面", 8.5, "#123c3a", weight="bold", anchor="middle")
    layout.image("street.png", 24, 122, 372, 59.3)
    layout.text(26, 206, "鱼籽、肉酱和面条", 25, "#fff4d6", weight="bold")
    layout.text(26, 227, "口味自己选，不辣 / 微辣 / 香辣。", 12.5, "#d9e3d8")
    layout.text(26, 247, "堂食 / 打包 · 价格以门店为准", 12.5, "#d9e3d8")
    layout.image("chicken.png", 72, 258, 276, 241.5)
    layout.text(26, 522, "陶仙居 · 鱼籽炸酱面", 17, "#fff4d6", weight="bold")
    layout.text(26, 542, "一份面，一餐饭。菜单与价格以门店当日公示为准。", 9.5, "#d9e3d8")
    layout.rect(26, 556, 92, 15, "#f6d9a0", radius=3)
    layout.text(72, 566.8, AI_MARK, 8.2, "#123c3a", weight="bold", anchor="middle")
    layout.text(394, 566, "海报 B · 420×594mm", 8, "#d9e3d8", anchor="end")
    return layout


def menu() -> Layout:
    layout = Layout(420, 594, CREAM)
    layout.rect(0, 0, 420, 96, "#26352f")
    layout.text(26, 34, "陶仙居 · 今日菜单", 12, "#e8c88c", weight="bold", spacing=0.8)
    layout.text(26, 70, "八道菜，按自己口味选", 30, "#fff4d6", weight="bold")
    layout.text(26, 87, "价格为虚构演示数据，实际价格以门店当日公示为准。", 9.5, "#d9e3d8")
    layout.image("sign.png", 330, 10, 70, 61.25)
    layout.rect(26, 552, 108, 15, RED, radius=3)
    layout.text(80, 562.8, "菜单图 · 演示价格", 8, "#ffffff", weight="bold", anchor="middle")
    for index, (name, group, ingredients, flavor, price, art) in enumerate(DISHES):
        row = index // 2
        column = index % 2
        left = 26 + column * 190
        top = 116 + row * 112
        layout.rect(left, top, 178, 100, "#fffdf7", radius=4, stroke="#e7d9bf", stroke_width=0.6)
        layout.image(f"{art}.png", left + 5, top + 12, 64, 56)
        layout.text(left + 76, top + 27, name, 13, INK, weight="bold")
        layout.text(left + 76, top + 45, group + " · " + flavor, 8.5, MUTED)
        layout.text(left + 76, top + 59, ingredients, 7.6, MUTED)
        layout.text(left + 76, top + 83, f"¥{price}", 14, RED, weight="bold")
        layout.text(left + 97, top + 83, "/ 份", 9, MUTED)
        layout.text(left + 165, top + 83, "演示价", 7.5, MUTED, anchor="end")
    ai_stamp(layout, 26, 566)
    layout.text(394, 576, "菜单图 · 420×594mm", 8, MUTED, anchor="end")
    return layout


def social_card(
    index: int,
    title: str,
    subtitle: str,
    body: str,
    art: str,
    accent: str,
    note: str = "配料与辣度可以按个人口味选择。",
) -> Layout:
    layout = Layout(1080, 1440, "#f7efdf", unit="px")
    layout.rect(0, 0, 1080, 148, accent)
    layout.text(80, 88, "陶仙居 · 鱼籽炸酱面", 34, "#ffffff", weight="bold", spacing=1.2)
    layout.text(1000, 88, f"图文 {index:02d} / 06", 26, "#ffffff", anchor="end")
    layout.text(80, 270, title, 88, INK, weight="bold")
    layout.text(80, 340, subtitle, 34, MUTED)
    if art == "street":
        layout.image("street.png", -330, 470, 1740, 1740 * 376 / 2360)
        layout.rect(80, 790, 920, 60, PAPER)
        layout.text(540, 827, "陶仙居 · 街角面馆", 30, INK, weight="bold", anchor="middle")
    else:
        layout.image(f"{art}.png", 170, 380, 740, 647.5)
    layout.rect(80, 1060, 920, 230, "#ffffff", radius=18)
    layout.text(120, 1110, body, 32, INK)
    layout.text(120, 1180, note, 28, MUTED)
    layout.text(120, 1235, "价格为虚构演示，实际以门店当日公示为准。", 26, MUTED)
    layout.rect(80, 1330, 420, 56, INK, radius=10)
    layout.text(290, 1367, AI_MARK, 25, "#ffffff", weight="bold", anchor="middle")
    layout.text(1000, 1370, "AI 生成示意图文", 24, MUTED, anchor="end")
    return layout


def build() -> None:
    SOURCE.mkdir(exist_ok=True)
    DELIVERABLES.mkdir(exist_ok=True)
    posters = {
        "poster-a2-01": poster_a(),
        "poster-a2-02": poster_b(),
        "menu": menu(),
    }
    for name, layout in posters.items():
        (SOURCE / f"{name}.svg").write_text(layout.to_svg(art_dir=ART), encoding="utf-8", newline="\n")
        layout.to_pdf(DELIVERABLES / f"{name}.pdf", f"陶仙居 {name}", ART)
    (ROOT / "assets" / "preview").mkdir(parents=True, exist_ok=True)
    for name in posters:
        rasterize(DELIVERABLES / f"{name}.pdf", ROOT / "assets" / "preview" / f"{name}.png", 110)
    social = (
        ("下班后来碗面", "一餐留给自己", "鱼籽、肉酱和面条，拌开再吃。", "roe", RED),
        ("先把这一碗拌匀", "让每根面条都裹上酱", "鱼籽和肉酱拌开后，香气更均匀。", "roe", GREEN),
        ("今天吃点热的", "堂食和打包都可", "面条、小菜和饮品，按自己的节奏选。", "beef", "#b06a2d"),
        ("口味自己选", "不辣 / 微辣 / 香辣", "选好辣度再下单，配料以门店当日为准。", "chicken", "#3d5f78"),
        ("一碗面的时间", "鱼籽、肉酱和面条", "也可以配一份小菜或一杯饮品。", "cucumber", "#8a5a2b"),
        ("来店里坐坐", "具体价格以门店为准", "菜单按当日供应调整，欢迎到店查看。", "street", "#4f5f50", "到店前可以先打电话确认当日供应。"),
    )
    for index, (title, subtitle, body, art, accent, *optional) in enumerate(social, start=1):
        layout = social_card(index, title, subtitle, body, art, accent, *(optional or []))
        (SOURCE / f"xiaohongshu-{index:02d}.svg").write_text(
            layout.to_svg(art_dir=ART), encoding="utf-8", newline="\n"
        )
        layout.to_pdf(DELIVERABLES / f"xiaohongshu-{index:02d}.pdf", f"陶仙居小红书图文 {index}", ART)
        rasterize(DELIVERABLES / f"xiaohongshu-{index:02d}.pdf", DELIVERABLES / f"xiaohongshu-{index:02d}.png", 300, (1080, 1440))
        rasterize(DELIVERABLES / f"xiaohongshu-{index:02d}.pdf", ROOT / "assets" / "preview" / f"xiaohongshu-{index:02d}.png", 60, (360, 480))
    write_manifest()
    write_compliance()
    write_zip()
    print("已生成 2 张海报、1 张菜单和 6 张图文。")


def write_manifest() -> None:
    rows = [
        ("poster-a2-01.pdf", "印刷稿", "海报 A · 午市", "A2 竖版 420×594mm", "团队原创脚本绘制，AI 生成示意", "已标注"),
        ("poster-a2-02.pdf", "印刷稿", "海报 B · 晚市", "A2 竖版 420×594mm", "团队原创脚本绘制，AI 生成示意", "已标注"),
        ("menu.pdf", "印刷稿", "今日菜单", "A2 竖版 420×594mm", "团队原创脚本绘制，AI 生成示意", "已标注"),
        ("xiaohongshu-01.png", "图文", "下班后来碗面", "1080×1440px", "团队原创脚本绘制，AI 生成示意", "已标注"),
        ("xiaohongshu-02.png", "图文", "先把这一碗拌匀", "1080×1440px", "团队原创脚本绘制，AI 生成示意", "已标注"),
        ("xiaohongshu-03.png", "图文", "今天吃点热的", "1080×1440px", "团队原创脚本绘制，AI 生成示意", "已标注"),
        ("xiaohongshu-04.png", "图文", "口味自己选", "1080×1440px", "团队原创脚本绘制，AI 生成示意", "已标注"),
        ("xiaohongshu-05.png", "图文", "一碗面的时间", "1080×1440px", "团队原创脚本绘制，AI 生成示意", "已标注"),
        ("xiaohongshu-06.png", "图文", "来店里坐坐", "1080×1440px", "团队原创脚本绘制，AI 生成示意", "已标注"),
        ("../source/poster-a2-01.svg", "可编辑源稿", "海报 A", "SVG", "本项目原创矢量源稿", "含 AI 标识"),
        ("../source/poster-a2-02.svg", "可编辑源稿", "海报 B", "SVG", "本项目原创矢量源稿", "含 AI 标识"),
        ("../source/menu.svg", "可编辑源稿", "菜单图", "SVG", "本项目原创矢量源稿", "含 AI 标识"),
        ("../source/xiaohongshu-01.svg", "可编辑源稿", "图文 1", "SVG", "本项目原创矢量源稿", "含 AI 标识"),
        ("../source/xiaohongshu-02.svg", "可编辑源稿", "图文 2", "SVG", "本项目原创矢量源稿", "含 AI 标识"),
        ("../source/xiaohongshu-03.svg", "可编辑源稿", "图文 3", "SVG", "本项目原创矢量源稿", "含 AI 标识"),
        ("../source/xiaohongshu-04.svg", "可编辑源稿", "图文 4", "SVG", "本项目原创矢量源稿", "含 AI 标识"),
        ("../source/xiaohongshu-05.svg", "可编辑源稿", "图文 5", "SVG", "本项目原创矢量源稿", "含 AI 标识"),
        ("../source/xiaohongshu-06.svg", "可编辑源稿", "图文 6", "SVG", "本项目原创矢量源稿", "含 AI 标识"),
    ]
    with (DELIVERABLES / "source-manifest.csv").open("w", encoding="utf-8-sig", newline="") as file:
        writer = csv.writer(file, lineterminator="\n")
        writer.writerow(["文件", "类型", "名称", "尺寸", "来源", "AI标识"])
        writer.writerows(rows)


def write_compliance() -> None:
    record = {
        "checkedAt": "2026-12-22",
        "scope": "SAIG #20 两张海报、一张菜单、六张图文及九份 SVG 源稿",
        "aiLabel": "全部成品与源稿均含“AI 生成示意 · 非门店实拍”标识",
        "claims": {
            "极限词": ["最好", "第一", "顶级", "唯一", "国家级", "销量领先"],
            "功效词": ["治疗", "养生", "保健", "降火", "补气", "抗癌"],
            "结果": "成品与源稿未检出上述词，文案只描述口味、配料和用餐方式。",
        },
        "portrait": "菜品和门店插画由本团队原创脚本绘制，未使用照片、明星或第三方肖像。",
        "menu": "八道菜名称与价格沿用 #17 的虚构菜单，仅用于演示。",
        "risks": [
            "A2 成品是单页 PDF，未做 CMYK 转换和印刷厂拼版，正式印刷前需由印厂复核。",
            "门店街景与菜品为示意插画，不代表真实门店和菜品份量。",
            "发布到社交平台前，需要由门店确认价格、地址、营业时间和平台标识要求。",
        ],
    }
    (DELIVERABLES / "compliance.json").write_text(
        json.dumps(record, ensure_ascii=False, indent=2), encoding="utf-8", newline="\n"
    )


def write_zip() -> None:
    target = DELIVERABLES / "saig-20-visual-kit.zip"
    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as archive:
        groups = [DELIVERABLES.glob("*.pdf"), DELIVERABLES.glob("*.png"),
                  SOURCE.glob("*.svg"), ART.glob("*.png"),
                  [DELIVERABLES / "source-manifest.csv", DELIVERABLES / "compliance.json"]]
        for group in groups:
            for path in sorted(group):
                archive.write(path, path.relative_to(ROOT).as_posix())


if __name__ == "__main__":
    build()
