"""陶仙居的虚拟价目表、口述拆单、金额校验。金额用分，数量用千分之一基本单位。"""
from decimal import Decimal, ROUND_HALF_UP
import re
import unicodedata


class Invalid(ValueError):
    pass


def product(name, unit, yuan, aliases="", recipe=None):
    return dict(name=name, unit=unit, price=int(Decimal(str(yuan)) * 100),
                aliases=[name, *aliases.split()], kind="sale" if recipe else "buy",
                recipe=recipe or {})


# 配方为一份成品所用的原料，按各自基本单位的千分之一计。
MENU = [
    product("鱼籽炸酱面", "碗", 16, "鱼子炸酱面 鱼籽杂酱面 鱼子杂酱面 鱼籽面 鱼子面 炸酱面 杂酱面 招牌面",
            {"鲜面条": 360, "猪肉": 90, "鱼籽": 30, "黄豆酱": 40, "小葱": 6}),
    product("热干面", "碗", 7, "武汉热干面 热杆面",
            {"鲜面条": 340, "芝麻酱": 50, "小葱": 6}),
    product("牛肉面", "碗", 20, "牛肉汤面 牛肉粉面", {"鲜面条": 360, "牛肉": 130, "小葱": 6}),
    product("素面", "碗", 9, "清汤面 阳春面", {"鲜面条": 340, "青菜": 100, "小葱": 6}),
    product("拌黄瓜", "份", 8, "凉拌黄瓜 拍黄瓜", {"黄瓜": 300}),
    product("卤蛋", "个", 2, "卤鸡蛋 茶叶蛋 荷包蛋 煎蛋 鲁蛋", {"鸡蛋": 1000}),
    product("豆浆", "杯", 3, "热豆浆 冰豆浆", {"黄豆": 60}),
    product("酸梅汤", "杯", 5, "冰酸梅汤", {"酸梅膏": 70}),
    product("鲜面条", "斤", 3, "面条 鲜面 碱水面 生面条 碱面"),
    product("猪肉", "斤", 15, "猪肉末 猪肉馅 肉沫 肉末 五花肉 瘦肉 肉馅 猪肉沫 肉"),
    product("牛肉", "斤", 38),
    product("鱼籽", "斤", 48, "鱼子 鱼仔 鱼卵"),
    product("黄豆酱", "斤", 8, "豆瓣酱 炸酱 甜面酱"),
    product("芝麻酱", "斤", 16, "麻酱"),
    product("小葱", "斤", 6, "葱 葱花 香葱 大葱"),
    product("青菜", "斤", 4, "小青菜 生菜 蔬菜"),
    product("黄瓜", "斤", 3),
    product("鸡蛋", "个", 0.8, "鸡子"),
    product("黄豆", "斤", 5, "大豆"),
    product("酸梅膏", "斤", 18),
    product("面粉", "斤", 2.6, "高筋面粉"),
    product("食用油", "升", 12, "油 菜籽油 花生油"),
    product("打包盒", "个", 0.5, "餐盒 外卖盒"),
]
ITEMS = {item["name"]: item for item in MENU}
SALES = [item for item in MENU if item["kind"] == "sale"]
ALIASES = {s: item["name"] for item in MENU for s in item["aliases"]}
NAMES = re.compile("|".join(sorted(ALIASES, key=len, reverse=True)))
UNITS = {
    "斤": {"斤": 1000, "公斤": 2000, "千克": 2000, "kg": 2000, "克": 2, "g": 2, "两": 100},
    "升": {"升": 1000, "毫升": 1, "l": 1000, "ml": 1},
    "碗": {"碗": 1000, "份": 1000},
    "份": {"份": 1000, "盘": 1000, "碟": 1000},
    "杯": {"杯": 1000, "份": 1000, "瓶": 1000, "袋": 1000},
    "个": {"个": 1000, "枚": 1000, "颗": 1000, "只": 1000, "份": 1000},
}
UNIT = r"(?:公斤|千克|毫升|kg|ml|斤|两|克|升|碗|份|个|只|枚|颗|杯|瓶|袋|盘|碟|g|l)"
NUMBER = r"(?:[0-9零〇一二两三四五六七八九十百千万]+(?:[.点][0-9零〇一二两三四五六七八九]+)?|半)"
QUANTITY = re.compile(rf"({NUMBER})({UNIT})?(半)?")
DIRECTIONS = {
    "sale": r"销售了?|卖出去了?|卖出去|卖掉了?|卖出了?|售出了?|销了?|出餐了?|卖了?|售",
    "buy": r"进了货|进货了?|进来了?|购入了?|买入了?|采购了?|买了?|进了?|补货了?|购进了?",
}
MODE = re.compile(rf"(?P<sale>{DIRECTIONS['sale']})|(?P<buy>{DIRECTIONS['buy']})")
JOIN = re.compile(r"(?:[、,。;！!]+|今天|今日|早上|早晨|中午|下午|晚上|晚餐|早餐|午餐|早市|店里|我们|我|帮我记一下|帮我记|记一下|记一笔|一共(?=(?:卖|进|买))|然后|再加上|还有|以及|另外|和|跟|再|还|又|加上|并且|了|共计(?=卖)|总共(?=卖))+")
MONEY = rf"({NUMBER})(?:块钱?|元钱?|圆|¥)?(?:([一二两三四五六七八九0-9])(?:毛|角)?)?"
PRICE_FIRST = re.compile(rf"[,、;。]?(?:按)?(?:每|一|/)?({UNIT})(?:单价|是|算|卖|收)?{MONEY}")
PRICE_LAST = re.compile(rf"[,、;。]?{MONEY}(?:每|一|/)({UNIT})")
PRICE = re.compile(rf"[,、;。]?(单价|每份单价|一共收了?|总共|合计|共计|一共|总价|共|花费了?|花了?|用了?|收了?|付了?|价格|金额|计|售价|进价|按)(?:是|为)?{MONEY}")
CASH = re.compile(rf"[,、;。]?({NUMBER})(?:块钱?|元钱?|圆)(?:([一二两三四五六七八九0-9])(?:毛|角)?)?")
REVISE = re.compile(rf"({NUMBER})({UNIT})?(半)?[,、;。]*(?:不对|说错了|改为|改成|应该是|更正为|更正|换成|算错了)[,、;。]*(?:是|改成|应该是)?({NUMBER})({UNIT})?(半)?")
DIGITS = dict(zip("零〇一二两三四五六七八九", "001223456789"))


def number(raw):
    if raw == "半":
        return Decimal("0.5")
    whole, _, tail = raw.replace("点", ".").partition(".")
    total = group = 0
    digits = ""
    previous = 10000
    for char in whole:
        if char in "十百千万":
            mult = {"十": 10, "百": 100, "千": 1000, "万": 10000}[char]
            if mult == 10000:
                if total or not (group or digits):
                    raise Invalid("数量有歧义，请用数字输入。")
                total = (group + int(digits or 0)) * 10000
                previous = 10000
                group = 0
            else:
                if mult >= previous:
                    raise Invalid("数量有歧义，请用数字输入。")
                group += int(digits or 1) * mult
                previous = mult
            digits = ""
        else:
            digits += DIGITS.get(char, char)
    fraction = "".join(DIGITS.get(c, c) for c in tail)
    return Decimal(str(total + group + int(digits or 0)) + "." + (fraction or "0"))


def amount(raw, jiao):
    value = number(raw) * 100 + (number(jiao) * 10 if jiao else 0)
    if value != int(value) or not 0 < value <= 100000000:
        raise Invalid("金额请精确到分，范围为 0.01 至 100 万元。")
    return int(value)


def weight(item, unit):
    base = item["unit"]
    if unit and unit not in UNITS[base]:
        raise Invalid(f"{item['name']}按“{base}”计，请核对“{unit}”这个单位。")
    return UNITS[base][unit or base]


def line_price(s, pos, item, qty, unit):
    # 优先消费“十块一斤”等完整单价，防止把下一项的数量当成金额。
    first = PRICE_FIRST.match(s, pos)
    last = PRICE_LAST.match(s, pos)
    named = PRICE.match(s, pos)
    bare = CASH.match(s, pos)
    price, divisor, label = item["price"], 1000, "参考价"
    if first:
        per, value, jiao = first.groups()
        price, divisor, label = amount(value, jiao), weight(item, per), "口述单价"
        pos = first.end()
    elif last:
        value, jiao, per = last.groups()
        price, divisor, label = amount(value, jiao), weight(item, per), "口述单价"
        pos = last.end()
    elif named:
        tag, value, jiao = named.groups()
        if tag not in ("单价", "每份单价", "按", "售价", "进价"):
            return amount(value, jiao), "口述小计", named.end()
        price, divisor, label = amount(value, jiao), weight(item, unit), "口述单价"
        pos = named.end()
    elif bare:
        return amount(*bare.groups()), "口述小计", bare.end()
    subtotal = (Decimal(price) * qty / divisor).quantize(1, ROUND_HALF_UP)
    return int(subtotal), label, pos


def validate(lines):
    if not isinstance(lines, list) or not 1 <= len(lines) <= 20:
        raise Invalid("每笔请保留 1 至 20 项。")
    result = []
    for line in lines:
        if not isinstance(line, dict) or not isinstance(line.get("name"), str) or line["name"] not in ITEMS:
            raise Invalid("请从价目表里选择品项。")
        item = ITEMS[line["name"]]
        qty, cents = line.get("qty"), line.get("cents")
        if type(qty) is not int or not 0 < qty <= 9999000:
            raise Invalid(f"{item['name']}的数量应大于零且不超过 9999。")
        if item["unit"] not in ("斤", "升") and qty % 1000:
            raise Invalid(f"{item['name']}请按整{item['unit']}记录。")
        if type(cents) is not int or not 0 < cents <= 100000000:
            raise Invalid("每项金额应在 0.01 至 100 万元之间。")
        result.append(dict(name=item["name"], qty=qty, cents=cents, kind=item["kind"], unit=item["unit"]))
    return result


def revise(match):
    _, old_unit, _, count, unit, half = match.groups()
    return count + (unit or old_unit or "") + (half or "")


def parse(text):
    if not isinstance(text, str) or not 1 <= len(text.strip()) <= 240:
        raise Invalid("请输入一笔流水，每次最多 240 字。")
    s = re.sub(r"\s+", "", unicodedata.normalize("NFKC", text).lower())
    if re.search(r"\d{8,}|[零〇一二三四五六七八九]{8,}|@|电话|地址|手机|身份证", s):
        raise Invalid("请移除联系方式等个人信息，只输入虚拟品项、数量与金额。")
    s = REVISE.sub(revise, s.replace("俩", "两").replace("两半斤", "两斤半"))
    pos, mode, rows, labels = 0, None, [], []
    while pos < len(s):
        link = JOIN.match(s, pos)
        if link:
            pos = link.end()
            if pos == len(s):
                break
        action = MODE.match(s, pos)
        if action:
            mode = action.lastgroup
            pos = action.end()
            continue_link = JOIN.match(s, pos)
            if continue_link:
                pos = continue_link.end()
        prefix = QUANTITY.match(s, pos)
        if prefix:
            pos = prefix.end()
        name = NAMES.match(s, pos)
        if not name:
            raise Invalid("有品项没听清。请按“卖了三碗鱼籽面，进了五斤猪肉”重写，或用手动填单。")
        item = ITEMS[ALIASES[name.group()]]
        if mode and mode != item["kind"]:
            direction = "进货" if item["kind"] == "buy" else "销售"
            raise Invalid(f"{item['name']}在本店属于{direction}，请补上对应的“进了”或“卖了”。")
        pos = name.end()
        if not prefix and s[pos:pos+1] in (",", "、"):
            pos += 1
        quantity = prefix or QUANTITY.match(s, pos)
        if not quantity:
            raise Invalid(f"请补上{item['name']}的数量和单位。")
        if not prefix:
            pos = quantity.end()
        raw, unit, half = quantity.groups()
        qty = (number(raw) + (Decimal("0.5") if half else 0)) * weight(item, unit)
        if qty != int(qty):
            raise Invalid(f"{item['name']}换算后最多保留三位小数。")
        cents, label, pos = line_price(s, pos, item, int(qty), unit)
        if label == "口述小计" and rows and re.match(r"[,、;。]?(?:一共|总共|合计|共计)", s[quantity.end() if not prefix else name.end():]):
            if rows[-1]["kind"] == item["kind"] and not action:
                raise Invalid("同类多项合计容易混淆，请逐项报金额或在核对单上改小计。")
        rows.append(dict(name=item["name"], qty=int(qty), cents=cents, kind=item["kind"]))
        labels.append(label)
    checked = validate(rows)
    for row, label in zip(checked, labels):
        row["source"] = label
    return checked
