"""Only an installed, offline Windows speech recognizer is used for PCM input."""
import base64
from functools import lru_cache
from pathlib import Path
import os
import subprocess
import threading
import xml.etree.ElementTree as ET

from ledger import MENU, Invalid


SHELL = Path(os.environ.get("SystemRoot", r"C:\Windows")) / "System32/WindowsPowerShell/v1.0/powershell.exe"
SCRIPT = Path(__file__).with_name("voice.ps1")
SLOT = threading.BoundedSemaphore(2)


def spoken(n):
    digits = "零一二三四五六七八九"
    if n < 10:
        return digits[n]
    if n < 100:
        tens, ones = divmod(n, 10)
        return (digits[tens] if tens > 1 else "") + "十" + (digits[ones] if ones else "")
    hundreds, rest = divmod(n, 100)
    return digits[hundreds] + "百" + (("零" if rest < 10 else "") + spoken(rest) if rest else "")


@lru_cache(maxsize=1)
def grammar():
    root = ET.Element("grammar", {"version": "1.0", "xml:lang": "zh-CN", "root": "book",
                                  "xmlns": "http://www.w3.org/2001/06/grammar"})

    def rule(name):
        return ET.SubElement(root, "rule", id=name)

    def choice(parent, values):
        one = ET.SubElement(parent, "one-of")
        for word in dict.fromkeys(values):
            ET.SubElement(one, "item").text = word

    def ref(parent, name):
        ET.SubElement(parent, "ruleref", uri="#" + name)

    numbers = [spoken(n) for n in [*range(1, 121), 150, 180, 200, 250, 300, 400, 500, 600, 800]]
    choice(rule("count"), [*numbers, "两", "两百"])
    choice(rule("fraction"), ["半", "一点五", "两点五", "二点五", "三点五", "四点五", "五点五"])
    money = rule("price")
    choice(ET.SubElement(money, "item", repeat="0-1"),
           ["一共", "共", "花了", "单价", "每碗", "每斤", "每个", "每份", "每杯", "每公斤", "每升"])
    ref(money, "count")
    choice(money, ["元", "块", "块钱", "角", "毛"])
    # “买/卖”近音，按店内销售品和采购品分别约束识别语法，防止方向串位。
    actions = {"sale": ["卖了", "卖", "售出", "销售", "卖出", "卖出了"],
               "buy": ["进了", "进", "进货", "买了", "采购", "采购了", "购入", "进了货"]}
    units_by_kind = {kind: ET.SubElement(rule(kind), "one-of") for kind in actions}
    unit_words = {"碗": ["碗", "份"], "杯": ["杯", "瓶"], "份": ["份", "盘"],
                  "个": ["个", "枚"], "斤": ["斤", "公斤", "克", "千克"], "升": ["升", "毫升"]}
    for kind, base in dict.fromkeys((entry["kind"], entry["unit"]) for entry in MENU):
        parts = units_by_kind[kind]
        units = unit_words[base]
        key = kind + str(len(parts))
        names = [name for entry in MENU if entry["kind"] == kind and entry["unit"] == base for name in entry["aliases"]]
        choice(rule(key), names)
        quantity = rule(key + "qty")
        if base in ("斤", "升"):
            options = ET.SubElement(quantity, "one-of")
            for count in ["count", "fraction"]:
                ref(ET.SubElement(options, "item"), count)
        else:
            ref(quantity, "count")
        choice(quantity, units)
        if base == "斤":
            ET.SubElement(quantity, "item", repeat="0-1").text = "半"
        for order in [(key, key + "qty"), (key + "qty", key)]:
            item = ET.SubElement(parts, "item")
            for name in order:
                ref(item, name)
    book = rule("book")
    choice(ET.SubElement(book, "item", repeat="0-1"), ["今天", "今日", "早上", "中午", "下午", "晚上"])
    block = ET.SubElement(book, "item", repeat="1-6")
    choice(ET.SubElement(block, "item", repeat="0-1"), ["和", "还有", "再", "又", "然后", "另外"])
    modes = ET.SubElement(block, "one-of")
    for kind, verbs in actions.items():
        item = ET.SubElement(modes, "item")
        choice(ET.SubElement(item, "item", repeat="0-1"), verbs)
        ref(item, kind)
    ref(ET.SubElement(block, "item", repeat="0-1"), "price")
    return ET.tostring(root, encoding="utf-8", xml_declaration=True)


def transcribe(pcm):
    if not SHELL.is_file():
        raise Invalid("本机缺少 Windows 语音引擎，请改用浏览器本地识别或打字。")
    if not (3200 <= len(pcm) <= 512000) or len(pcm) % 2:
        raise Invalid("请说一句完整的流水，控制在 15 秒内。")
    if not SLOT.acquire(blocking=False):
        raise Invalid("本机正在转写，请稍后再试。")
    try:
        data = base64.b64encode(grammar()) + b"\n" + base64.b64encode(pcm)
        # 只运行随程序提供的固定命令。语法和音频始终走 stdin，绝不拼接进命令。
        result = subprocess.run([str(SHELL), "-NoLogo", "-NoProfile", "-NonInteractive", "-Command",
                                 SCRIPT.read_text(encoding="utf-8")],
                                input=data, capture_output=True, timeout=22, creationflags=subprocess.CREATE_NO_WINDOW)
        if result.returncode:
            raise Invalid("无法使用 Windows 本机普通话引擎，请检查中文语音组件和脚本权限，或改用打字。")
        text = result.stdout.decode("utf-8-sig").strip().replace(" ", "")
        if not text or len(text) > 240:
            raise Invalid("没听清这笔账，请靠近麦克风重说或打字。")
        return text
    except (OSError, subprocess.TimeoutExpired, UnicodeDecodeError):
        raise Invalid("本机转写未完成，请重试或打字。") from None
    finally:
        SLOT.release()
