"""#20 的共用版式模型。

同一份布局同时输出可编辑 SVG 与印刷 PDF，源稿和成品共用坐标与文案。
坐标原点在左上角，单位由 unit 指定：印刷稿用毫米，社交图文用像素。
"""
from __future__ import annotations

from base64 import b64encode
from pathlib import Path
from xml.sax.saxutils import escape


from PIL import Image  # noqa: E402
from reportlab.lib.colors import HexColor  # noqa: E402
from reportlab.lib.utils import ImageReader  # noqa: E402
from reportlab.pdfbase import pdfmetrics  # noqa: E402
from reportlab.pdfbase.ttfonts import TTFont  # noqa: E402
from reportlab.pdfgen import canvas  # noqa: E402

PT_PER_MM = 72 / 25.4
FONT_FILES = {
    "regular": ("msyh.ttc", "Microsoft YaHei", 400),
    "bold": ("msyhbd.ttc", "Microsoft YaHei", 700),
}
_READERS: dict[str, ImageReader] = {}


def _register_fonts() -> None:
    for name, (filename, _, _) in FONT_FILES.items():
        registered = "YaHei" if name == "regular" else "YaHeiBold"
        if registered not in pdfmetrics.getRegisteredFontNames():
            pdfmetrics.registerFont(
                TTFont(registered, str(Path("C:/Windows/Fonts") / filename), subfontIndex=0)
            )


def _reader(path: Path) -> ImageReader:
    key = str(path)
    if key not in _READERS:
        _READERS[key] = ImageReader(key)
    return _READERS[key]


class Layout:
    """一张版面的绘制指令集合。"""

    def __init__(self, width: float, height: float, background: str, unit: str = "mm"):
        self.width = width
        self.height = height
        self.background = background
        self.unit = unit
        self.items: list[tuple] = []

    def rect(self, x, y, w, h, fill, *, radius=0, stroke=None, stroke_width=0.5):
        self.items.append(("rect", x, y, w, h, fill, radius, stroke, stroke_width))

    def circle(self, cx, cy, r, fill, *, stroke=None, stroke_width=0.5):
        self.items.append(("circle", cx, cy, r, fill, stroke, stroke_width))

    def line(self, x1, y1, x2, y2, color, width=0.5):
        self.items.append(("line", x1, y1, x2, y2, color, width))

    def text(self, x, y, value, size, color, *, weight="regular", anchor="start", spacing=0):
        self.items.append(("text", x, y, value, size, color, weight, anchor, spacing))

    def image(self, filename, x, y, w, h):
        self.items.append(("image", filename, x, y, w, h))

    def to_svg(self, image_prefix: str = "../assets/art/", *, art_dir: Path | None = None) -> str:
        unit = self.unit
        head = (
            f'<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" '
            f'width="{self.width}{unit}" height="{self.height}{unit}" '
            f'viewBox="0 0 {self.width} {self.height}">'
        )
        parts = [head]
        if self.background:
            parts.append(f'<rect width="{self.width}" height="{self.height}" fill="{self.background}"/>')
        for item in self.items:
            kind = item[0]
            if kind == "rect":
                _, x, y, w, h, fill, radius, stroke, stroke_width = item
                extra = f' rx="{radius}"' if radius else ""
                if stroke:
                    extra += f' stroke="{stroke}" stroke-width="{stroke_width}"'
                parts.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="{fill}"{extra}/>')
            elif kind == "circle":
                _, cx, cy, r, fill, stroke, stroke_width = item
                extra = f' stroke="{stroke}" stroke-width="{stroke_width}"' if stroke else ""
                parts.append(f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{fill}"{extra}/>')
            elif kind == "line":
                _, x1, y1, x2, y2, color, width = item
                parts.append(
                    f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" '
                    f'stroke="{color}" stroke-width="{width}"/>'
                )
            elif kind == "text":
                _, x, y, value, size, color, weight, anchor, spacing = item
                _, family, css_weight = FONT_FILES[weight]
                attrs = (
                    f'x="{x}" y="{y}" fill="{color}" font-size="{size}" '
                    f'font-family="{family}" font-weight="{css_weight}"'
                )
                if anchor != "start":
                    attrs += f' text-anchor="{anchor}"'
                if spacing:
                    attrs += f' letter-spacing="{spacing}"'
                parts.append(f"<text {attrs}>{escape(value)}</text>")
            elif kind == "image":
                _, filename, x, y, w, h = item
                href = image_prefix + filename
                if art_dir is not None:
                    encoded = b64encode((art_dir / filename).read_bytes()).decode("ascii")
                    href = "data:image/png;base64," + encoded
                parts.append(
                    f'<image x="{x}" y="{y}" width="{w}" height="{h}" '
                    f'preserveAspectRatio="none" xlink:href="{href}"/>'
                )
        parts.append("</svg>")
        return "\n".join(parts)

    def to_pdf(self, path: Path, title: str, art_dir: Path) -> None:
        _register_fonts()
        scale = PT_PER_MM if self.unit == "mm" else 1.0
        pdf = canvas.Canvas(str(path), pagesize=(self.width * scale, self.height * scale))
        pdf.setTitle(title)
        pdf.setAuthor("SAIG #20 陶仙居门店视觉")
        pdf.setSubject("AI 生成示意稿，插画由团队原创脚本绘制")
        if self.background:
            pdf.setFillColor(HexColor(self.background))
            pdf.rect(0, 0, self.width * scale, self.height * scale, stroke=0, fill=1)
        for item in self.items:
            kind = item[0]
            if kind == "rect":
                _, x, y, w, h, fill, radius, stroke, stroke_width = item
                pdf.setFillColor(HexColor(fill))
                if stroke:
                    pdf.setStrokeColor(HexColor(stroke))
                    pdf.setLineWidth(stroke_width * scale)
                if radius:
                    pdf.roundRect(
                        x * scale,
                        (self.height - y - h) * scale,
                        w * scale,
                        h * scale,
                        radius * scale,
                        stroke=1 if stroke else 0,
                        fill=1,
                    )
                else:
                    pdf.rect(
                        x * scale,
                        (self.height - y - h) * scale,
                        w * scale,
                        h * scale,
                        stroke=1 if stroke else 0,
                        fill=1,
                    )
            elif kind == "circle":
                _, cx, cy, r, fill, stroke, stroke_width = item
                pdf.setFillColor(HexColor(fill))
                pdf.setStrokeColor(HexColor(stroke or fill))
                pdf.setLineWidth((stroke_width if stroke else 0) * scale)
                pdf.circle(cx * scale, (self.height - cy) * scale, r * scale, stroke=1 if stroke else 0, fill=1)
            elif kind == "line":
                _, x1, y1, x2, y2, color, width = item
                pdf.setStrokeColor(HexColor(color))
                pdf.setLineWidth(width * scale)
                pdf.line(x1 * scale, (self.height - y1) * scale, x2 * scale, (self.height - y2) * scale)
            elif kind == "text":
                _, x, y, value, size, color, weight, anchor, spacing = item
                font = "YaHei" if weight == "regular" else "YaHeiBold"
                pdf.setFillColor(HexColor(color))
                pdf.setFont(font, size * scale)
                baseline = (self.height - y) * scale
                if spacing:
                    widths = [pdfmetrics.stringWidth(char, font, size * scale) for char in value]
                    total = sum(widths) + spacing * scale * (len(value) - 1)
                    if anchor == "middle":
                        cursor = x * scale - total / 2
                    elif anchor == "end":
                        cursor = x * scale - total
                    else:
                        cursor = x * scale
                    for char, char_width in zip(value, widths):
                        pdf.drawString(cursor, baseline, char)
                        cursor += char_width + spacing * scale
                elif anchor == "middle":
                    pdf.drawCentredString(x * scale, baseline, value)
                elif anchor == "end":
                    pdf.drawRightString(x * scale, baseline, value)
                else:
                    pdf.drawString(x * scale, baseline, value)
            elif kind == "image":
                _, filename, x, y, w, h = item
                pdf.drawImage(
                    _reader(art_dir / filename),
                    x * scale,
                    (self.height - y - h) * scale,
                    w * scale,
                    h * scale,
                    mask="auto",
                )
        pdf.save()


def rasterize(pdf_path: Path, png_path: Path, dpi: int, size: tuple[int, int] | None = None) -> None:
    """把 PDF 页面转成位图，用于页面预览和社交图文。"""
    import pymupdf

    with pymupdf.open(pdf_path) as document:
        pixmap = document[0].get_pixmap(dpi=dpi, alpha=False)
        image = Image.frombytes("RGB", (pixmap.width, pixmap.height), pixmap.samples)
        if size:
            image = image.resize(size, Image.Resampling.LANCZOS)
        png_path.parent.mkdir(parents=True, exist_ok=True)
        image.save(png_path, optimize=True)
