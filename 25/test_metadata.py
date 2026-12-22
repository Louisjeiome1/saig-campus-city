import json
import sys
import unittest
from io import BytesIO
from pathlib import Path

from PIL import Image

from metadata import inspect_image, write_copy


class MetadataTests(unittest.TestCase):
    def image(self, kind):
        image = Image.new("RGBA" if kind != "JPEG" else "RGB", (96, 72), (38, 108, 114, 255))
        data = BytesIO()
        image.save(data, kind, quality=88)
        return data.getvalue()

    def test_real_metadata_round_trip_and_pixel_preservation(self):
        for kind in ("PNG", "JPEG", "WEBP"):
            original = self.image(kind)
            before, _ = inspect_image(original)
            marked, output_kind = write_copy(original, "QA-Studio", "T25-001", "2")
            after, meta = inspect_image(marked)
            self.assertEqual(output_kind, kind)
            self.assertEqual(before.size, after.size)
            self.assertEqual(before.mode, after.mode)
            self.assertEqual(before.tobytes(), after.tobytes())
            self.assertEqual(meta.entries[0]["data"]["ContentProducer"], "QA-Studio")
            self.assertEqual(meta.entries[0]["data"]["ProduceID"], "T25-001")

    def test_existing_mark_is_locked_and_bad_image_rejected(self):
        marked, _ = write_copy(self.image("PNG"), "QA-Studio", "T25-002", "1")
        with self.assertRaises(ValueError):
            write_copy(marked, "QA-Studio", "T25-003", "1")
        with self.assertRaises(ValueError):
            inspect_image(b"not-an-image")


if __name__ == "__main__":
    unittest.main()
