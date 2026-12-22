"""In-memory, insert-only XMP support for still PNG, JPEG and WebP files."""
from dataclasses import dataclass, field
from io import BytesIO
import json
import re
import struct
import xml.etree.ElementTree as ET
from xml.sax.saxutils import escape
import zlib

from PIL import Image, ImageOps


MAX_BYTES = 16 * 1024 * 1024
MAX_PIXELS = 20_000_000
MAX_METADATA = 512 * 1024
NAMESPACE = "http://www.tc260.org.cn/ns/AIGC/1.0/"
RDF = "http://www.w3.org/1999/02/22-rdf-syntax-ns#"
PNG_XMP = b"XML:com.adobe.xmp"
JPEG_XMP = b"http://ns.adobe.com/xap/1.0/\0"
FIELDS = ("Label", "ContentProducer", "ProduceID", "ReservedCode1",
          "ContentPropagator", "PropagateID", "ReservedCode2")
MIME = {"PNG": "image/png", "JPEG": "image/jpeg", "WEBP": "image/webp"}


class InvalidImage(ValueError):
    pass


def label_data(producer, number, label):
    if label not in ("1", "2", "3"):
        raise ValueError("请选择生成合成属性。")
    for value in (producer, number):
        if not isinstance(value, str) or not re.fullmatch(r"[\w.\-:/@+]{1,96}", value):
            raise ValueError("服务提供者和制作编号各需 1–96 个字、字母、数字或 . - : / @ + _，请去掉空格。")
    return dict(zip(FIELDS, (label, producer, number, "", producer, number, "")))


def png_chunk(kind, payload):
    return (struct.pack(">I", len(payload)) + kind + payload
            + struct.pack(">I", zlib.crc32(kind + payload)))


def webp_chunk(kind, payload):
    return kind + struct.pack("<I", len(payload)) + payload + b"\0" * (len(payload) % 2)


def png_text(kind, body):
    keyword, sep, payload = body.partition(b"\0")
    if not sep:
        raise InvalidImage("PNG 文本块不完整。")
    compressed = False
    if kind == b"iTXt":
        if payload[:2] not in (b"\0\0", b"\1\0"):
            raise InvalidImage("PNG 国际文本格式无效。")
        compressed = bool(payload[0])
        _, _, payload = payload[2:].split(b"\0", 2)
    if kind == b"zTXt":
        compressed = True
        payload = payload[1:]
    if compressed:
        decoder = zlib.decompressobj()
        payload = decoder.decompress(payload, MAX_METADATA + 1)
        if not decoder.eof:
            raise InvalidImage("PNG 文本块损坏或过大。")
    return keyword, payload


def decode_comment(raw):
    if isinstance(raw, str):
        return raw
    if not isinstance(raw, bytes):
        return ""
    if raw.startswith(b"UNICODE\0"):
        raw = raw[8:]
        encoding = "utf-16" if raw[:2] in (b"\xff\xfe", b"\xfe\xff") else "utf-16-be"
        if raw.startswith(b"{\0"):
            encoding = "utf-16-le"
        return raw.decode(encoding, "replace").rstrip("\0")
    return raw.removeprefix(b"ASCII\0\0\0").decode("utf-8", "replace").strip("\0")


@dataclass
class Metadata:
    kind: str
    size: tuple
    alpha: bool
    start: int = 0
    end: int = 0
    xmp: bytes = b""
    entries: list = field(default_factory=list)
    locks: list = field(default_factory=list)
    extended: bool = False

    def lock(self, why):
        if why not in self.locks:
            self.locks.append(why)

    def add_entry(self, channel, value):
        self.lock("已有标识，保留原记录。")
        if len(self.entries) >= 8:
            self.lock("仅展示前 8 条记录。")
            return
        try:
            record = json.loads(value)
            if isinstance(record, dict) and "AIGC" in record:
                record = record["AIGC"]
            if (not isinstance(record, dict) or record.get("Label") not in ("1", "2", "3")
                    or not all(isinstance(record.get(k), str) and len(record[k]) <= 4096 for k in FIELDS)):
                raise ValueError
            result = {"data": {k: record[k] for k in FIELDS}}
        except (TypeError, ValueError, RecursionError):
            result = {"partial": str(value)[:600] or "空字段"}
        self.entries.append({"channel": channel, **result})

    def parse_xmp(self, packet, start, end):
        if self.xmp:
            self.lock("存在多个 XMP 包。")
        self.xmp = packet
        self.start, self.end = start, end
        if not packet or len(packet) > MAX_METADATA or b"\0" in packet or b"<!" in packet.replace(b"<!--", b""):
            self.lock("XMP 结构特殊或过大。")
            return
        try:
            root = ET.fromstring(packet.decode("utf-8"))
        except (ET.ParseError, UnicodeError, ValueError, LookupError):
            self.lock("XMP 无法完整解析。")
            return
        count = len(self.entries)
        for node in root.iter():
            for key, value in [(node.tag, node.text), *node.attrib.items()]:
                local = key.rsplit("}", 1)[-1].lower()
                if local == "aigc":
                    channel = "XMP · TC260" if key == f"{{{NAMESPACE}}}AIGC" else "XMP · AIGC"
                    self.add_entry(channel, value or "")
                elif local in ("hasextendedxmp", "digitalsourcetype", "manifest", "provenance"):
                    self.lock("含来源凭据或扩展元数据。")
        if len(self.entries) == count and re.search(rb"aigc|c2pa|ai_label", packet, re.I):
            self.lock("XMP 含其他标识线索。")
        if packet.count(b"</rdf:RDF>") != 1 or not any(n.tag == f"{{{RDF}}}RDF" for n in root.iter()):
            self.lock("现有 XMP 结构仅支持读取。")
        if self.kind == "JPEG" and len(packet) > 62_000:
            self.lock("现有 XMP 接近 JPEG 容量上限。")

    def parse_png(self, raw):
        offset = 8
        while offset + 12 <= len(raw):
            length, kind = struct.unpack_from(">I4s", raw, offset)
            end = offset + 12 + length
            if end > len(raw) or zlib.crc32(raw[offset+4:end-4]) != int.from_bytes(raw[end-4:end], "big"):
                raise InvalidImage("PNG 块损坏，请选择完整原图。")
            body = raw[offset+8:end-4]
            if kind == b"IDAT" and not self.start:
                self.start = self.end = offset
            if kind in (b"caBX", b"dSIG"):
                self.lock("发现签名或内容凭据。")
            if kind in (b"tEXt", b"iTXt", b"zTXt"):
                key, value = png_text(kind, body)
                if key == PNG_XMP:
                    self.parse_xmp(value, offset, end)
                elif b"aigc" in key.lower() or b"ai_label" in key.lower() or b'"aigc"' in value.lower():
                    self.add_entry(f"PNG · {kind.decode()}", value.decode("utf-8", "replace"))
            if kind == b"IEND":
                if end != len(raw) or length or not self.start:
                    raise InvalidImage("PNG 文件结尾异常。")
                return
            offset = end
        raise InvalidImage("PNG 文件不完整。")

    def parse_jpeg(self, raw):
        offset = 2
        while offset + 4 <= len(raw):
            if raw[offset] != 255:
                raise InvalidImage("JPEG 文件结构异常。")
            if raw[offset+1] == 255:
                offset += 1
                continue
            code = raw[offset+1]
            length = int.from_bytes(raw[offset+2:offset+4], "big")
            end = offset + 2 + length
            if length < 2 or end > len(raw):
                raise InvalidImage("JPEG 段长度异常。")
            segment = raw[offset+4:end]
            if code == 0xDA:
                if not self.start:
                    self.start = self.end = offset
                if not raw.endswith(b"\xff\xd9") or JPEG_XMP in raw[end:]:
                    self.lock("扫描数据后含附加内容。")
                return
            if code == 0xE1 and segment.startswith(JPEG_XMP):
                self.parse_xmp(segment[len(JPEG_XMP):], offset, end)
            elif code == 0xEB or segment.startswith(b"http://ns.adobe.com/xmp/extension/"):
                self.lock("含内容凭据或扩展 XMP。")
            elif code == 0xFE and b"aigc" in segment.lower():
                self.add_entry("JPEG · COM", decode_comment(segment))
            elif 0xE0 <= code <= 0xEF and b"aigc" in segment.replace(b"\0", b"").lower():
                self.lock("其他 JPEG 元数据含标识线索。")
            offset = end
        raise InvalidImage("JPEG 缺少图像数据。")

    def parse_webp(self, raw):
        if int.from_bytes(raw[4:8], "little") + 8 != len(raw):
            raise InvalidImage("WebP 容器长度异常。")
        self.start = self.end = len(raw)
        offset = 12
        while offset + 8 <= len(raw):
            kind, length = struct.unpack_from("<4sI", raw, offset)
            end = offset + 8 + length + length % 2
            if end > len(raw):
                raise InvalidImage("WebP 块长度异常。")
            if kind == b"VP8X":
                if length != 10 or offset != 12:
                    raise InvalidImage("WebP 扩展头异常。")
                self.extended = True
            if kind == b"XMP ":
                self.parse_xmp(raw[offset+8:offset+8+length], offset, end)
            if kind == b"C2PA":
                self.lock("发现内容凭据。")
            offset = end
        if offset != len(raw):
            raise InvalidImage("WebP 文件不完整。")

    def summary(self):
        return {"records": self.entries, "lock": "".join(self.locks)}

    def insert(self, raw, data):
        if self.locks:
            raise ValueError("已保护原文件。" + "".join(self.locks))
        text = escape(json.dumps(data, ensure_ascii=True, separators=(",", ":")))
        description = (
            f'<rdf:Description xmlns:rdf="{RDF}" rdf:about="" xmlns:TC260="{NAMESPACE}">'
            f"<TC260:AIGC>{text}</TC260:AIGC></rdf:Description>"
        ).encode("ascii")
        packet = self.xmp or (
            f'<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="{RDF}"></rdf:RDF></x:xmpmeta>'
        ).encode("ascii")
        packet = packet.replace(b"</rdf:RDF>", description + b"</rdf:RDF>", 1)
        if self.kind == "PNG":
            chunk = png_chunk(b"iTXt", PNG_XMP + b"\0\0\0\0\0" + packet)
        elif self.kind == "JPEG":
            length = len(JPEG_XMP) + len(packet) + 2
            if length > 65535:
                raise ValueError("合并后超过 JPEG 的 APP1 容量。")
            chunk = b"\xff\xe1" + struct.pack(">H", length) + JPEG_XMP + packet
        else:
            chunk = webp_chunk(b"XMP ", packet)
        result = raw[:self.start] + chunk + raw[self.end:]
        if self.kind == "WEBP":
            if self.extended:
                result = result[:20] + bytes([result[20] | 4]) + result[21:]
            else:
                header = bytes([4 | (16 if self.alpha else 0), 0, 0, 0])
                header += b"".join((n - 1).to_bytes(3, "little") for n in self.size)
                result = result[:12] + webp_chunk(b"VP8X", header) + result[12:]
            result = b"RIFF" + struct.pack("<I", len(result) - 8) + result[8:]
        return result


def inspect_image(raw):
    if not raw or len(raw) > MAX_BYTES:
        raise InvalidImage("请选择非空且不超过 16 MB 的图片。")
    try:
        with Image.open(BytesIO(raw), formats=list(MIME)) as image:
            if image.width * image.height > MAX_PIXELS or max(image.size) > 12000:
                raise InvalidImage("图片超过 2000 万像素或长边超过 12000 像素。")
            if getattr(image, "n_frames", 1) != 1 or getattr(image, "is_animated", False):
                raise InvalidImage("暂不支持多帧图，请选择静态图片。")
            image.load()
            meta = Metadata(image.format, image.size, "A" in image.getbands())
            if image.format == "PNG":
                meta.parse_png(raw)
            elif image.format == "JPEG":
                meta.parse_jpeg(raw)
            else:
                meta.parse_webp(raw)
            exif = image.getexif()
            for directory in (exif, exif.get_ifd(0x8769)):
                comment = decode_comment(directory.get(0x9286))
                if "aigc" in comment.lower():
                    meta.add_entry("EXIF · UserComment", comment)
            return ImageOps.exif_transpose(image), meta
    except InvalidImage:
        raise
    except (OSError, ValueError, SyntaxError, IndexError, TypeError, KeyError, struct.error,
            Image.DecompressionBombError, OverflowError, zlib.error) as error:
        raise InvalidImage("图片损坏或格式不支持，请选择静态 PNG、JPEG 或 WebP 原图。") from error


def write_copy(raw, producer, number, label):
    data = label_data(producer, number, label)
    image, metadata = inspect_image(raw)
    output = metadata.insert(raw, data)
    if len(output) > MAX_BYTES:
        raise ValueError("写入后的副本超过 16 MB，无法回读。")
    check, again = inspect_image(output)
    if (len(again.entries) != 1 or again.entries[0].get("data") != data
            or image.size != check.size or image.mode != check.mode or image.tobytes() != check.tobytes()):
        raise ValueError("副本回读或像素校验失败，已停止导出。")
    return output, metadata.kind
