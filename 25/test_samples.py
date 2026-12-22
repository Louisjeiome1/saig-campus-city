"""Twenty labeled fixtures created in memory. No filenames, metadata or answers are passed to OCR."""
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from pathlib import Path
import sys
import unittest

from PIL import Image, ImageDraw, ImageFont, ImageOps
from metadata import inspect_image, write_copy
from recognition import detect

ROOT = Path(__file__).resolve().parent
# design, format, size, corner/edge, mark or unrelated caption, font, short-edge fraction, light text
CASES = [
    ("江景海报", "JPEG", (1350, 900), "右下", "AI 生成", "msyhbd.ttc", .058, False),
    ("山景版画", "PNG", (740, 980), "左上", "人工智能合成", "msyhbd.ttc", .065, True),
    ("音乐请柬", "WEBP", (960, 540), "上中", "由 AI 生成", "msyh.ttc", .08, False),
    ("几何海报", "JPEG", (1200, 800), "左下", "人工智能生成", "simhei.ttf", .1, False),
    ("摄影封面", "PNG", (1080, 720), "右上", "人工智能生成", "Dengb.ttf", .068, False),
    ("透明插画", "PNG", (600, 600), "左上", "人工智能生成", "msyhbd.ttc", .16, False),
    ("山景版画", "WEBP", (1440, 960), "下中", "本图由 AI 生成", "msyh.ttc", .064, True),
    ("几何海报", "JPEG", (720, 1080), "右中", "AI 合成", "msyh.ttc", .057, False),
    ("摄影封面", "WEBP", (1120, 720), "正中", "人工智能生成", "msyhbd.ttc", .075, True),
    ("音乐请柬", "PNG", (1460, 720), "右下", "AI 生成示意图", "msyhbd.ttc", .035, True),
    ("山景版画", "JPEG", (820, 1080), "左下", "原创插画", "msyh.ttc", .07, True),
    ("几何海报", "PNG", (1080, 750), "下中", "江岸艺术展", "simkai.ttf", .065, False),
    ("摄影封面", "WEBP", (1000, 800), "右上", "SAIG 作品集", "msyhbd.ttc", .073, False),
    ("音乐请柬", "JPEG", (640, 480), "右下", "MAIN STAGE", "arialbd.ttf", .07, True),
    ("透明插画", "PNG", (540, 720), "上中", "12 月 19 日", "msyh.ttc", .06, True),
    ("山景版画", "WEBP", (720, 1100), "左中", "展厅开放", "simhei.ttf", .07, False),
    ("仅隐式标识", "JPEG", (950, 740), "右中", "墨以文化", "msyhbd.ttc", .07, False),
    ("几何海报", "WEBP", (864, 864), "正中", "版权归作者所有", "msyh.ttc", .065, True),
    ("纯色无字", "PNG", (400, 400), "无", "", "msyh.ttc", .06, False),
    ("否定语境", "JPEG", (1000, 640), "右下", "非 AI 生成", "msyhbd.ttc", .09, False),
]
TRUTH = ["found"] * 10 + ["none"] * 10


def background(design, size):
    width, height = size
    if design == "山景版画":
        with Image.open(ROOT / "samples/hills.png") as im:
            return ImageOps.fit(im, size)
    if design == "摄影封面":
        photo = Path("C:/Windows/Web/Wallpaper/ThemeA/img20.jpg")
        if photo.exists():
            with Image.open(photo) as im:
                return ImageOps.fit(im.convert("RGB"), size)
        return background("山景版画", size)
    if design == "纯色无字":
        return Image.new("RGB", size, "lavender")
    if design == "透明插画":
        im = Image.new("RGBA", size, (0, 0, 0, 0))
    else:
        im = Image.new("RGB", size, "#e4d7fb" if design == "音乐请柬" else "#ffeaa2")
    draw = ImageDraw.Draw(im)
    for n in range(7):
        x = width * (.03 + n / 8)
        y = height * (.13 + n / 14)
        draw.ellipse((x, y, x + width * .18, y + height * .27), fill=("#e67051", "#5648ac", "#228281")[n % 3])
    draw.text((width // 2, height // 3), "春日音乐会" if design == "音乐请柬" else "江岸周末",
              font=ImageFont.truetype("msyhbd.ttc", int(min(size) * .076)), anchor="mm", fill="#1a2245")
    return im


def render_case(case):
    design, kind, size, pos, caption, font, ratio, negative = case
    if design == "江景海报":
        return (ROOT / "samples/river.jpg").read_bytes()
    im = background(design, size)
    if caption:
        draw = ImageDraw.Draw(im)
        face = ImageFont.truetype(font, round(min(size)*ratio))
        left, top, right, bottom = draw.textbbox((0, 0), caption, font=face)
        w, h = right - left, bottom - top
        x = {"左": 28, "右": im.width-w-28}.get(pos[0], (im.width-w)//2)
        y = {"上": 28, "下": im.height-h-28}.get(pos[-1] if pos[0] in "左右" else pos[0], (im.height-h)//2)
        dark, light = "#1b1841", "#fffaf0"
        if design not in ("音乐请柬", "透明插画", "否定语境") or negative:
            draw.rounded_rectangle((x-15, y-14, x+w+15, y+h+14), radius=8, fill=dark if negative else light)
        draw.text((x-left, y-top), caption, font=face, fill=light if negative else dark)
    buffer = BytesIO()
    im.save(buffer, kind, quality=82)
    raw = buffer.getvalue()
    if design == "仅隐式标识":
        raw = write_copy(raw, "Demo", "Work17", "1")[0]
    return raw


def fixture(index):
    return render_case(CASES[index])


def evaluate(index):
    image, _ = inspect_image(fixture(index))
    result = detect(image)
    status = result["status"]
    print(f"{index+1:02} {CASES[index][0]} {TRUTH[index]} -> {status} {result.get('position', '')} "
          f"{result.get('percent', '')} {result.get('text', result['lines'][:3])}", flush=True)
    return result


class SampleTests(unittest.TestCase):
    def test_twenty(self):
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(evaluate, range(len(CASES))))
        correct = sum(r["status"] in ("found", "none") and expected == r["status"]
                      for r, expected in zip(results, TRUTH))
        reviews = sum(r["status"] == "review" for r in results)
        print(f"correct={correct}/20, review={reviews}, wrong={20-correct-reviews}")
        self.assertGreaterEqual(correct, 18, "原题要求至少正确 18 张，人工复核不计为答对")
        self.assertEqual(20 - correct - reviews, 0, "不允许把未知样本错误地判成有或无")
        self.assertEqual(results[16]["status"], "none")
        self.assertEqual(results[18]["status"], "none")
        self.assertEqual(results[18]["method"], "uniform")
        self.assertEqual(results[19]["status"], "review")
        self.assertTrue(results[9]["small"])
        self.assertFalse(results[8]["edge"])

    def test_extra_difficult_cases(self):
        variants = [
            ("几何海报", "JPEG", (1200, 800), "左下", "AI 合成", "simhei.ttf", .09, True),
            ("透明插画", "PNG", (600, 600), "左中", "AI 生成", "msyhbd.ttc", .08, False),
            ("透明插画", "PNG", (540, 720), "上中", "生成日期 12.19", "msyh.ttc", .06, True),
            ("山景版画", "WEBP", (720, 1100), "左中", "合成材料", "simhei.ttf", .07, False),
        ]
        for case, expected in zip(variants, ("found", "found", "none", "none")):
            with self.subTest(text=case[4]):
                image, _ = inspect_image(render_case(case))
                result = detect(image)
                print(case[4], result["status"], result.get("text"))
                self.assertEqual(result["status"], expected)


if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[1] == "--export":
        target = Path(sys.argv[2])
        target.mkdir(exist_ok=True, parents=True)
        for i, case in enumerate(CASES):
            (target / f"{i+1:02}.{case[1].lower()}").write_bytes(fixture(i))
    else:
        unittest.main()
