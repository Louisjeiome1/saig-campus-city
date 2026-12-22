"""Local, in-memory print production shared by the browser and command line."""
from __future__ import annotations

import csv
import io
import math
import os
import re
from dataclasses import dataclass
from pathlib import Path
from zipfile import ZIP_STORED, ZipFile

BASE = Path(__file__).resolve().parent

from PIL import Image, ImageOps
from reportlab.lib.units import mm
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

MARGIN = 11.0
HEADERS = ("编号", "设计稿", "成品宽mm", "成品高mm", "出血mm", "材质")
MAX_ITEMS = 40
MAX_PIXELS = 50_000_000
MIN_PPI = 300
CODE = re.compile(r"[A-Za-z0-9一-龥][A-Za-z0-9一-龥_-]{0,23}")
RESERVED = re.compile(r"CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9]", re.I)


def load_font():
    windows = Path(os.environ.get("WINDIR", "C:/Windows")) / "Fonts"
    choices = [os.environ.get("PRINT_FONT"), windows / "Deng.ttf", windows / "msyh.ttc",
               windows / "simhei.ttf", "/System/Library/Fonts/PingFang.ttc"]
    for candidate in choices:
        if candidate and Path(candidate).is_file():
            pdfmetrics.registerFont(TTFont("LabelCN", str(candidate)))
            return
    raise RuntimeError("请以 PRINT_FONT 指定本机中文 TrueType 字体。")


def measure(raw, title, low, high):
    text = str(raw).strip()
    if not re.fullmatch(r"\d{1,4}(?:\.\d{1,2})?", text) or not low <= float(text) <= high:
        raise ValueError(f"{title}须在 {low} 至 {high} 毫米之间，最多两位小数。")
    return float(text)


@dataclass(frozen=True)
class Job:
    code: str
    file: str
    width: float
    height: float
    bleed: float
    material: str

    @classmethod
    def read(cls, values):
        if not isinstance(values, (list, tuple)) or len(values) != 6:
            raise ValueError("每行需要六列，请对照尺寸表模板。")
        code, file, width, height, bleed, material = (str(item).strip() for item in values)
        if not CODE.fullmatch(code) or RESERVED.fullmatch(code):
            raise ValueError("编号应使用 1 至 24 个中文、英文字母、数字、短横或下划线，首字为文字或数字。")
        if not re.fullmatch(r'[^\\/:*?"<>|\x00-\x1f]{1,110}\.(?:jpe?g|png)', file, re.I):
            raise ValueError("设计稿请填写 PNG 或 JPEG 文件名。")
        if not re.fullmatch(r"[0-9a-zA-Z一-龥 ，、（）()/·.×+%-]{1,36}", material) or material[0] in "+-":
            raise ValueError("材质请使用 1 至 36 个汉字、字母、数字或常用标点。")
        return cls(code, file, measure(width, "宽", 30, 2400), measure(height, "高", 30, 2400),
                   measure(bleed, "出血", 1, 10), material)

    @property
    def size(self):
        return self.width + 2 * self.bleed, self.height + 2 * self.bleed

    def row(self):
        return [self.code, self.file, f"{self.width:g}", f"{self.height:g}", f"{self.bleed:g}", self.material]

    def inspect(self, pixels):
        width, height = self.size
        ppi = min(pixels[0] / width, pixels[1] / height) * 25.4
        if ppi < MIN_PPI - 1e-6:
            raise ValueError(f"{self.code} 只有 {math.floor(ppi)} ppi，含出血至少需 "
                             f"{math.ceil(width * MIN_PPI / 25.4)} × {math.ceil(height * MIN_PPI / 25.4)} 像素。")
        return ppi


def parse_jobs(rows):
    if not isinstance(rows, list) or not 1 <= len(rows) <= MAX_ITEMS:
        raise ValueError(f"请提供 1 至 {MAX_ITEMS} 行物料。")
    known = set()
    jobs = []
    for line, row in enumerate(rows, start=2):
        try:
            job = Job.read(row)
            if job.code.casefold() in known:
                raise ValueError(f"编号 {job.code} 重复。")
        except ValueError as exc:
            raise ValueError(f"表格第 {line} 行，{exc}") from None
        known.add(job.code.casefold())
        jobs.append(job)
    return jobs


def read_csv(raw):
    try:
        rows = list(csv.reader(io.StringIO(raw.decode("utf-8-sig"), newline=""), strict=True))
    except (UnicodeError, csv.Error):
        raise ValueError("请使用 UTF-8 编码的 CSV，检查引号是否成对。") from None
    if not rows or tuple(field.strip() for field in rows[0]) != HEADERS:
        raise ValueError("表头与模板不一致，请下载尺寸表并按原顺序填写。")
    return parse_jobs([row for row in rows[1:] if row])


def decode_image(raw):
    try:
        with Image.open(io.BytesIO(raw), formats=("JPEG", "PNG")) as src:
            if src.width * src.height > MAX_PIXELS or getattr(src, "n_frames", 1) != 1:
                raise ValueError("每幅设计稿须为单帧，且不超过 5000 万像素。")
            picture = ImageOps.exif_transpose(src)
            if "A" in picture.getbands() or "transparency" in picture.info:
                rgba = picture.convert("RGBA")
                rgb = Image.new("RGB", picture.size, "white")
                rgb.paste(rgba, mask=rgba.getchannel("A"))
                return rgb
            return picture.convert("RGB")
    except (OSError, Image.DecompressionBombError, SyntaxError):
        raise ValueError("无法读入图片，请检查 PNG 或 JPEG 文件是否完整。") from None


def draw_label(pdf, text, x, y, width):
    font = "LabelCN"
    if any(ord(c) not in pdfmetrics.getFont(font).face.charWidths for c in text):
        raise ValueError("标注含当前字体无法显示的字符，请更换文字或字体。")
    size = min(9, width / pdfmetrics.stringWidth(text, font, 1))
    if size < 5:
        raise ValueError("标注过长，请缩短材质或编号。")
    pdf.setFont(font, size)
    pdf.drawCentredString(x, y - size * .34, text)


def export_pdf(job, raw):
    """Scale uniformly to cover the entire BleedBox, then clip excess at the centre."""
    image = decode_image(raw)
    ppi = job.inspect(image.size)
    width, height = (value * mm for value in job.size)
    margin = MARGIN * mm
    inset = margin + job.bleed * mm
    paper = width + 2 * margin, height + 2 * margin
    trim = (inset, inset, paper[0] - inset, paper[1] - inset)
    bleed = (margin, margin, paper[0] - margin, paper[1] - margin)
    output = io.BytesIO()
    pdf = canvas.Canvas(output, pagesize=paper, trimBox=trim, bleedBox=bleed,
                        pageCompression=1, invariant=1, pdfVersion=(1, 7))
    pdf.setTitle(f"{job.code} / {job.material}")
    pdf.setAuthor("江岸印务台")
    pdf.setSubject(f"Trim {job.width:g} x {job.height:g} mm, bleed {job.bleed:g} mm")
    pdf.saveState()
    path = pdf.beginPath()
    path.rect(margin, margin, width, height)
    pdf.clipPath(path, stroke=0)
    scale = max(width / image.width, height / image.height)
    drawn_w, drawn_h = image.width * scale, image.height * scale
    pdf.drawImage(ImageReader(image), (paper[0] - drawn_w) / 2, (paper[1] - drawn_h) / 2, drawn_w, drawn_h)
    pdf.restoreState()
    pdf.setStrokeColorCMYK(0, 0, 0, 1)
    pdf.setLineWidth(.3)
    for x in (trim[0], trim[2]):
        pdf.line(x, 2 * mm, x, margin - mm)
        pdf.line(x, paper[1] - 2 * mm, x, paper[1] - margin + mm)
    for y in (trim[1], trim[3]):
        pdf.line(2 * mm, y, margin - mm, y)
        pdf.line(paper[0] - 2 * mm, y, paper[0] - margin + mm, y)
    pdf.setFillColorCMYK(0, 0, 0, 1)
    draw_label(pdf, f"{job.code}  /  {job.material}", paper[0] / 2, paper[1] - margin / 2, job.width * mm - 4 * mm)
    draw_label(pdf, f"{job.width:g} × {job.height:g} mm   出血 {job.bleed:g} mm   {int(ppi)} ppi",
               paper[0] / 2, margin / 2, job.width * mm - 4 * mm)
    pdf.showPage()
    pdf.save()
    return output.getvalue(), image.size, ppi


def export_batch(jobs, assets):
    output = io.BytesIO()
    log = io.StringIO(newline="")
    writer = csv.writer(log)
    writer.writerow((*HEADERS, "像素宽", "像素高", "有效ppi", "交付文件"))
    with ZipFile(output, "w", ZIP_STORED) as bundle:
        for job in jobs:
            if job.file not in assets:
                raise ValueError(f"缺少 {job.file}，请补选设计稿。")
            name = job.code + ".pdf"
            pdf, pixels, ppi = export_pdf(job, assets[job.file])
            bundle.writestr(name, pdf)
            row = [("'" + cell if cell.startswith(("=", "+", "-", "@")) else cell) for cell in job.row()]
            writer.writerow((*row, *pixels, math.floor(ppi), name))
        bundle.writestr("印前清单.csv", log.getvalue().encode("utf-8-sig"))
    return output.getvalue()


load_font()
