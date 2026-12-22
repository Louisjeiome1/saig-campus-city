"""重绘 #20 使用的菜品与门店插画。

菜品沿用本团队 #17 的绘制逻辑。
门店街景沿用本团队 #19 的线稿参数并提高分辨率。
运行：python -B tools/draw_art.py
"""
from __future__ import annotations

import random
from math import cos, pi, sin
from pathlib import Path


from PIL import Image, ImageChops, ImageDraw, ImageFont  # noqa: E402

ART = Path(__file__).resolve().parents[1] / "assets" / "art"
SCALE = 6
random.seed(18317)


class DishArt:
    """按 240×210 的设计坐标绘制一道菜。"""

    def __init__(self) -> None:
        self.image = Image.new("RGBA", (240 * SCALE, 210 * SCALE))
        self.draw = ImageDraw.Draw(self.image)

    def point(self, point):
        return tuple(round(value * SCALE) for value in point)

    def oval(self, x, y, w, h, color, edge=None, border=1):
        self.draw.ellipse(
            [self.point((x - w, y - h)), self.point((x + w, y + h))],
            fill=color,
            outline=edge,
            width=round(border * SCALE),
        )

    def poly(self, points, color, edge=None, border=1):
        vertices = [self.point(point) for point in points]
        self.draw.polygon(vertices, color)
        if edge:
            self.draw.line(vertices + [vertices[0]], edge, width=round(border * SCALE), joint="curve")

    def line(self, points, color, width=1):
        self.draw.line([self.point(point) for point in points], color, width=round(width * SCALE), joint="curve")

    def arc(self, x, y, w, h, start, end, color, width=1):
        self.draw.arc(
            [self.point((x - w, y - h)), self.point((x + w, y + h))],
            start,
            end,
            color,
            round(width * SCALE),
        )

    def bean(self, x, y, w, h, color, border=None, border_width=1, rough=0.11):
        points = []
        for index in range(20):
            angle = index * pi / 10
            wobble = 1 + random.uniform(-rough, rough)
            points.append((x + w * wobble * cos(angle), y + h * wobble * sin(angle)))
        self.poly(points, color, border, border_width)

    def start(self) -> None:
        self.image = Image.new("RGBA", (240 * SCALE, 210 * SCALE))
        self.draw = ImageDraw.Draw(self.image)
        self.oval(121, 182, 88, 12, "#92562f1b")
        self.oval(118, 180, 66, 10, "#77442224")

    def save(self, name: str) -> None:
        self.image.resize((720, 630), Image.Resampling.LANCZOS).save(ART / f"{name}.png", optimize=True)

    def bowl(self, colors, y=90, h=46, bottom=178, width=102) -> None:
        main, dark, light = colors
        self.oval(120, bottom - 2, 45, 10, "#fff8dd", "#522d21", 2.2)
        self.arc(120, bottom - 3, 42, 8, 0, 180, dark, 2)
        edge = [
            (120 + width * cos(a * pi / 70), y + (bottom - y) * sin(a * pi / 70) ** 0.82)
            for a in range(71)
        ]
        self.poly(edge, main, "#522d21", 2.5)
        for index in range(3):
            self.arc(120, y, width - 2 - index * 1.6, bottom - y - 2 - index * 1.8, 16, 151, dark, 2.4)
        self.arc(120, y, width - 3, bottom - y - 4, 116, 166, light, 3)
        self.arc(120, y, width - 7, bottom - y - 11, 49, 130, "#fff8dd", 2.1)
        for index in range(-4, 5):
            x = index * 19
            factor = (1 - (x / width) ** 2) ** 0.5
            a = 120 + x
            b = y + (h + 15) * factor
            self.poly([(a - 5 * factor, b), (a, b - 4.3 * factor), (a + 5 * factor, b), (a, b + 4.3 * factor)], "#f5deac")
            self.oval(a, b, 1.4, 1.4, light)
        self.oval(120, y, width + 1, h + 1, "#fff8dd", "#522d21", 2.5)
        self.oval(120, y, width - 5, h - 4, "#f5deac", dark, 1.7)
        self.arc(120, y, width - 10, h - 7, 196, 343, "#ce9653", 3)
        self.arc(120, y + 4, width + 1, h + 1, 9, 170, "#f5deac", 1.7)

    def strips(self, x, y, count, palette, dx=-20, dy=-17) -> None:
        for index in range(count):
            u = x + index * 2.8 + random.uniform(-3, 3)
            v = y + random.uniform(-4, 4)
            a = u + dx + random.uniform(-3, 3)
            b = v + dy + random.uniform(-6, 6)
            self.line([(u, v), (a, b)], palette[0], 5.2)
            self.line([(u, v), (a, b)], random.choice(palette[1:]), 3)

    def spring(self, x, y) -> None:
        self.oval(x, y, 3.6, 2.5, "#56802d", "#325325", 0.7)
        self.oval(x + 0.2, y - 0.1, 1.7, 1.1, "#d8e675")

    def greens(self, x, y) -> None:
        for index in range(5):
            angle = index * 0.48 - 2.8
            u = x + cos(angle) * 20
            v = y + sin(angle) * 19
            self.bean(u, v, 10, 7, random.choice(["#5c882c", "#70a540", "#7db340"]), "#364e23", 1)
            self.line([(x, y), (u, v)], "#c1d970", 2)

    def noodles(self, beef: bool) -> None:
        self.oval(120, 90, 91, 36, "#9d3920" if beef else "#dc8a32", "#8d431a")
        for _ in range(42):
            u = random.uniform(-64, 64)
            v = (1 - (u / 71) ** 2) ** 0.5 * random.uniform(-21, 21)
            angle = random.uniform(-0.5, 0.5)
            path = []
            for index in range(55):
                radius = 2 * pi * index / 54
                x = cos(radius) * (17 + 3 * sin(3 * radius))
                y = sin(radius) * 10 + sin(4 * radius) * 1.8
                path.append(
                    (
                        120 + u + x * cos(angle) - y * sin(angle),
                        90 + v + y * cos(angle) + x * sin(angle),
                    )
                )
            self.line(path, "#b06023", 5.4)
            self.line(path, random.choice(["#f6b549", "#ffcf68", "#f4b747"]), 3.8)
            self.line([(x, y - 0.7) for x, y in path], "#ffe498", 1.2)

    def sesame(self, count: int) -> None:
        for _ in range(count):
            x = random.uniform(-65, 65)
            y = 85 + (1 - (x / 72) ** 2) ** 0.5 * random.uniform(-23, 21)
            self.line([(120 + x, y), (122 + x, y - 1.5)], "#ffefaf", 1.2)

    def egg(self, x, y, radius: float) -> None:
        self.oval(x, y, radius, radius * 0.76, "#a45623", "#522d21", 1.5)
        self.oval(x, y - 3, radius - 2, radius * 0.69, "#fff0b6", "#e5b257", 1)
        self.oval(x, y - 3, radius * 0.60, radius * 0.43, "#f9951e", "#cd6714", 1)
        self.arc(x, y - 2, radius * 0.47, radius * 0.36, 195, 295, "#ffcb44", 3)

    def greens_topping(self, x, y, count=16) -> None:
        for _ in range(count):
            self.spring(x + random.uniform(-18, 18), y + random.uniform(-7, 7))


def draw_dish(key: str, colors) -> None:
    art = DishArt()
    art.start()
    art.bowl(colors)
    art.noodles(key == "beef")
    if key == "roe":
        art.strips(158, 92, 12, ["#2f6032", "#83a94a", "#cfda6d", "#70a73c"], 13, -32)
        art.strips(60, 89, 9, ["#a74c1e", "#e87728", "#ffac31"], -2, -22)
        for _ in range(70):
            x = random.uniform(-38, 38)
            y = (1 - (x / 39) ** 2) ** 0.5 * random.uniform(-21, 20)
            art.bean(
                113 + x,
                83 + y,
                random.uniform(5, 11),
                6,
                random.choice(["#863313", "#ae471e", "#883113", "#6e2e17"]),
                "#642617",
                0.9,
            )
        for _ in range(65):
            x = random.uniform(-22, 22)
            y = (1 - (x / 24) ** 2) ** 0.5 * random.uniform(-12, 12)
            art.oval(
                112 + x,
                67 + y,
                3.8,
                3.4,
                random.choice(["#f87319", "#fc9921", "#e94e0e"]),
                "#962d0f",
                0.8,
            )
            art.oval(111 + x, 66 + y, 1.3, 1, "#ffeb94")
        art.greens_topping(80, 99)
        art.greens_topping(151, 93, 7)
        for index in range(4):
            u = 95 + index * 6
            path = [(u + 3 * sin(0.15 * t), 75 - t) for t in range(48 - index * 2)]
            art.line(path, "#994719", 6)
            art.line(path, "#ffc354", 4)
            art.line([(x - 1, y) for x, y in path], "#ffedaa", 1.5)
        for index in range(2):
            art.poly(
                [
                    (88, 33 + 10 * index),
                    (212, 3 + 5 * index),
                    (214, 9 + 6 * index),
                    (88, 36 + 10 * index),
                ],
                "#af5425",
                "#522d21",
                1.6,
            )
    elif key == "beef":
        art.greens(154, 78)
        art.greens(180, 86)
        art.egg(64, 77, 22)
        for x, y in [(100, 62), (135, 70), (94, 90), (120, 97), (154, 95), (114, 79)]:
            art.bean(x, y, 19, 13, "#833319", "#5d281a", 1.7, 0.2)
            art.bean(x - 1, y - 3, 16, 10, "#b75327", "#803015", 1.1, 0.23)
            art.arc(x, y - 3, 12, 7, 190, 350, "#e29a55", 2.5)
            art.line([(x - 8, y), (x - 3, y + 2), (x + 4, y - 2), (x + 10, y)], "#833319", 1.6)
        art.greens_topping(119, 83)
    elif key == "onion":
        art.egg(76, 78, 24)
        for _ in range(28):
            x = random.uniform(89, 145)
            y = random.uniform(70, 99)
            art.line(
                [(x - 10, y + 3), (x, y), (x + 21, y + random.randint(-16, 10))],
                random.choice(["#513018", "#763817", "#3f6618", "#a05321"]),
                random.uniform(1.5, 3.5),
            )
        art.greens_topping(143, 78, 32)
        art.greens_topping(117, 91)
        art.greens_topping(158, 97)
    else:
        art.strips(154, 84, 10, ["#2f6032", "#83a94a", "#cfda6d", "#70a73c"], 13, -29)
        for index in range(3):
            art.strips(
                87,
                85 + index * 11,
                18,
                ["#b16b30", "#ffe6a1", "#ecac62", "#ffd598"],
                random.uniform(-36, 35),
                -24,
            )
        for _ in range(26):
            x = random.uniform(66, 165)
            y = random.uniform(67, 101)
            art.oval(x, y, 4.2, 3, random.choice(["#ad4018", "#db3513", "#ff6e20"]), "#8c2b13")
        art.greens_topping(141, 82)
    art.sesame(32)
    if key != "roe":
        for index in (-1, 0, 1):
            path = [
                (119 + index * 25 + 4 * sin(t * 0.14 + index), 40 - t)
                for t in range(31 - abs(index) * 7)
            ]
            art.line(path, "#b4764680", 3.4)
    art.save(key)


def draw_side(key: str) -> None:
    art = DishArt()
    art.start()
    art.bowl(("#28716d", "#164f4f", "#47988b") if key == "egg" else ("#315b80", "#213955", "#557d9b"),
             y=116, h=42, bottom=174, width=96)
    if key == "egg":
        for x, y in [(83, 93), (134, 87), (175, 109)]:
            art.oval(x, y, 33, 30, "#aa4e17", "#522d21", 2)
            art.oval(x - 2, y - 6, 28, 23, "#cf732a")
            art.arc(x - 5, y - 6, 21, 17, 205, 273, "#ffd185", 4)
        art.egg(101, 116, 40)
        art.egg(151, 121, 33)
        art.greens_topping(80, 125, 9)
    else:
        for row in range(3):
            for column in range(4):
                x = 61 + 32 * column + random.randint(-7, 7)
                y = 80 + 20 * row + random.randint(-7, 7)
                art.poly(
                    [
                        (x - 19, y + 2),
                        (x + 4, y - 21),
                        (x + 30, y - 14),
                        (x + 24, y + 7),
                        (x + 3, y + 19),
                        (x - 19, y + 14),
                    ],
                    "#447531",
                    "#234323",
                    1.3,
                )
                art.poly([(x - 17, y + 2), (x + 6, y - 19), (x + 27, y - 14), (x + 2, y + 6)], "#aed052")
                art.bean(x - 6, y + 8, 13, 10, "#dbea88", "#496d20", 1)
                art.line([(x - 13, y + 7), (x, y + 10)], "#9fc557", 2)
        for _ in range(26):
            x = random.uniform(54, 181)
            y = random.uniform(68, 129)
            art.oval(x, y, 4.4, 3.2, random.choice(["#ce3218", "#fff5b2", "#f9c34e"]), "#a04a14")
    art.sesame(20)
    art.save(key)


def draw_drink(key: str) -> None:
    art = DishArt()
    art.start()
    color, shade, lit = ("#8f3024", "#562127", "#d16732") if key == "plum" else ("#fae6b4", "#c69661", "#fff6d8")
    art.poly([(57, 51), (183, 51), (170, 166), (70, 166)], "#fff4da", "#522d21", 2.3)
    art.oval(120, 166, 50, 16, "#fff4da", "#522d21", 2.3)
    art.poly([(61, 58), (179, 58), (167, 161), (73, 161)], shade)
    art.oval(120, 161, 47, 14, shade)
    art.poly([(65, 62), (172, 62), (161, 159), (77, 159)], color)
    art.oval(120, 158, 41, 11, color)
    art.oval(120, 51, 63, 20, "#fff4da", "#522d21", 2.2)
    art.oval(120, 52, 58, 16, lit, shade, 1.6)
    if key == "plum":
        for x, y in ((87, 52), (120, 45), (151, 49)):
            art.poly(
                [(x - 13, y - 9), (x + 6, y - 10), (x + 13, y + 3), (x - 4, y + 8), (x - 12, y + 5)],
                "#efa260",
                "#8e3720",
            )
            art.line([(x - 10, y + 2), (x - 11, y - 7), (x + 3, y - 8)], "#ffefbb", 2.5)
        for _ in range(18):
            art.oval(random.randint(75, 162), random.randint(47, 61), 2.6, 1.9, "#fbd75d")
        art.line([(146, 54), (165, 15), (197, 9)], "#522d21", 9)
        art.line([(146, 54), (165, 15), (197, 9)], "#ed8c30", 5)
    else:
        for _ in range(22):
            art.oval(random.randint(78, 158), random.randint(43, 60), 3, 1.9, "#fffbde", "#dcbe84", 0.9)
    art.line([(72, 74), (79, 138)], "#ffecc0", 3.4)
    art.line([(166, 83), (159, 148)], lit, 2.4)
    art.oval(120, 119, 28, 29, "#fff8dd", "#522d21", 1.4)
    art.oval(120, 119, 24, 25, None, "#ae492b", 1.2)
    for index in range(5):
        angle = 2 * pi * index / 5
        art.oval(120 + 10 * cos(angle), 119 + 10 * sin(angle), 6, 6, "#c44724" if key == "plum" else "#6c9a38")
    art.oval(120, 119, 5, 5, "#ffbe37")
    art.save(key)


def draw_sign() -> None:
    art = DishArt()
    art.start()
    gold = "#ffdc91"
    for y in (73, 85):
        art.line([(99, y), (209, y - 54)], gold, 8)
    for index in range(3):
        art.line(
            [(104 + 13 * index + 3 * sin(0.17 * j), 75 + j - index * 6) for j in range(41 + index * 6)],
            gold,
            6.5,
        )
    art.arc(115, 110, 86, 64, 0, 180, gold, 9)
    art.line([(23, 110), (207, 110)], gold, 9)
    art.line([(79, 184), (151, 184)], gold, 9)
    art.arc(115, 110, 64, 43, 100, 164, gold, 5)
    art.save("sign")


def draw_street() -> None:
    random.seed(2017)
    scale = 12
    width, height = 590, 94
    image = Image.new("RGBA", (width * scale, height * scale))
    draw = ImageDraw.Draw(image)
    ink, red, sand, light, tile = "#9b5736", "#b63820", "#f6e2c0", "#fff9ed", "#d2a17a"
    font = ImageFont.truetype("C:/Windows/Fonts/simkai.ttf", 17 * scale)

    def xy(point):
        return tuple(round(value * scale) for value in point)

    def line(*points, color=ink, stroke=1.1):
        draw.line([xy(point) for point in points], fill=color, width=round(stroke * scale), joint="curve")

    def poly(points, fill=light, color=ink, stroke=1.1):
        vertices = [xy(point) for point in points]
        draw.polygon(vertices, fill)
        if color:
            line(*points, points[0], color=color, stroke=stroke)

    def box(x, y, x_end, y_end, fill=light, color=ink, stroke=1):
        poly([(x, y), (x_end, y), (x_end, y_end), (x, y_end)], fill, color, stroke)

    def oval(x, y, a, b, fill=None, color=ink, stroke=1):
        draw.ellipse([xy((x - a, y - b)), xy((x + a, y + b))], fill, color, round(scale * stroke))

    def curve(a, b, end, color=ink, stroke=1):
        line(
            *[
                tuple((1 - t) ** 2 * x + 2 * t * (1 - t) * y + t * t * z for x, y, z in zip(a, b, end))
                for t in [index / 21 for index in range(22)]
            ],
            color=color,
            stroke=stroke,
        )

    def roof(x, x_end, y, height_value):
        def base(t):
            return y + height_value * (0.67 + 0.33 * sin(pi * t))

        def upper(t):
            return y + 2 * sin(pi * t)

        a = [(x + 12 + (x_end - x - 24) * t, upper(t)) for t in [index / 60 for index in range(61)]]
        b = [(x + (x_end - x) * t, base(t)) for t in [index / 60 for index in range(61)]]
        poly(a + list(reversed(b)), sand)
        line(*[(u, v + 2.4) for u, v in b], stroke=1.5)
        for index in range(int((x_end - x) / 4)):
            t = index / int((x_end - x) / 4)
            v = base(t)
            line((x + (x_end - x) * t, v), (x + 12 + (x_end - x - 24) * t, upper(t) + 3), stroke=0.45)
        line((x + 12, upper(0)), (x_end - 12, upper(1)), stroke=1.1)
        for t in (0.18, 0.5, 0.82):
            u = x + (x_end - x) * t
            poly(
                [
                    (u - 8, base(t) - 2),
                    (u, base(t) - 10),
                    (u + 8, base(t) - 2),
                    (u + 5, base(t) + 1),
                    (u - 5, base(t) + 1),
                ],
                sand,
                stroke=0.5,
            )

    def lamp(x, y):
        line((x, y - 10), (x, y), stroke=0.8)
        oval(x, y + 8, 6, 8, red, red, 0.8)
        line((x - 7, y + 3), (x + 7, y + 3), stroke=0.7)
        line((x - 7, y + 13), (x + 7, y + 13), stroke=0.7)
        for offset in (-3, 0, 3):
            line((x + offset, y + 16), (x + offset, y + 23), color="#d8a25b", stroke=0.7)

    def pot(x, y):
        poly([(x - 8, y - 11), (x + 8, y - 11), (x + 6, y), (x - 6, y)], "#c98a5c", stroke=0.8)
        for angle in (-1, -0.4, 0.4, 1):
            curve((x, y - 12), (x + 12 * angle, y - 24), (x + 16 * angle, y - 20 + abs(angle) * 6), color="#58713c", stroke=2.2)
        line((x, y - 11), (x, y - 20), color="#58713c", stroke=1.6)

    def bike(x, y):
        oval(x - 20, y - 9, 11, 11, None, ink, 1)
        oval(x + 22, y - 9, 11, 11, None, ink, 1)
        line((x - 20, y - 9), (x - 6, y - 27), (x + 4, y - 9), (x - 20, y - 9), stroke=1)
        line((x - 6, y - 27), (x + 14, y - 27), (x + 22, y - 9), stroke=1)
        line((x + 4, y - 9), (x + 14, y - 27), stroke=1)
        line((x - 9, y - 30), (x - 3, y - 30), stroke=1.4)
        line((x + 13, y - 30), (x + 19, y - 29), stroke=1.4)
        oval(x + 4, y - 9, 2.5, 2.5, ink, ink, 0.5)
        oval(x - 6, y - 27, 4, 2, sand, ink, 0.7)

    box(0, 0, width, height, "#fffdf7", None, 0)
    for x, x_end, y, h in ((10, 150, 44, 9), (30, 135, 32, 13), (360, 585, 45, 8), (390, 570, 32, 13)):
        roof(x, x_end, y, h)
        box(x + 16, y + h, x_end - 16, 88, light, ink, 1)
        for window in range(int((x_end - x - 40) / 34)):
            wx = x + 26 + window * 34
            box(wx, y + h + 12, wx + 24, 78, "#fff6e6", ink, 0.8)
            line((wx + 12, y + h + 12), (wx + 12, 78), stroke=0.6)
            line((wx, y + h + 30), (wx + 24, y + h + 30), stroke=0.6)
    roof(145, 365, 8, 22)
    box(160, 30, 350, 90, light, ink, 1.2)
    for wx in (172, 220, 292, 324):
        box(wx, 48, wx + 26, 84, "#fff6e6", ink, 0.9)
        line((wx + 13, 48), (wx + 13, 84), stroke=0.7)
        line((wx, 60), (wx + 26, 60), stroke=0.7)
    box(253, 19, 337, 42, light, ink, 1.7)
    box(255, 21, 335, 40, "#fff1da", red, 0.85)
    for x, char in zip((273, 295, 317), "陶仙居"):
        draw.text(xy((x, 30)), char, font=font, fill="#94341f", anchor="mm")
    for x in (218, 372):
        lamp(x, 53)
    for index in range(5):
        x = 279 + index * 6.4
        poly([(x, 50), (x + 6, 50), (x + 6, 59), (x + 3, 60), (x, 59)], "#cb6040", red, 0.54)
    for x in (201, 212, 377, 390, 128, 461):
        pot(x, 85)
    bike(155, 77)
    line((248, 85), (254, 64), (265, 64), (270, 85), stroke=1.7)
    poly([(253, 64), (266, 64), (264, 83), (250, 83)], light)
    draw.text(xy((258, 73)), "面", font=font, fill=red, anchor="mm")
    for x, y in ((94, 19), (112, 14), (488, 12)):
        curve((x, y), (x + 4, y - 1), (x + 6, y + 3), stroke=1.2)
        curve((x + 6, y + 3), (x + 8, y - 2), (x + 13, y - 2), stroke=1.2)
    for x in (109, 194, 331, 412, 474):
        line((x, 89), (x + random.randint(9, 32), 89), color=tile, stroke=0.9)
    image.resize((width * 4, height * 4), Image.Resampling.LANCZOS).save(ART / "street.png", optimize=True)


def main() -> None:
    ART.mkdir(parents=True, exist_ok=True)
    red = ("#be3424", "#8d2d20", "#ea5837")
    green = ("#28716d", "#164f4f", "#47988b")
    blue = ("#315b80", "#213955", "#557d9b")
    for key, colors in (("roe", red), ("beef", green), ("onion", blue), ("chicken", red)):
        draw_dish(key, colors)
    draw_side("egg")
    draw_side("cucumber")
    draw_drink("plum")
    draw_drink("soy")
    draw_sign()
    draw_street()
    print(f"绘制完成：{ART}")


if __name__ == "__main__":
    main()
