import re
import unicodedata
from decimal import Decimal

from market_data import THEMES


HAN_DIGITS = {char: digit for digit, char in enumerate("零一二三四五六七八九")}
HAN_DIGITS.update({"〇": 0, "两": 2})
HAN_PLACES = {"十": 10, "百": 100, "千": 1000}
AMOUNT = r"(?:\d+(?:\.\d{1,2})?|[零〇一二两三四五六七八九十百千]+(?:点[零〇一二三四五六七八九]{1,2})?)"
UNIT = r"[杯份张盒个盆件包本组只袋串碗把束支套瓶对枚斤克卷块片颗盘罐条]"
PRICE = re.compile(rf"(?:¥\s*(?P<marked>{AMOUNT})(?![\d.零〇一二两三四五六七八九点])(?:\s*元)?|"
                   rf"(?<![\d.零〇一二两三四五六七八九点-])(?P<plain>{AMOUNT})\s*(?:元|块钱?))"
                   rf"(?:\s*/\s*(?P<slash>{UNIT})|\s*一(?P<each>{UNIT}))?")
LEADING_UNIT = re.compile(rf"\s*(?:每|一|1)\s*(?P<unit>{UNIT})$")
TIME_HINT = re.compile(r"\d{1,2}:\d{2}|周[一二三四五六日天末]|星期[一二三四五六日天]|每天|上午|下午|傍晚|中午|\d{1,2}月\d{1,2}[日号]|[十两一二三四五六七八九\d]+点")
SHOP_NAME = re.compile(r"^(?:我的摊叫|我的店叫|我(?:的)?摊位(?:叫|名叫|是)|我(?:的)?店(?:名|叫|是)|(?:摊名|店名)(?:是|叫)?|我叫|我是)\s*[:：]?\s*")
STALL_HINT = re.compile(r"\b[A-Z]\s*\d{1,4}(?:号)?(?:摊位|摊)?|(?:\d{1,4}|[一二三四五六七八九十]+)号摊(?:位)?", re.I)
PRODUCT_LEAD = re.compile(r"^(?:(?:摊上|这里|店里|我们|我)?\s*(?:主要)?(?:还有|也卖|还卖|主打|提供|供应|卖|有(?!机))\s*|(?:产品|商品)\s*[:：]\s*)")
UNSUPPORTED_CLAIM = re.compile(r"全(?:市|网|国)(?:最|第一)|第一名|最(?:好|强|低价|便宜|正宗|健康|安全|顶级)|极致|顶级|"
                               r"百分之百|100\s*%|绝对(?:安全|有效)|零风险|包治|根治|必瘦|永不褪色|无副作用")
CONTACT = re.compile(r"(?<!\d)1[3-9](?:[\s-]?\d){9}(?!\d)|[\w.+-]+@[\w.-]+\.[a-z]{2,}|(?:手机号|微信号|身份证号)\s*[:：]", re.I)


def normalized(text):
    return unicodedata.normalize("NFKC", text).casefold()


def canonical(text):
    return re.sub(r"[\W_]+", "", normalized(text))


def amount_string(value):
    if re.fullmatch(r"\d+(?:\.\d{1,2})?", value):
        amount = Decimal(value)
    else:
        whole, _, fraction = value.partition("点")
        if not whole or any(char not in HAN_DIGITS and char not in HAN_PLACES for char in whole):
            raise ValueError("价格请用有效数字，最多保留两位小数。")
        if all(char in HAN_DIGITS for char in whole):
            total = int("".join(str(HAN_DIGITS[char]) for char in whole))
        else:
            total = 0
            digit = None
            for char in whole:
                if char in HAN_PLACES:
                    total += (1 if digit is None else digit) * HAN_PLACES[char]
                    digit = None
                else:
                    digit = HAN_DIGITS[char]
            total += digit or 0
        if fraction and (len(fraction) > 2 or any(char not in HAN_DIGITS for char in fraction)):
            raise ValueError("价格请用有效数字，最多保留两位小数。")
        decimals = "".join(str(HAN_DIGITS[char]) for char in fraction)
        amount = Decimal(f"{total}.{decimals or '0'}")
    if amount > 99999:
        raise ValueError("单件标价须在 0 至 99999 元之间。")
    return f"{amount.normalize():f}"


def item_name(raw, after_price=False):
    raw = re.split(r"[:：]", raw)[-1].strip(" \t、,+。")
    if after_price:
        raw = re.sub(r"^(?:和(?!风)|以及|与)\s*", "", raw)
    return PRODUCT_LEAD.sub("", raw).strip(" \t「」『』《》“”\"'、")


def extract_items(clauses):
    products = []
    for clause in clauses:
        matches = list(PRICE.finditer(clause))
        if not matches:
            continue
        end = 0
        for match in matches:
            prefix = clause[end:match.start()]
            leading_unit = LEADING_UNIT.search(prefix)
            if leading_unit:
                prefix = prefix[:leading_unit.start()]
            name = item_name(prefix, bool(end))
            if not name and len(matches) == 1:
                name = item_name(clause[match.end():])
            end = match.end()
            if not name:
                continue
            try:
                price = amount_string(match["marked"] or match["plain"])
            except ValueError:
                continue
            unit = match["slash"] or match["each"] or (leading_unit["unit"] if leading_unit else "")
            products.append({"name": name[:40], "price": price, "unit": unit, "detail": ""})
    return products[:12]


def suggest_theme(text):
    for theme, words in (
        ("coffee", ("咖啡", "拿铁", "冷萃", "手冲", "茶饮", "冰茶", "乌龙", "柠檬茶", "奶茶", "红茶", "绿茶", "茉莉茶")),
        ("toast", ("吐司", "糕", "面包", "饼")),
        ("paper", ("纸", "明信片", "手账", "手帐", "画")),
        ("plant", ("绿萝", "兰", "植物", "花盆", "绿植")),
        ("clay", ("陶", "器物", "瓷")),
    ):
        if any(word in text for word in words):
            return theme
    return "market"


def parse_pitch(raw):
    text = unicodedata.normalize("NFKC", raw).strip()
    clauses = [part.strip() for part in re.split(r"[\n。;!?，,、\u3002]+", text) if part.strip()]
    draft = {"name": "", "location": "", "hours": "", "intro": "", "products": extract_items(clauses)}
    for clause in clauses:
        if PRICE.search(clause):
            continue
        explicit_name = SHOP_NAME.match(clause)
        if explicit_name and not draft["name"]:
            draft["name"] = clause[explicit_name.end():].strip(" 「」『』“”\"")
            continue
        if clause.startswith(("简介:", "介绍:")):
            draft["intro"] = clause.split(":", 1)[1].strip()
            continue
        timed_place = re.match(r"^(.+?)\s*(?:摆在|位于|在)\s*(.+)$", clause)
        if timed_place and TIME_HINT.search(timed_place[1]) and not draft["location"]:
            draft["hours"] = re.sub(r"(?:开摊|营业|出摊)$", "", timed_place[1]).strip()[:65]
            draft["location"] = timed_place[2].strip()[:60]
            continue
        place = re.match(r"^(?:地址|位置|摊位|地点)\s*(?:是|:)?\s*(.+)", clause)
        if (place or re.match(r"^(?:摊在|摆在|我在|在|位于)", clause) or STALL_HINT.search(clause)) and not draft["location"]:
            value = place[1] if place else re.sub(r"^(?:摊在|摆在|我在|在|位于)", "", clause)
            time_start = TIME_HINT.search(value)
            if time_start and time_start.start() > 0:
                draft["hours"] = re.sub(r"(?:开摊|营业|出摊)$", "", value[time_start.start():]).strip()
                value = value[:time_start.start()].strip()
            draft["location"] = value[:60]
            continue
        if TIME_HINT.search(clause) and not draft["hours"]:
            value = re.sub(r"^(?:开摊时间|营业时间|时间)\s*(?:是|:)?\s*", "", clause)
            draft["hours"] = re.sub(r"(?:开摊|营业|出摊)$", "", value).strip()[:65]
        detail = re.match(r"^(.{2,30}?)(?:是|采用|用|含有|规格|容量).+", clause)
        if detail:
            key = canonical(detail[1])
            related = [item for item in draft["products"] if key and key in canonical(item["name"])]
            if len(related) == 1 and not related[0]["detail"]:
                related[0]["detail"] = clause[:159] + "。"
    if not draft["name"] and clauses:
        first = clauses[0]
        if first not in (draft["hours"], draft["location"]) and not PRICE.search(first) and not TIME_HINT.search(first):
            draft["name"] = first.strip(" 「」『』“”\"")[:30]
    draft["name"] = draft["name"][:30]
    draft["intro"] = draft["intro"][:120]
    draft["theme"] = suggest_theme(" ".join(item["name"] for item in draft["products"]) + " " + draft["name"])
    missing = [label for key, label in (("name", "摊名"), ("location", "摊位"), ("hours", "开摊时间"), ("products", "带价格的商品")) if not draft[key]]
    return draft, missing


def verified_text(value, limit, label, optional=False):
    if not isinstance(value, str):
        raise ValueError(f"{label}格式不正确。")
    value = " ".join(value.split())
    if not value and not optional:
        raise ValueError(f"请填写{label}。")
    if len(value) > limit:
        raise ValueError(f"{label}最多填写 {limit} 个字。")
    checked = unicodedata.normalize("NFKC", value)
    if UNSUPPORTED_CLAIM.search(checked):
        raise ValueError(f"请在{label}中使用可核实的描述，去掉极限词或功效承诺。")
    if CONTACT.search(checked):
        raise ValueError(f"请移除{label}中的私人联系方式或证件信息。")
    return value


def verify_shop(data):
    if not isinstance(data, dict):
        raise ValueError("请填写店铺资料。")
    items = data.get("products")
    if not isinstance(items, list) or not 1 <= len(items) <= 12:
        raise ValueError("请填写 1 至 12 件商品。")
    theme = data.get("theme")
    if not isinstance(theme, str) or theme not in THEMES:
        raise ValueError("请选一个店铺插画。")
    shop = {
        "name": verified_text(data.get("name", ""), 30, "摊名"),
        "location": verified_text(data.get("location", ""), 60, "摊位"),
        "hours": verified_text(data.get("hours", ""), 65, "开摊时间"),
        "intro": verified_text(data.get("intro", ""), 120, "一句介绍", optional=True),
        "theme": theme,
        "sample": False,
        "products": [],
    }
    known_names = set()
    for number, item in enumerate(items, 1):
        if not isinstance(item, dict):
            raise ValueError(f"商品 {number} 格式不正确。")
        name = verified_text(item.get("name", ""), 40, f"商品 {number} 的名称")
        key = canonical(name)
        if not key or key in known_names:
            raise ValueError("请使用可以区分的商品名称。")
        known_names.add(key)
        price = verified_text(item.get("price", ""), 12, f"商品 {number} 的价格")
        shop["products"].append({
            "name": name, "price": amount_string(unicodedata.normalize("NFKC", price)),
            "unit": verified_text(item.get("unit", ""), 6, "计价单位", optional=True),
            "detail": verified_text(item.get("detail", ""), 160, "商品说明", optional=True),
        })
    return shop


PRICE_QUERY = re.compile(r"多少钱|什么价|价格|标价|几元|多钱|贵吗|怎么卖|单价|售价|price|cost")
DETAIL_QUERY = re.compile(r"配料|材料|成分|口味|规格|容量|尺寸|多大|多重|包装|几张|几件|几页|多少页|冰|热|含有|适用|ingredient")
LIVE_QUERY = re.compile(r"库存|还剩|有货|卖完|打折|优惠|便宜点|活动价|预订|外卖|配送|快递|送货|付款|刷卡|微信|电话|售后|退货|保修")
SPECIAL_QUERY = re.compile(r"过敏|能喝吗|能吃吗|减肥|治病|养生|过敏原|孕妇|儿童|无糖吗|素食|绝对|全市|全网|最好|第一")
TIME_QUERY = re.compile(r"几点|什么时候|何时|营业|开摊|收摊|开门|关门|今天开|明天开|hours|open")
LOCATION_QUERY = re.compile(r"在哪|哪里|地址|怎么走|地图|位置|几号摊|摊位|where")
MENU_QUERY = re.compile(r"卖什么|有什么|商品(?:列表|目录)?$|菜单|价目表|所有商品|全部价格|menu")
REFERENCE = re.compile(r"^(?:那)?(?:它|这款|这个|这件|这份|这一杯|那款|那个|那件|那份|刚才(?:那款|的))(?!们)(?:的)?")
ITEM_FOLLOWUP = re.compile(
    r"(?:那|然后|里面|里边|内页|这一款)?(?:有|一共|大概|分别)?"
    r"(?:多少钱|多钱|什么价|价格|怎么卖|规格|多大|多重|配料|是什么做的|有优惠|优惠|还有货|货|库存"
    r"|有什么配料|多少毫升|多少页|几页|多少张|几张|"
    r"(?:能|可以|能不能|能否|可不可以|有)(?:做|点|换|做成|换成)?(?:热|冰)(?:饮|的|款|吗)?)"
    r"(?:啊|呀|呢|吗|么)*"
)
NAME_TAIL = re.compile(r"(?:的)?(?:多少钱|什么价|价格|标价|几元|多钱|贵吗|怎么卖|是什么|是什么做的|什么配料|有什么配料|是啥|怎么样|好喝吗|有吗|有货吗|还剩多少|多少一杯|多大|几页)(?:啊|呀|呢|吗)?$")
NAME_HEAD = re.compile(r"^(?:请问|你好|您好|我想问|想问|帮我问问|我想买|想买|给我介绍一下|介绍一下|有卖|你们卖|你们有|你家有|你们的|这家有|买一下|有)+")


def price_text(item):
    return f"￥{item['price']}" + (f"/{item['unit']}" if item["unit"] else "")


def follows_previous_item(text):
    reference = REFERENCE.match(text)
    if reference:
        text = text[reference.end():]
    return (bool(reference) and not text) or bool(ITEM_FOLLOWUP.fullmatch(text))


def answer_question(shop_id, shop, question, context):
    text = canonical(question)
    items = shop["products"]
    prior = None
    if isinstance(context, dict) and context.get("shop") == shop_id:
        index = context.get("item")
        if type(index) is int and 0 <= index < len(items):
            prior = index
    if re.search(r"别家|其他店|其他摊|隔壁摊|另一个摊|跨店", text):
        return "我只知道当前摊位的页面资料。您可以打开对应摊位的店铺页查看。", None

    matched = [index for index, item in enumerate(items) if canonical(item["name"]) in text]
    if matched:
        matched = [index for index in matched if not any(
            index != other and canonical(items[index]["name"]) in canonical(items[other]["name"]) for other in matched)]
    if not matched:
        short_name = NAME_TAIL.sub("", NAME_HEAD.sub("", text)).strip("呀啊呢吗")
        if len(short_name) >= 2:
            matched = [index for index, item in enumerate(items) if short_name in canonical(item["name"])]
    if len(matched) == 1:
        selected = matched[0]
    elif not matched and prior is not None and follows_previous_item(text):
        selected = prior
    else:
        selected = None

    if SPECIAL_QUERY.search(text):
        if selected is not None and items[selected]["detail"]:
            item = items[selected]
            return f"{item['name']}的页面说明：{item['detail']} 其他成分、适用情况或保证请向摊主核实。", selected
        return "页面资料无法确认成分风险、适用情况或品质保证，请直接向摊主核实。", selected
    if LIVE_QUERY.search(text):
        lead = f"{items[selected]['name']}的页面标价为 {price_text(items[selected])}。" if selected is not None else ""
        return lead + "库存、优惠和交易安排需要摊主现场确认。", selected
    if TIME_QUERY.search(text):
        return f"页面标注的开摊时间为 {shop['hours']}。到摊前可向摊主确认当天是否有变动。", prior
    if LOCATION_QUERY.search(text):
        return f"{shop['name']}的摊位是 {shop['location']}，到市集后可按摊位牌寻找。", prior
    if len(matched) > 1:
        result = "、".join(f"{items[index]['name']} {price_text(items[index])}" for index in matched)
        return f"这几件商品的页面标价是 {result}。想继续了解哪一件？", None
    if selected is not None:
        item = items[selected]
        base = f"{item['name']}的页面标价为 {price_text(item)}。"
        if DETAIL_QUERY.search(text) or not PRICE_QUERY.search(text):
            base += f" {item['detail']}" if item["detail"] else " 页面暂无具体规格或配料说明，请向摊主确认。"
        return base, selected
    if MENU_QUERY.search(text) or re.fullmatch(r"你们(?:的)?(?:价格|多少钱|怎么卖)|价目表|多少钱|怎么卖|价格", text):
        result = "、".join(f"{item['name']} {price_text(item)}" for item in items)
        return f"本摊页面的商品有 {result}。", None
    return "这家摊的页面没有相关资料。您可以试着问某件商品的标价、开摊时间或摊位位置。", None
