"""Original Yangtze river graphic series. Rebuild ten source designs and ten trim-ready PDFs."""
from __future__ import annotations

import csv
from math import ceil, pi, sin
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, PngImagePlugin

from press import BASE, HEADERS, Job, export_pdf

# The dimensions are trim sizes. The artwork extends into the four bleed edges.
SERIES = (
    ("JA-01", 148, 100, 3, "300g 棉纸", "江  岸", "汉口沿江  /  漫游明信片", "ferry", "0D3951 F46538 F8ECCB 40A4B8"),
    ("JA-02", 100, 150, 3, "250g 哑粉纸", "桥上见", "江风与钢梁  /  夜行手册", "bridge", "142C59 EFA446 FFECD9 7B99DB"),
    ("JA-03", 90, 54, 2, "350g 白卡", "渡  口", "沿江手作  /  参展证", "sun", "12483F F3AD55 FAF3D7 74B895"),
    ("JA-04", 60, 165, 3, "300g 竹纤纸", "风起", "长江岸边  /  书签", "sail", "164060 E9A086 FAEFDC 6BABB8"),
    ("JA-05", 110, 110, 3, "哑膜不干胶", "两江", "一江一城  /  纪念贴", "waves", "2856A5 F5BC45 F1F4DA 51AFB5"),
    ("JA-06", 210, 148, 5, "200g 铜版纸", "沿江散步", "城市河流计划  /  路线折页", "bridge", "3C2856 EF5748 FFEACB B987B6"),
    ("JA-07", 120, 80, 3, "磁性贴片", "归  帆", "河港系列  /  纪念磁贴", "sail", "174053 ED643F F9F3DE 42ADA2"),
    ("JA-08", 105, 148, 3, "250g 纹理卡", "日落前", "江滩光影  /  摄影邀请卡", "sun", "493D6E FA804D FFF2D7 B19EC7"),
    ("JA-09", 180, 75, 3, "180g 米白卡", "轮渡漫游", "两岸夜游  /  活动入场券", "ferry", "164A54 FF8859 FDF0D2 5CA9AC"),
    ("JA-10", 210, 297, 3, "170g 哑粉纸", "江声入城", "城市河流计划  /  江岸图形展", "waves", "242E59 F75D41 F7E5BC 4079B7"),
)
FONTS = Path("C:/Windows/Fonts")


def design(job, title, subtitle, motif, palette):
    width, height = [ceil(mm * 320 / 25.4) for mm in job.size]
    short = min(width, height)
    ink, light, paper, water = ["#" + color for color in palette.split()]
    image = Image.new("RGB", (width, height), paper)
    pen = ImageDraw.Draw(image)
    inset = round(job.bleed / job.size[0] * width + short * .059)
    bottom = height - inset
    midline = round(.604 * height)
    radius = round(short * (.25 if height > width else .218))
    sun_x = round(width * (.54 if height > width else .695))
    sun_y = midline - round(.45 * radius)
    if motif == "waves":
        sun_x = width // 2
        sun_y -= round(short * .04)
    pen.ellipse((sun_x-radius, sun_y-radius, sun_x+radius, sun_y+radius), light)

    def polygon(points, fill):
        pen.polygon([(round(x * width), midline + round(y * short)) for x, y in points], fill)

    if motif == "bridge":
        y = midline - short * .092
        tower = round(short * .19)
        for x in (.21, .76):
            pen.rectangle((width*x-short*.013,y-tower,width*x+short*.013,midline+short*.1),ink)
        for idx in range(21):
            x = width * idx / 20
            depth = .23 * short * min(abs(idx / 20 - .21), abs(idx / 20 - .76)) / .3
            pen.line((x, y, x, y-tower+depth), ink, max(1,round(short*.003)))
        pen.line([(round(width*x/200),round(y-tower+.23*short*min(abs(x/200-.21),abs(x/200-.76))/.3))
                  for x in range(201)], ink, round(short*.009))
        pen.rectangle((0,y,width,y+short*.03),ink)
    if motif == "sail":
        polygon([(.16,.009),(.465,-.38),(.465,-.01)],ink)
        polygon([(.49,-.32),(.49,-.02),(.725,-.04)],ink)
        polygon([(.08,0),(.805,-.022),(.68,.061),(.255,.062)],water)
    if motif == "ferry":
        polygon([(.14,-.007),(.695,-.007),(.614,.08),(.202,.08)],ink)
        polygon([(.226,-.085),(.597,-.085),(.597,.01),(.226,.01)],ink)
        polygon([(.299,-.142),(.478,-.142),(.525,-.083),(.299,-.083)],ink)
        for idx in range(8):
            x = .244 + idx*.043
            polygon([(x,-.066),(x+.026,-.066),(x+.026,-.032),(x,-.032)],paper)
        polygon([(.343,-.228),(.348,-.228),(.348,-.135),(.343,-.135)],ink)
        polygon([(.348,-.228),(.396,-.21),(.348,-.19)],light)
    for idx in range(7):
        x = round((.21 + .069*idx) * width)
        y = midline - round((.16+.09*sin(.62*idx)+.023*(idx%2)) * short)
        if motif in ("bridge","ferry","sail"):
            x = round((.69+.032*idx) * width)
            y -= .083 * short
        r = short * (.019 if idx%2 else .011)
        pen.line([(x-r,y-r*.42),(x,y),(x+r,y-r*.64)], ink, max(2,round(short*.0045)))
    for idx in range(9):
        y = midline + round(height*(.016 + idx*.04))
        amplitude = short * (.034 if motif=="waves" else .016)
        points = [(round(width*i/360),y+round(amplitude*sin(2*pi*(i/360*(1.6+.09*idx)+.11*idx))))
                  for i in range(361)]
        pen.polygon(points+[(width,height),(0,height)], [water,ink,water,paper,ink,water,ink,ink,ink][idx])
        if idx < 5:
            pen.line(points, paper, max(1,round(short*.0035)))
    # The printed legend remains within the trim, including on the narrow bookmark.
    def label(x, y, value, face, size, max_width, color, anchor="lt"):
        font = ImageFont.truetype(str(FONTS / face),round(size))
        if font.getlength(value) > max_width:
            font = font.font_variant(size=max(8, int(size * max_width / font.getlength(value))))
        pen.text((x,y),value,font=font,fill=color,anchor=anchor)

    available = width - inset*2
    label(inset, inset, title, "msyhbd.ttc", .132*short, available, ink)
    label(inset, inset+.168*short, subtitle, "msyh.ttc", .038*short, available, ink)
    label(inset, bottom, "WUHAN   /   " + job.code, "arialbd.ttf", .031*short, available*.60, paper, "lb")
    label(width-inset, bottom, "AI 生成", "msyhbd.ttc", .033*short, available*.32, paper, "rb")
    return image


def main():
    src, dest = BASE / "source", BASE / "exports"
    src.mkdir(exist_ok=True)
    dest.mkdir(exist_ok=True)
    with (src/"sizes.csv").open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow(HEADERS)
        for code, width, height, bleed, material, title, sub, motif, colors in SERIES:
            job = Job.read([code, f"{code}.png", width, height, bleed, material])
            image = design(job, title, sub, motif, colors)
            info = PngImagePlugin.PngInfo()
            info.add_itxt("Description", f"AI 生成 · 江岸印务台原创插画 / {title} / {code}")
            source = src/job.file
            image.save(source, dpi=(320,320), pnginfo=info)
            writer.writerow(job.row())
            pdf, pixels, ppi = export_pdf(job, source.read_bytes())
            (dest/f"{code}.pdf").write_bytes(pdf)
            print(code, pixels, round(ppi, 2))


if __name__ == "__main__":
    main()
