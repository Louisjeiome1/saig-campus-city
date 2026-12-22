import io
import sys
import tempfile
import unittest
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
try:
    import zxingcpp
    from PIL import Image
except ImportError:
    zxingcpp = None

from market_data import SAMPLES, example_text
from run import create_app
from stall import parse_pitch

FRESH_PITCH = "摊名叫纸上小南。位置：黎黄陂路市集 F26 摊，周日下午一点到五点营业。卖纸折船八元/只、有机棉绳￥12.50/卷。"


class MarketTests(unittest.TestCase):
    def setUp(self):
        (ROOT / "tmp").mkdir(exist_ok=True)
        self.temp = tempfile.TemporaryDirectory(dir=ROOT / "tmp")
        self.config = {"TESTING": True, "DATABASE": Path(self.temp.name) / "shops.sqlite3"}
        self.app = create_app(self.config)
        self.client = self.app.test_client()

    def tearDown(self):
        self.temp.cleanup()

    def test_five_samples_parse_and_render(self):
        self.assertEqual(len(SAMPLES), 5)
        for shop_id, shop in SAMPLES.items():
            with self.subTest(shop_id=shop_id):
                draft, missing = parse_pitch(example_text(shop))
                self.assertEqual(missing, [])
                for key in ("name", "location", "hours"):
                    self.assertEqual(draft[key], shop[key])
                self.assertEqual(
                    [(item["name"], item["price"], item["unit"]) for item in draft["products"]],
                    [(item["name"], item["price"], item["unit"]) for item in shop["products"]],
                )
                self.assertIn(shop["name"], self.client.get(f"/s/{shop_id}").get_data(as_text=True))
        self.assertEqual(self.client.get("/").status_code, 200)

    def test_fresh_pitch_is_editable_and_persists(self):
        parsed = self.client.post("/api/parse", json={"text": FRESH_PITCH}).get_json()
        self.assertEqual(parsed["missing"], [])
        draft = parsed["draft"]
        self.assertEqual([item["price"] for item in draft["products"]], ["8", "12.5"])
        self.assertEqual(draft["products"][1]["name"], "有机棉绳")
        draft["products"][0].update(price="9", detail="蓝色手折纸船。")
        created = self.client.post("/api/shops", json=draft)
        self.assertEqual(created.status_code, 201, created.get_json())
        link = created.get_json()["url"]
        restarted = create_app(self.config).test_client()
        html = restarted.get(link).get_data(as_text=True)
        self.assertIn("纸上小南", html)
        self.assertIn("蓝色手折纸船", html)
        self.assertIn("￥9", restarted.post(link + "/ask", json={"question": "纸折船多少钱？"}).get_json()["reply"])

    def test_multiturn_and_isolation(self):
        response = self.client.post("/s/coffee-lane/ask", json={"question": "燕麦拿铁多少钱？"}).get_json()
        self.assertIn("￥24/杯", response["reply"])
        context = response["context"]
        details = self.client.post("/s/coffee-lane/ask", json={"question": "那它有什么配料？", "context": context}).get_json()
        self.assertIn("浓缩咖啡配燕麦饮", details["reply"])
        different = self.client.post("/s/paper-corner/ask", json={"question": "那它多少钱？", "context": context}).get_json()
        self.assertNotIn("燕麦拿铁", different["reply"])
        self.assertNotIn("￥24", different["reply"])
        unknown = self.client.post("/s/coffee-lane/ask", json={"question": "青釉小碟多少钱？", "context": context}).get_json()
        self.assertIn("没有相关资料", unknown["reply"])
        self.assertNotIn("￥36", unknown["reply"])
        stock = self.client.post("/s/coffee-lane/ask", json={"question": "还有货吗？", "context": context}).get_json()
        self.assertIn("现场确认", stock["reply"])
        warm = self.client.post("/s/coffee-lane/ask", json={"question": "可以做热的吗？", "context": context}).get_json()
        self.assertIn("可选热饮或冰饮", warm["reply"])
        explicit_other = self.client.post("/s/coffee-lane/ask", json={"question": "那款桂花乌龙茶多少钱？", "context": context}).get_json()
        self.assertIn("没有相关资料", explicit_other["reply"])
        first = self.client.post("/s/paper-corner/ask", json={"question": "老街线稿本多少钱？"}).get_json()
        page_count = self.client.post("/s/paper-corner/ask", json={"question": "里面有多少页？", "context": first["context"]}).get_json()
        self.assertIn("48 页", page_count["reply"])
        switched = self.client.post("/s/paper-corner/ask", json={"question": "那款拱窗明信片多少钱？", "context": first["context"]}).get_json()
        self.assertIn("￥8/张", switched["reply"])

    def test_missing_and_invalid_prices_are_not_invented(self):
        incomplete = self.client.post("/api/parse", json={"text": "叫小南。卖纸船和不标价的卡片。"}).get_json()
        self.assertIn("带价格的商品", incomplete["missing"])
        draft, _ = parse_pitch("店名小南。在 A15 摊，周六 10:00 开摊。卖小纸船7.555元、卡片-8元。")
        self.assertEqual(draft["products"], [])

    def test_colloquial_pitch_time_before_place_and_units(self):
        pitch = "我叫今天喝什么，周六上午九点到下午五点在黎黄陂路12号摊。手冲咖啡一杯18元，柠檬茶12元。咖啡是现磨的。"
        draft, missing = parse_pitch(pitch)
        self.assertEqual(missing, [])
        self.assertEqual(draft["hours"], "周六上午九点到下午五点")
        self.assertEqual(draft["location"], "黎黄陂路12号摊")
        self.assertEqual(draft["products"][0], {"name": "手冲咖啡", "price": "18", "unit": "杯", "detail": "咖啡是现磨的。"})
        tea, missing = parse_pitch("我叫一杯茶。周日在 A16 摊。卖乌龙茶一杯12元、冰茶一杯10元。")
        self.assertEqual(tea["theme"], "coffee")
        self.assertEqual(tea["hours"], "周日")
        self.assertEqual(missing, [])
        cards, _ = parse_pitch("纸片铺。在 A16 摊，周六 10:00 开摊。卖明信片一张8元。")
        self.assertEqual(cards["products"][0], {"name": "明信片", "price": "8", "unit": "张", "detail": ""})

    def test_publish_blocks_unverifiable_claims_and_bad_input(self):
        draft, _ = parse_pitch(example_text(SAMPLES["coffee-lane"]))
        draft["products"][0]["detail"] = "全市最好，保证有用。"
        response = self.client.post("/api/shops", json=draft)
        self.assertEqual(response.status_code, 400)
        self.assertIn("极限词", response.get_json()["error"])
        draft["products"][0]["detail"] = "市集商品。"
        draft["products"][0]["price"] = "-1"
        self.assertEqual(self.client.post("/api/shops", json=draft).status_code, 400)
        self.assertEqual(self.client.post("/api/parse", json={"text": "x" * 601}).status_code, 400)
        self.assertEqual(self.client.get("/s/unknown/qr.png").status_code, 404)

    def test_lan_customer_can_read_but_not_create(self):
        lan = create_app({
            **self.config, "TRUSTED_HOSTS": ["127.0.0.1", "192.168.1.31"],
            "SHARE_ORIGIN": "http://192.168.1.31:5030", "LAN_MODE": True,
        }).test_client()
        options = {"base_url": "http://192.168.1.31:5030", "environ_overrides": {"REMOTE_ADDR": "192.168.1.42"}}
        self.assertEqual(lan.get("/", **options).status_code, 403)
        self.assertEqual(lan.post("/api/shops", json={}, **options).status_code, 403)
        page = lan.get("/s/window-garden", **options)
        self.assertEqual(page.status_code, 200)
        self.assertIn("http://192.168.1.31:5030/s/window-garden", page.get_data(as_text=True))

    @unittest.skipIf(zxingcpp is None, "QR decoding needs the optional Pillow and zxing-cpp QA dependencies")
    def test_qr_decodes_to_each_stall_and_published_store(self):
        draft, _ = parse_pitch(example_text(SAMPLES["coffee-lane"]))
        result = self.client.post("/api/shops", json=draft).get_json()
        paths = [f"/s/{shop_id}" for shop_id in SAMPLES] + [result["url"]]
        for path in paths:
            with self.subTest(path=path):
                response = self.client.get(path + "/qr.png")
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.mimetype, "image/png")
                decoded = zxingcpp.read_barcode(Image.open(io.BytesIO(response.data)))
                self.assertIsNotNone(decoded)
                self.assertEqual(decoded.text, "http://127.0.0.1:5030" + path)
                self.assertEqual(self.client.get(urlparse(decoded.text).path).status_code, 200)


if __name__ == "__main__":
    unittest.main()
