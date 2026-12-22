"""Offline text detection. Only the rendered pixels reach the OCR engine."""
import base64
import json
import os
from pathlib import Path
import re
from statistics import median
import subprocess
import unicodedata

from PIL import Image, ImageOps


def windows_ocr(views):
    if os.name != "nt":
        raise OSError("Windows OCR unavailable")
    bridge = Path(__file__).with_name("ocr.ps1").read_text("ascii")
    shell = Path(os.environ["SystemRoot"]) / "System32/WindowsPowerShell/v1.0/powershell.exe"
    requests = []
    for image in views:
        size = f"{image.width} {image.height} ".encode("ascii")
        requests.append(size + base64.b64encode(image.tobytes()) + b"\n")
    # Command text is constant. The process receives only sizes and pixels on stdin.
    process = subprocess.run(
        [str(shell), "-NoProfile", "-NonInteractive", "-Command", bridge],
        input=b"".join(requests), stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
        timeout=25, creationflags=subprocess.CREATE_NO_WINDOW, check=True,
    )
    responses = [json.loads(line) for line in process.stdout.splitlines()]
    if not responses or responses[0].get("error") == "language":
        raise OSError("Missing language")
    if len(responses) != len(views) or any("lines" not in item for item in responses):
        raise OSError("Incomplete recognition")
    return [item["lines"] for item in responses]


def normalized(text):
    text = unicodedata.normalize("NFKC", text).upper()
    return re.sub(r"[\s:·_,。—\-，、/]+", "", text)


# The language pack sometimes reads the narrow capital I as 1, L or a bracket.
# Ambiguous readings alone must not be treated as an affirmative disclosure.
DECLARATION = re.compile(
    r"(?<![A-Z])(?:AI|人工智能)(?:技术|辅助|工具|模型|制作|软件|自动|参与|所|绘画|智能){0,3}(?:生成|合成)"
)
HINT = re.compile(
    r"(?<![A-Z])(?:AI(?![A-Z])|AIGENERATED|GENERATEDBYAI|A[I1L|《丨!\[\]](?:GC|生成|合成))"
    r"|人工智能|生成合成|(?:生成|合成)$"
)
CONTEXT = re.compile(r"(?:非|未|不|禁止|检测|拒绝|辨别|NON|NOT).{0,6}(?:AI|人工智能)|教程|讲座|培训|检测器|工具推荐|如何|[?？]")


def locate(words, size):
    width, height = size
    left = min(w[1] for w in words) / width
    top = min(w[2] for w in words) / height
    right = max(w[1] + w[3] for w in words) / width
    bottom = max(w[2] + w[4] for w in words) / height
    ratio = 100 * median(w[4] for w in words) / min(size)
    # 12% is a UI heuristic for proximity, not a statutory definition of an edge.
    horizontal = "左" if left < .12 else "右" if right > .88 else ""
    vertical = "上" if top < .12 else "下" if bottom > .88 else ""
    pos = horizontal + vertical
    if pos:
        pos += "角" if horizontal and vertical else "边"
    return {
        "box": [left, top, right - left, bottom - top],
        "position": pos or "画面内部",
        "edge": bool(pos),
        "percent": round(ratio, 1),
        "small": ratio < 5,
    }


def analyze_line(line, size):
    words = line["words"]
    parts = [normalized(word[0]) for word in words]
    text = "".join(parts)
    match = DECLARATION.search(text)
    hint = match or HINT.search(text)
    if not hint:
        return None
    selected = []
    offset = 0
    for word, part in zip(words, parts):
        if offset < hint.end() and offset + len(part) > hint.start():
            selected.append(word)
        offset += len(part)
    context = bool(CONTEXT.search(text))
    certain = bool(match and not context)
    return {
        "context": context,
        "status": "found" if certain else "review",
        "text": line["text"][:160],
        "reason": "请对照原图确认文字清晰，且描述的是这件作品。" if certain else
                  "文字有歧义或缺少完整提示，请核对原图和语境。",
        **locate(selected, size),
    }


def uniform(image):
    return all(low == high for low, high in image.getextrema())


def flatten(image, background):
    rgb = Image.new("RGB", image.size, background)
    rgb.paste(image, mask=image.getchannel("A"))
    return rgb


def detect(image, reader=windows_ocr):
    """Pass an orientation-corrected PIL image. A reader can supply other local word boxes."""
    alternate = None
    if "A" in image.getbands() or "transparency" in image.info:
        rgba = image.convert("RGBA")
        rgb = flatten(rgba, "white")
        # White lettering on transparency can disappear on white alone.
        if rgba.getchannel("A").getextrema()[0] < 255:
            alternate = flatten(rgba, "black")
        del rgba
    else:
        rgb = image if image.mode == "RGB" else image.convert("RGB")
    if uniform(rgb) and (alternate is None or uniform(alternate)):
        return {"status": "none", "lines": [], "method": "uniform",
                "reason": "逐像素检查为纯色，整幅画面没有可见文字。"}
    if min(image.size) < 64 or max(image.size) / min(image.size) > 12:
        return {"status": "review", "reason": "画面太小或过长，请放大原图人工复核。", "lines": []}
    gray = rgb.convert("L")
    views = []
    for limit in (1120, 1850):
        scale = min(limit / max(gray.size), limit / 400)
        size = tuple(round(value * scale) for value in gray.size)
        view = gray.resize(size, Image.Resampling.LANCZOS)
        if views:
            view = ImageOps.invert(ImageOps.autocontrast(view, cutoff=1))
        views.append(view)
    # Separate dark lettering and bright reverse text from colored backgrounds.
    small = rgb.resize(tuple(round(n * 800 / max(rgb.size)) for n in rgb.size), Image.Resampling.BICUBIC)
    views.extend([small.convert("L").point(lambda v: 0 if v < 50 else 255),
                  small.getchannel("G").point(lambda v: 0 if v < 130 else 255)])
    if alternate is not None:
        views.append(ImageOps.invert(alternate.convert("L").resize(views[0].size)))
    try:
        batches = reader(views)
    except (OSError, ValueError, subprocess.SubprocessError):
        return {"status": "review", "lines": [], "unavailable": True,
                "reason": "离线 OCR 暂不可用，请在 Windows 检查简体中文 OCR 语言包后重试，或人工复核。"}
    candidates = []
    lines = []
    for view, batch in zip(views, batches):
        for line in batch:
            if line["text"] not in lines and len(lines) < 32:
                lines.append(line["text"][:160])
            result = analyze_line(line, view.size)
            if result:
                candidates.append(result)
    if candidates:
        best = max(candidates, key=lambda item: (
            item["context"], item["status"] == "found", item["edge"], item["percent"],
        ))
        return {**best, "lines": lines}
    if not lines:
        return {"status": "review", "lines": [],
                "reason": "多次扫描均未读到文字，请放大核查淡色、小字或竖排标识。"}
    return {"status": "none", "lines": lines,
            "reason": "已识别画面文字，未匹配完整提示。小字、斜排或低对比度文字仍需人工复核。"}
