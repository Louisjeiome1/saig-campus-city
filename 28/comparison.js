/* Pixel comparison is independent of file names, point IDs and the storage layer. */
window.PhotoCheck = (() => {
  "use strict";

  const width = 36;
  const height = 27;
  const limit = 24 * 1024 * 1024;
  const allowed = "仅支持 JPEG、PNG、WebP 静态图片，请转换格式后重选。";

  function dimensions(data) {
    const text = (start, count) => String.fromCharCode(
      ...new Uint8Array(data.buffer, start, count)
    );
    if (data.byteLength < 32) throw new Error("图片内容不完整，请重新选择。");
    if (data.getUint32(0) === 0x89504e47 && data.getUint32(4) === 0x0d0a1a0a) {
      if (text(12, 4) !== "IHDR") throw new Error(allowed);
      let offset = 8;
      while (offset + 8 <= data.byteLength) {
        const tag = text(offset + 4, 4);
        if (tag === "acTL") throw new Error(allowed);
        if (tag === "IDAT") break;
        offset += 12 + data.getUint32(offset);
      }
      return [data.getUint32(16), data.getUint32(20)];
    }
    if (text(0, 4) === "RIFF" && text(8, 4) === "WEBP") {
      const tag = text(12, 4);
      if (tag === "VP8X" && !(data.getUint8(20) & 2)) {
        return [1 + (data.getUint32(24, true) & 0xffffff),
                1 + (data.getUint32(27, true) & 0xffffff)];
      }
      if (tag === "VP8 ") {
        return [data.getUint16(26, true) & 0x3fff, data.getUint16(28, true) & 0x3fff];
      }
      if (tag === "VP8L") {
        const packed = data.getUint32(21, true);
        return [1 + (packed & 0x3fff), 1 + ((packed >>> 14) & 0x3fff)];
      }
    }
    if (data.getUint16(0) === 0xffd8) {
      let offset = 2;
      while (offset + 9 < data.byteLength && data.getUint8(offset) === 0xff) {
        const marker = data.getUint8(offset + 1);
        if (marker === 0xff) {
          offset++;
          continue;
        }
        if ([0xc0, 0xc1, 0xc2].includes(marker)) {
          return [data.getUint16(offset + 7), data.getUint16(offset + 5)];
        }
        const size = data.getUint16(offset + 2);
        if (size < 2 || marker === 0xda) break;
        offset += size + 2;
      }
    }
    throw new Error(allowed);
  }

  async function decode(source) {
    const image = new Image();
    const url = typeof source === "string" ? source : URL.createObjectURL(source);
    try {
      image.src = url;
      await image.decode();
      return image;
    } catch {
      throw new Error("无法解码图片，请重新拍摄或换一张完整的照片。");
    } finally {
      if (typeof source !== "string") URL.revokeObjectURL(url);
    }
  }

  function draw(image, w, h) {
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("当前设备图像内存不足，请缩小照片再试。");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, w, h);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(image, 0, 0, w, h);
    return ctx;
  }

  async function prepare(file) {
    if (!file?.size) throw new Error("请选择有内容的照片。");
    if (file.size > limit) throw new Error("照片超过 24 MB，请压缩后重选。");
    const bytes = new DataView(await file.arrayBuffer());
    const [w, h] = dimensions(bytes);
    if (Math.min(w, h) < 64) throw new Error("图片过小，短边至少需要 64 像素。");
    if (w * h > 50000000 || Math.max(w, h) > 12000) {
      throw new Error("分辨率过高，请缩小至 5000 万像素、单边 12000 像素以内。");
    }
    if (Math.max(w / h, h / w) > 5) throw new Error("图片过长，请裁出点位主体后重选。");
    const image = await decode(file);
    const scale = Math.min(1, 1800 / Math.max(image.naturalWidth, image.naturalHeight));
    const { canvas } = draw(image, Math.round(image.naturalWidth * scale),
      Math.round(image.naturalHeight * scale));
    // Re-encoding only the rendered bitmap removes the original EXIF, GPS and filename.
    const photo = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", 0.89));
    canvas.width = 0;
    if (!photo) throw new Error("照片处理失败，请缩小文件重试。");
    return photo;
  }

  async function sample(source) {
    const image = await decode(source);
    const ctx = draw(image, width, height);
    const data = ctx.getImageData(0, 0, width, height).data;
    const pixels = [];
    let mean = 0;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i], g = data[i + 1], b = data[i + 2];
      const light = 0.299 * r + 0.587 * g + 0.114 * b;
      mean += light;
      pixels.push({ r, g, b, light });
    }
    mean /= pixels.length;
    const spread = Math.sqrt(pixels.reduce((total, px) =>
      total + (px.light - mean) ** 2, 0) / pixels.length);
    return { pixels, mean, spread, aspect: image.naturalWidth / image.naturalHeight,
      signature: ctx.canvas.toDataURL("image/png").split(",")[1] };
  }

  function compare(reference, field) {
    const brightness = field.mean - reference.mean;
    const correction = Math.min(24, Math.max(-24, brightness));
    let color = 0, layout = 0, changed = 0;
    const zones = Array(9).fill(0);
    for (let i = 0; i < reference.pixels.length; i++) {
      const a = reference.pixels[i], b = field.pixels[i];
      const light = b.light - a.light;
      const red = b.r - a.r, green = b.g - a.g, blue = b.b - a.b;
      const chroma = Math.hypot(red - light, green - light, blue - light) / Math.sqrt(3);
      color += chroma;
      layout += Math.abs(light - correction);
      const distance = Math.hypot(red - correction, green - correction, blue - correction);
      if (distance / Math.sqrt(3) >= 45) {
        const row = Math.floor(i / width / (height / 3));
        const column = Math.floor(i % width / (width / 3));
        zones[row * 3 + column]++;
        changed++;
      }
    }
    const count = width * height;
    const percent = value => Math.round(value * 1000) / 10;
    const area = percent(changed / count);
    const chroma = percent(color / count / 255);
    const structure = percent(layout / count / 255);
    const regions = zones.map(n => Math.round(n * 900 / count));
    const reasons = [];
    if (area >= 26) reasons.push("大面积像素变化");
    if (chroma >= 9) reasons.push("整体配色偏差大");
    if (structure >= 14) reasons.push("明暗布局变化大");
    if (area >= 12 && Math.max(...regions) >= 70) reasons.push("局部主体变化集中");
    let status = reasons.length ? "mismatch" : "done";
    if (!reasons.length && (area >= 12 || chroma >= 5 || structure >= 8)) {
      reasons.push("差异接近预警范围");
    }
    if (Math.abs(brightness) > 36) reasons.push("现场与效果图曝光差异大");
    if (Math.abs(Math.log(field.aspect / reference.aspect)) > Math.log(1.28)) {
      reasons.push("画幅差异较大，建议按效果图取景");
    }
    if (Math.min(field.spread, reference.spread) < 9) reasons.push("画面细节少");
    if (status === "done" && reasons.length) status = "review";
    if (!reasons.length) reasons.push("色彩与明暗布局接近");
    return { status, area, chroma, structure, regions, reasons };
  }

  return { prepare, sample, compare };
})();
