from __future__ import annotations

import csv
import json
import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
EXPORTS = ROOT / "exports"
SOURCE = ROOT / "source"


class DeliveryTests(unittest.TestCase):
    def test_expected_pdf_set_and_boxes(self) -> None:
        pdfs = sorted(EXPORTS.glob("*.pdf"))
        self.assertEqual(len(pdfs), 9)
        self.assertEqual(
            {pdf.stem for pdf in pdfs},
            {
                "jiang-an-echo-postcard",
                "jiang-an-echo-tote",
                "jiang-an-echo-magnet",
                "wharf-mark-postcard",
                "wharf-mark-tote",
                "wharf-mark-magnet",
                "paper-lantern-postcard",
                "paper-lantern-tote",
                "paper-lantern-magnet",
            },
        )
        for pdf in pdfs:
            raw = pdf.read_bytes()
            text = raw.decode("latin-1")
            self.assertTrue(raw.startswith(b"%PDF-1.7\n"), pdf.name)
            xref_offset = int(raw.split(b"\nstartxref\n")[1].splitlines()[0])
            self.assertEqual(raw[xref_offset:xref_offset + 5], b"xref\n", pdf.name)
            self.assertIn(b"\nstream\n", raw, pdf.name)
            self.assertIn(b"\nendstream\n", raw, pdf.name)
            self.assertIn("/MediaBox", text, pdf.name)
            self.assertIn("/TrimBox", text, pdf.name)
            self.assertIn("/BleedBox", text, pdf.name)
            self.assertIn("/AI_ASSISTED", text, pdf.name)
            media = re.search(r"/MediaBox\s*\[0 0 ([0-9.]+) ([0-9.]+)\]", text)
            trim = re.search(r"/TrimBox\s*\[([0-9.]+) ([0-9.]+) ([0-9.]+) ([0-9.]+)\]", text)
            self.assertIsNotNone(media, pdf.name)
            self.assertIsNotNone(trim, pdf.name)
            self.assertGreater(float(media.group(1)), float(trim.group(3)))
            self.assertGreater(float(media.group(2)), float(trim.group(4)))
            self.assertAlmostEqual(float(media.group(1)) - float(trim.group(3)), 8.50, delta=0.05)
            self.assertAlmostEqual(float(media.group(2)) - float(trim.group(4)), 8.50, delta=0.05)

    def test_source_and_ledger(self) -> None:
        svgs = sorted(SOURCE.glob("*.svg"))
        self.assertEqual(len(svgs), 3)
        for svg in svgs:
            text = svg.read_text(encoding="utf-8")
            self.assertIn('data-ai-assisted="true"', text)
            self.assertIn("AI 辅助生成", text)
            self.assertIn("原创几何元素", text)
        with (SOURCE / "source-manifest.csv").open(encoding="utf-8", newline="") as handle:
            rows = list(csv.DictReader(handle))
        self.assertEqual(len(rows), 3)
        self.assertTrue(all(row["origin"] == "本项目原创几何矢量" for row in rows))
        manifest = json.loads((SOURCE / "source-manifest.json").read_text(encoding="utf-8"))
        self.assertEqual(len(manifest["assets"]), 3)

    def test_ui_and_supporting_files(self) -> None:
        html = (ROOT / "index.html").read_text(encoding="utf-8")
        self.assertIn("AI 标识检查", html)
        self.assertIn("完整输出", html)
        self.assertIn("3mm 出血", html)
        self.assertIn("下载当前源稿", html)
        self.assertTrue((ROOT / "walk.py").exists())
        self.assertTrue((ROOT / "video_generation_note.md").exists())
        self.assertEqual(len(list((ROOT / "screenshots").glob("*.png"))), 5)


if __name__ == "__main__":
    unittest.main()
