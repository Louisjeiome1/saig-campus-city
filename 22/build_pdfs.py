from __future__ import annotations

import pathlib

MM = 72 / 25.4
BLEED = 3 * MM
ROOT = pathlib.Path(__file__).resolve().parent
OUT = ROOT / "exports"

PATTERNS = {
    "jiang-an-echo": {
        "ink": (33, 73, 87),
        "accent": (217, 163, 95),
        "paper": (245, 236, 221),
        "name": "JIANG AN ECHO",
        "geometry": "waves",
    },
    "wharf-mark": {
        "ink": (154, 71, 59),
        "accent": (225, 182, 107),
        "paper": (242, 228, 208),
        "name": "WHARF MARK",
        "geometry": "blocks",
    },
    "paper-lantern": {
        "ink": (124, 77, 90),
        "accent": (211, 154, 82),
        "paper": (244, 235, 216),
        "name": "PAPER LANTERN",
        "geometry": "lanterns",
    },
}

CARRIERS = {
    "postcard": {"trim": (148, 100), "label": "POSTCARD"},
    "tote": {"trim": (220, 260), "label": "CANVAS TOTE"},
    "magnet": {"trim": (90, 70), "label": "FRIDGE MAGNET"},
}


def color(rgb: tuple[int, int, int]) -> str:
    return " ".join(f"{value / 255:.4f}" for value in rgb)


def rect(x: float, y: float, width: float, height: float, fill: tuple[int, int, int]) -> str:
    return f"{color(fill)} rg {x:.2f} {y:.2f} {width:.2f} {height:.2f} re f"


def line_path(points: list[tuple[float, float]], stroke: tuple[int, int, int], width: float = 1.2) -> str:
    commands = [f"{color(stroke)} RG {width:.2f} w"]
    first_x, first_y = points[0]
    commands.append(f"{first_x:.2f} {first_y:.2f} m")
    commands.extend(f"{x:.2f} {y:.2f} l" for x, y in points[1:])
    commands.append("S")
    return " ".join(commands)


def circle(cx: float, cy: float, radius: float, fill: tuple[int, int, int]) -> str:
    k = 0.5522848 * radius
    return (
        f"{color(fill)} rg {cx + radius:.2f} {cy:.2f} m "
        f"{cx + radius:.2f} {cy + k:.2f} {cx + k:.2f} {cy + radius:.2f} {cx:.2f} {cy + radius:.2f} c "
        f"{cx - k:.2f} {cy + radius:.2f} {cx - radius:.2f} {cy + k:.2f} {cx - radius:.2f} {cy:.2f} c "
        f"{cx - radius:.2f} {cy - k:.2f} {cx - k:.2f} {cy - radius:.2f} {cx:.2f} {cy - radius:.2f} c "
        f"{cx + k:.2f} {cy - radius:.2f} {cx + radius:.2f} {cy - k:.2f} {cx + radius:.2f} {cy:.2f} c f"
    )


def text(x: float, y: float, value: str, size: float, fill: tuple[int, int, int]) -> str:
    safe = value.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
    return f"BT /F1 {size:.2f} Tf {color(fill)} rg {x:.2f} {y:.2f} Td ({safe}) Tj ET"


def pattern_art(pattern: dict, width: float, height: float) -> str:
    ink = pattern["ink"]
    accent = pattern["accent"]
    paper = pattern["paper"]
    scale_x = width / 600
    scale_y = height / 405
    commands = [f"{scale_x:.5f} 0 0 {-scale_y:.5f} 0 {height:.2f} cm"]
    if pattern["geometry"] == "waves":
        commands.extend(
            [
                f"{color(ink)} RG 3 w 0 0 m 100 90 120 290 235 182 c 350 74 410 66 640 182 c S",
                f"{color(ink)} RG 3 w 0 45 m 105 134 142 340 252 227 c 370 114 420 113 640 227 c S",
                f"{color(ink)} RG 3 w 0 88 m 110 185 160 385 267 271 c 380 158 430 158 640 271 c S",
                circle(110, 154, 11, accent),
                circle(290, 276, 6, accent),
                circle(438, 126, 14, accent),
                circle(520, 255, 7, accent),
            ]
        )
    elif pattern["geometry"] == "blocks":
        commands.extend(
            [
                rect(52, 113, 88, 88, ink),
                rect(168, 194, 58, 58, ink),
                rect(264, 89, 110, 110, ink),
                rect(412, 186, 76, 76, ink),
                circle(96, 162, 16, accent),
                circle(197, 230, 10, accent),
                circle(319, 150, 21, accent),
                circle(450, 223, 13, accent),
                line_path([(44, 312), (204, 312)], ink, 2),
                line_path([(244, 312), (554, 312)], ink, 2),
            ]
        )
    else:
        commands.extend(
            [
                line_path([(74, 109), (74, 222)], accent, 2),
                line_path([(205, 81), (205, 215)], accent, 2),
                line_path([(346, 105), (346, 222)], accent, 2),
                line_path([(488, 73), (488, 211)], accent, 2),
                circle(74, 251, 45, ink),
                circle(205, 243, 53, ink),
                circle(346, 251, 43, ink),
                circle(488, 239, 57, ink),
                circle(74, 251, 19, paper),
                circle(205, 243, 23, paper),
                circle(346, 251, 18, paper),
                circle(488, 239, 25, paper),
            ]
        )
    return " ".join(commands)


def make_content(pattern: dict, carrier: dict, media_w: float, media_h: float) -> bytes:
    trim_w = carrier["trim"][0] * MM
    trim_h = carrier["trim"][1] * MM
    commands = [
        "q",
        rect(0, 0, media_w, media_h, pattern["paper"]),
        f"q 1 0 0 1 {BLEED:.2f} {BLEED:.2f} cm",
        pattern_art(pattern, trim_w, trim_h),
        "Q",
        text(BLEED + 10, media_h - BLEED - 23, "JIANG'AN OLD STREET", 14, pattern["ink"]),
        text(BLEED + 10, media_h - BLEED - 40, pattern["name"], 7, pattern["ink"]),
        text(BLEED + 10, BLEED + 10, "AI ASSISTED / VECTOR REDRAW / ORIGINAL GEOMETRY", 6.5, pattern["ink"]),
        "Q",
    ]
    return ("\n".join(commands) + "\n").encode("ascii")


def build_pdf(path: pathlib.Path, pattern: dict, carrier: dict) -> None:
    trim_w = carrier["trim"][0] * MM
    trim_h = carrier["trim"][1] * MM
    media_w = trim_w + BLEED * 2
    media_h = trim_h + BLEED * 2
    content = make_content(pattern, carrier, media_w, media_h)
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        (
            f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {media_w:.2f} {media_h:.2f}] "
            f"/TrimBox [{BLEED:.2f} {BLEED:.2f} {BLEED + trim_w:.2f} {BLEED + trim_h:.2f}] "
            f"/BleedBox [0 0 {media_w:.2f} {media_h:.2f}] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>"
        ).encode("ascii"),
        f"<< /Length {len(content)} >>\nstream\n".encode("ascii") + content + b"endstream",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
        (
            f"<< /Title (Jiang'an Old Street) /Subject ({pattern['name']} / {carrier['label']}) "
            f"/Creator (SAIG-22) /Producer (SAIG-22 vector export) /AI_ASSISTED true "
            f"/Bleed_mm (3) /Source (original geometric vector) >>"
        ).encode("ascii"),
    ]
    body = bytearray(b"%PDF-1.7\n%\xe2\xe3\xcf\xd3\n")
    offsets = [0]
    for index, obj in enumerate(objects, start=1):
        offsets.append(len(body))
        body.extend(f"{index} 0 obj\n".encode("ascii"))
        body.extend(obj)
        body.extend(b"\nendobj\n")
    xref = len(body)
    body.extend(f"xref\n0 {len(objects) + 1}\n".encode("ascii"))
    body.extend(b"0000000000 65535 f \n")
    for offset in offsets[1:]:
        body.extend(f"{offset:010d} 00000 n \n".encode("ascii"))
    body.extend(
        f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R /Info 6 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode(
            "ascii"
        )
    )
    path.write_bytes(bytes(body))


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for pattern_id, pattern in PATTERNS.items():
        for carrier_id, carrier in CARRIERS.items():
            build_pdf(OUT / f"{pattern_id}-{carrier_id}.pdf", pattern, carrier)
    print("generated 9 PDFs in", OUT)


if __name__ == "__main__":
    main()
