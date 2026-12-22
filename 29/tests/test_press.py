"""Read the produced PDFs using an independent parser, including the artwork matrix."""
import io
import sys
import unittest
import zipfile
from pathlib import Path

import pymupdf as pdf
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from press import BASE, Job, export_batch, export_pdf, parse_jobs, read_csv

MM = 72 / 25.4


def check_sheet(test, raw, job):
    with pdf.open(stream=raw, filetype="pdf") as doc:
        test.assertEqual(len(doc), 1)
        page = doc[0]
        for box, size in [(page.trimbox, (job.width, job.height)), (page.bleedbox, job.size),
                          (page.mediabox, tuple(edge + 22 for edge in job.size))]:
            test.assertAlmostEqual(box.width / MM, size[0], delta=.01)
            test.assertAlmostEqual(box.height / MM, size[1], delta=.01)
        for outer, inner in ((page.bleedbox, page.trimbox), (page.mediabox, page.bleedbox)):
            expected = job.bleed if inner == page.trimbox else 11
            for a, b in zip(outer, inner):
                test.assertAlmostEqual(abs(a-b) / MM, expected, delta=.01)
        text = page.get_text().replace(" ", "")
        test.assertIn(job.code, text)
        test.assertIn(job.material.replace(" ", ""), text)
        test.assertIn("出血", text)
        test.assertEqual(len([d for d in page.get_drawings() if d["type"] == "s"]), 8)
        images = page.get_image_info()
        test.assertEqual(len(images), 1)
        image = images[0]
        area = pdf.Rect(image["bbox"])
        test.assertGreaterEqual(image["width"] / area.width * 72, 299.99)
        test.assertGreaterEqual(image["height"] / area.height * 72, 299.99)
        test.assertLessEqual(area.x0, page.bleedbox.x0 + .02)
        test.assertLessEqual(area.y0, page.bleedbox.y0 + .02)
        test.assertGreaterEqual(area.x1, page.bleedbox.x1 - .02)
        test.assertGreaterEqual(area.y1, page.bleedbox.y1 - .02)
        # Render the trim region too. A blank page with a hidden image cannot pass.
        pix = page.get_pixmap(clip=page.trimbox, matrix=pdf.Matrix(.5, .5))
        test.assertGreater(max(pix.samples) - min(pix.samples), 80)


class PressTests(unittest.TestCase):
    def test_delivered_set(self):
        jobs = read_csv((BASE / "source/sizes.csv").read_bytes())
        self.assertEqual(len(jobs), 10)
        self.assertEqual({j.code for j in jobs}, {p.stem for p in (BASE / "exports").glob("*.pdf")})
        for job in jobs:
            with self.subTest(code=job.code):
                check_sheet(self, (BASE / "exports" / f"{job.code}.pdf").read_bytes(), job)

    def test_user_image_crop_decimal_and_chinese_code(self):
        source = io.BytesIO()
        image = Image.new("RGB", (2400, 1400), (8, 62, 200))
        image.save(source, "JPEG")
        job = Job.read(["江汉-5", "blue.jpg", "90.5", 65, "4.5", "卡纸 230g"])
        bundle = export_batch([job], {"blue.jpg": source.getvalue()})
        with zipfile.ZipFile(io.BytesIO(bundle)) as archive:
            self.assertIsNone(archive.testzip())
            self.assertEqual(set(archive.namelist()), {"江汉-5.pdf", "印前清单.csv"})
            check_sheet(self, archive.read("江汉-5.pdf"), job)

    def test_duplicate_code_bad_path_and_invalid_dimensions(self):
        row = ["T-1", "a.png", 60, 100, 2, "棉纸"]
        with self.assertRaisesRegex(ValueError, "重复"):
            parse_jobs([row, ["t-1", *row[1:]]])
        for position, value in ((0, "NUL"), (0, "../T"), (1, "../a.png"), (2, "NaN"), (3, -1),
                                (4, 0), (5, "=SUM(B2)")):
            bad = row.copy()
            bad[position] = value
            with self.assertRaises(ValueError):
                Job.read(bad)

    def test_invalid_files_and_low_resolution(self):
        small = io.BytesIO()
        Image.new("RGB", (20, 20)).save(small, "PNG")
        job = Job.read(["T-1", "a.png", 60, 100, 2, "棉纸"])
        with self.assertRaisesRegex(ValueError, "ppi"):
            export_pdf(job, small.getvalue())
        with self.assertRaisesRegex(ValueError, "无法读入"):
            export_pdf(job, b"invalid")
        with self.assertRaisesRegex(ValueError, "缺少"):
            export_batch([job], {})


if __name__ == "__main__":
    unittest.main(verbosity=2)
