THEMES = {
    "coffee": {"label": "咖啡和茶饮", "art": "coffee.webp"},
    "paper": {"label": "纸品与插画", "art": "paper.webp"},
    "toast": {"label": "市集小食", "art": "toast.webp"},
    "plant": {"label": "绿植与园艺", "art": "plant.webp"},
    "clay": {"label": "手作器物", "art": "clay.webp"},
    "market": {"label": "通用摊位", "art": "market.webp"},
}

SAMPLES = {
    "coffee-lane": {
        "name": "巷口咖啡铺", "location": "黎黄陂路市集 A12 摊", "hours": "周六 10:00–17:30",
        "theme": "coffee", "intro": "在巷口喝杯咖啡。", "sample": True,
        "products": [
            {"name": "冰美式", "price": "16", "unit": "杯", "detail": "浓缩咖啡、饮用水、冰块。"},
            {"name": "燕麦拿铁", "price": "24", "unit": "杯", "detail": "浓缩咖啡配燕麦饮，可选热饮或冰饮。"},
            {"name": "橙香冷萃", "price": "26", "unit": "杯", "detail": "冷萃咖啡配橙片，仅冰饮。"},
        ],
    },
    "paper-corner": {
        "name": "页角印社", "location": "黎黄陂路市集 B03 摊", "hours": "周日 11:00–18:00",
        "theme": "paper", "intro": "把街角画在纸上。", "sample": True,
        "products": [
            {"name": "拱窗明信片", "price": "8", "unit": "张", "detail": "手绘拱窗图案，背面留白。"},
            {"name": "老街线稿本", "price": "32", "unit": "本", "detail": "A6 开本，48 页空白内页。"},
            {"name": "红砖贴纸组", "price": "12", "unit": "组", "detail": "每组 4 张纸贴，图案各不相同。"},
        ],
    },
    "toast-shed": {
        "name": "热压小站", "location": "黎黄陂路市集 C07 摊", "hours": "周六 11:30–16:30",
        "theme": "toast", "intro": "两片吐司，夹一份午餐。", "sample": True,
        "products": [
            {"name": "番茄芝士吐司", "price": "18", "unit": "份", "detail": "含小麦、牛奶，夹番茄与芝士。"},
            {"name": "蘑菇洋葱吐司", "price": "20", "unit": "份", "detail": "含小麦，夹蘑菇与洋葱。"},
            {"name": "柚子气泡水", "price": "12", "unit": "杯", "detail": "柚子酱配苏打水，仅冰饮。"},
        ],
    },
    "window-garden": {
        "name": "窗边植物所", "location": "黎黄陂路市集 D08 摊", "hours": "周日 09:30–16:30",
        "theme": "plant", "intro": "给窗台留一点绿色。", "sample": True,
        "products": [
            {"name": "虎皮兰小盆", "price": "28", "unit": "盆", "detail": "含一株虎皮兰和一只排水盆，盆口约 9 厘米。"},
            {"name": "迷你绿萝", "price": "18", "unit": "盆", "detail": "含一株绿萝和一只育苗盆。"},
            {"name": "素色陶盆", "price": "16", "unit": "个", "detail": "空盆，底部带排水孔。"},
        ],
    },
    "clay-studio": {
        "name": "泥边器物", "location": "黎黄陂路市集 E15 摊", "hours": "周六 10:30–17:00",
        "theme": "clay", "intro": "慢慢捏出日常器物。", "sample": True,
        "products": [
            {"name": "青釉小碟", "price": "36", "unit": "只", "detail": "手作陶碟，直径约 10 厘米。"},
            {"name": "白釉把手杯", "price": "58", "unit": "只", "detail": "手作陶杯，容量约 200 毫升。"},
            {"name": "素陶线香座", "price": "22", "unit": "只", "detail": "陶制线香座，不含线香。"},
        ],
    },
}


def example_text(shop):
    items = "，".join(f"{item['name']}{item['price']}元/{item['unit']}" for item in shop["products"])
    return f"我的摊叫{shop['name']}。在{shop['location']}，{shop['hours']}开摊。卖{items}。"
