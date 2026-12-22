"""按店主营业日计算日报、滚动七日报与次日备料。"""
from collections import Counter, defaultdict
from datetime import date, timedelta

from ledger import ITEMS, SALES, Invalid


WEATHER = {"未选择": 100, "晴天": 105, "多云": 100, "小雨": 92, "大雨": 80, "高温": 90, "降温": 103}


def summary(entries):
    by_item = {}
    sale = buy = bowls = count = 0
    for entry in entries:
        if entry["void"]:
            continue
        count += 1
        for line in entry["lines"]:
            name = line["name"]
            if line["kind"] == "sale":
                sale += line["cents"]
                if line["unit"] == "碗":
                    bowls += line["qty"] // 1000
            else:
                buy += line["cents"]
            group = by_item.setdefault(name, dict(name=name, unit=line["unit"], kind=line["kind"], qty=0, cents=0))
            group["qty"] += line["qty"]
            group["cents"] += line["cents"]
    return dict(sale=sale, buy=buy, net=sale - buy, bowls=bowls, count=count,
                items=sorted(by_item.values(), key=lambda item: -item["cents"]))


def report(entries, end):
    grouped = defaultdict(list)
    for entry in entries:
        grouped[entry["day"]].append(entry)
    days = []
    for back in reversed(range(7)):
        day = (end - timedelta(days=back)).isoformat()
        daily = summary(grouped[day])
        days.append(dict(day=day, **daily))
    return dict(entries=grouped[end.isoformat()], daily=days[-1], days=days, weekly=summary(entries))


def forecast(entries, today, weather):
    if not isinstance(weather, str) or weather not in WEATHER:
        raise Invalid("请选择列表中的天气。")
    tomorrow = today + timedelta(days=1)
    # 有销售的日期才代表已记过当日销量，当天只有进货时不把销量误记成零。
    totals = defaultdict(Counter)
    for entry in entries:
        if entry["void"]:
            continue
        day = date.fromisoformat(entry["day"])
        for line in entry["lines"]:
            if line["kind"] == "sale":
                totals[day][line["name"]] += line["qty"] // 1000
    recent = sorted(day for day in totals if 0 <= (today - day).days < 7)
    same = sorted(day for day in totals if (tomorrow - day).days in (7, 14, 21, 28))
    multiplier = WEATHER[weather]
    dishes = []
    materials = Counter()
    components = defaultdict(list)
    for dish in SALES:
        name = dish["name"]
        near = [totals[d][name] for d in recent]
        peers = [totals[d][name] for d in same]
        near_total, peer_total = sum(near), sum(peers)
        # 先合并为整数分子和分母，避免浮点误差造成恰好整碗时多备一碗。
        if near and peers:
            numerator = 7 * near_total * len(peers) + 3 * peer_total * len(near)
            denominator = 10 * len(near) * len(peers)
        elif near or peers:
            numerator, denominator = near_total + peer_total, len(near) + len(peers)
        else:
            numerator, denominator = 0, 1
        divisor = 100 * denominator
        units = (numerator * multiplier + divisor - 1) // divisor
        dishes.append(dict(name=name, unit=dish["unit"], recent=near, peers=peers,
                           base=round(numerator / denominator, 3), units=units))
        for ingredient, usage in dish["recipe"].items():
            if not units:
                continue
            materials[ingredient] += units * usage
            components[ingredient].append(dict(name=name, units=units, usage=usage))
    supplies = []
    for name, exact in materials.items():
        unit = ITEMS[name]["unit"]
        step = 1000 if unit == "个" else 100
        qty = (exact + step - 1) // step * step
        supplies.append(dict(name=name, qty=qty, exact=exact, unit=unit, components=components[name]))
    return dict(tomorrow=tomorrow.isoformat(), weather=weather, factor=multiplier, factors=WEATHER,
                recent=[d.isoformat() for d in recent], peers=[d.isoformat() for d in same],
                dishes=dishes, supplies=supplies, bowls=sum(d["units"] for d in dishes if d["unit"] == "碗"))
