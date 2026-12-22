"""#20 素材自动验收。运行：python -B tests/test_assets.py"""
from __future__ import annotations

import base64
import csv
import posixpath
from xml.etree import ElementTree
import json
import re
import zipfile
from pathlib import Path

from PIL import Image
import pymupdf

ROOT = Path(__file__).resolve().parents[1]
DELIVERABLES = ROOT / "deliverables"
SOURCE = ROOT / "source"
POSTERS = ("poster-a2-01.pdf", "poster-a2-02.pdf", "menu.pdf")
SOCIAL = tuple(f"xiaohongshu-{index:02d}.png" for index in range(1, 7))
AI_LABEL = re.compile(r"AI\s*生成示意")
FORBIDDEN = ("最好", "第一", "顶级", "唯一", "国家级", "销量领先", "治疗", "养生", "保健", "降火", "补气", "抗癌")


def pdf_text(path: Path) -> str:
    with pymupdf.open(path) as document:
        return "".join(page.get_text() for page in document)


def test_pdf_page_size() -> None:
    for name in POSTERS:
        page = pymupdf.open(DELIVERABLES / name)[0]
        width = page.rect.width * 25.4 / 72
        height = page.rect.height * 25.4 / 72
        assert abs(width - 420) <= 0.2, (name, width)
        assert abs(height - 594) <= 0.2, (name, height)


def test_social_pixel_size() -> None:
    for name in SOCIAL:
        with Image.open(DELIVERABLES / name) as image:
            assert image.size == (1080, 1440), (name, image.size)


def test_ai_label() -> None:
    for name in POSTERS:
        assert AI_LABEL.search(pdf_text(DELIVERABLES / name)), name
    for name in SOCIAL:
        assert AI_LABEL.search((SOURCE / f"{Path(name).stem}.svg").read_text(encoding="utf-8")), name


def test_no_forbidden_claims() -> None:
    for path in list(DELIVERABLES.glob("*.pdf")) + list(SOURCE.glob("*.svg")):
        text = pdf_text(path) if path.suffix == ".pdf" else path.read_text(encoding="utf-8")
        for word in FORBIDDEN:
            assert word not in text, (path.name, word)
    for name in SOCIAL:
        text = (SOURCE / f"{Path(name).stem}.svg").read_text(encoding="utf-8")
        for word in FORBIDDEN:
            assert word not in text, (name, word)


def test_posters_differ() -> None:
    first = pdf_text(DELIVERABLES / "poster-a2-01.pdf")
    second = pdf_text(DELIVERABLES / "poster-a2-02.pdf")
    assert "午市" in first and "晚市" in second
    assert first != second


def test_files_unique() -> None:
    hashes = {}
    for path in sorted(DELIVERABLES.glob("*.pdf")) + sorted(DELIVERABLES.glob("*.png")):
        hashes[path.name] = path.read_bytes()
    digests = {name: __import__("hashlib").sha256(data).hexdigest() for name, data in hashes.items()}
    assert len(set(digests.values())) == len(digests), "所有 PDF 和 PNG 都应内容不同"


def test_zip_contents() -> None:
    with zipfile.ZipFile(DELIVERABLES / "saig-20-visual-kit.zip") as archive:
        names = archive.namelist()
        assert archive.testzip() is None
        assert "deliverables/compliance.json" in names
        for name in POSTERS + SOCIAL:
            assert "deliverables/" + name in names
        assert sum(name.startswith("source/") for name in names) == 9
        artwork = {archive.read(name) for name in names if name.startswith("assets/art/")}
        assert len(artwork) == 10
        manifest = archive.read("deliverables/source-manifest.csv").decode("utf-8-sig")
        for row in csv.DictReader(manifest.splitlines()):
            name = posixpath.normpath("deliverables/" + row["文件"])
            assert name in names, name
            assert archive.read(name) == (ROOT / name).read_bytes()
            if name.endswith(".svg"):
                images = ElementTree.fromstring(archive.read(name)).findall(".//{*}image")
                assert images, name
                for image in images:
                    link = image.attrib["{http://www.w3.org/1999/xlink}href"]
                    assert link.startswith("data:image/png;base64,")
                    assert base64.b64decode(link.split(",", 1)[1], validate=True) in artwork


def test_manifest_matches_files() -> None:
    with (DELIVERABLES / "source-manifest.csv").open(encoding="utf-8-sig", newline="") as file:
        rows = list(csv.DictReader(file))
    for row in rows:
        path = (DELIVERABLES / row["文件"]).resolve()
        assert path.is_file(), row["文件"]


def main() -> None:
    tests = [value for key, value in globals().items() if key.startswith("test_") and callable(value)]
    for test in tests:
        test()
        print(f"PASS {test.__name__}")
    print(f"全部通过：{len(tests)} 项")


if __name__ == "__main__":
    main()
