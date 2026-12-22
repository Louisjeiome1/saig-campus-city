"use strict";
const byId = id => document.getElementById(id);
const controls = {code: 0, w: 2, h: 3, bleed: 4, material: 5};
let rows = [];
let assets = new Map();
let current = 0;
let sampleMode = false;
let busy = false;

function report(text, error = false) {
  byId("feedback").textContent = text;
  byId("feedback").classList.toggle("bad", error);
}

function dimensions(row) {
  return [+row[2] + 2 * row[4], +row[3] + 2 * row[4]];
}

function inspect(row) {
  const [code, name, w, h, bleed, material] = row;
  const asset = assets.get(name);
  if (!/^[A-Za-z0-9一-龥][A-Za-z0-9一-龥_-]{0,23}$/.test(code) ||
      /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i.test(code)) return "请使用有效的物料编号";
  if (rows.some(other => other !== row && other[0].toLowerCase() === code.toLowerCase())) return "编号重复，请改名";
  if (!material.trim()) return "请补充材质";
  if (![w, h, bleed].every(v => /^\d{1,4}(\.\d{1,2})?$/.test(v)) ||
      +w < 30 || +w > 2400 || +h < 30 || +h > 2400 || +bleed < 1 || +bleed > 10) {
    return "成品边长 30–2400 mm，出血 1–10 mm，最多两位小数";
  }
  if (!asset) return "缺少设计稿 " + name;
  const [width, height] = dimensions(row);
  const ppi = Math.min(asset.w / width, asset.h / height) * 25.4;
  if (ppi < 300 - 1e-6) {
    return "分辨率不足，请换用至少 " + Math.ceil(width * 300 / 25.4) + " × " +
      Math.ceil(height * 300 / 25.4) + " 像素的原图";
  }
  return "";
}

function preview() {
  const row = rows[current];
  const asset = row && assets.get(row[1]);
  const paper = byId("paper");
  const [width, height] = row ? dimensions(row) : [0, 0];
  const show = asset && width > 0 && height > 0 && Math.min(+row[2], +row[3], +row[4]) > 0;
  paper.hidden = !show;
  byId("empty").hidden = !!show;
  byId("empty").textContent = row ? (asset ? "请核对成品尺寸" : "待匹配 · " + row[1]) : "导入尺寸表，或直接选择图片";
  byId("pixels").textContent = asset ? asset.w + " × " + asset.h : "—";
  byId("full").textContent = show ? +width.toFixed(2) + " × " + +height.toFixed(2) + " mm" : "—";
  byId("ppi").textContent = "—";
  byId("crop").textContent = "";
  byId("previewName").textContent = row ? row[1] : "印前预览";
  if (!show) return;
  const ppi = Math.min(asset.w / width, asset.h / height) * 25.4;
  byId("ppi").textContent = Math.floor(ppi + 1e-6) + " ppi";
  const loss = 1 - (width * height) * Math.pow(ppi / 25.4, 2) / (asset.w * asset.h);
  byId("crop").textContent = loss > .005 ? "居中裁去 " + (loss * 100).toFixed(1) + "%" : "原图比例匹配";
  const board = byId("board");
  const scale = Math.min((board.clientWidth - 84) / width, (board.clientHeight - 82) / height);
  const pad = scale * +row[4];
  paper.style.width = width * scale + "px";
  paper.style.height = height * scale + "px";
  byId("image").src = asset.url;
  byId("trim").style.inset = pad + "px";
  byId("trim").hidden = !byId("guide").checked;
  byId("widthMark").textContent = row[2] + " mm";
  byId("heightMark").textContent = row[3] + " mm";
  byId("widthMark").style.top = -(pad + 34) + "px";
  byId("heightMark").style.right = -(pad + 23) + "px";
}

function update() {
  const errors = rows.map(inspect);
  const valid = errors.filter(text => !text).length;
  byId("total").textContent = valid + " / " + rows.length + " 就绪";
  byId("status").classList.toggle("bad", !!errors[current]);
  byId("status").textContent = rows.length ? errors[current] || "就绪 · " + rows[current][0] + ".pdf" : "等待设计稿";
  byId("batch").disabled = busy || valid !== rows.length || !rows.length;
  byId("single").disabled = busy || !rows.length || !!errors[current];
  byId("fields").disabled = busy || !rows.length;
  for (const id of ["tableButton", "artButton", "clear", "sample"]) byId(id).disabled = busy;
  const list = byId("list");
  rows.forEach((row, index) => {
    const button = list.children[index];
    button.setAttribute("aria-pressed", current === index);
    button.classList.toggle("bad", !!errors[index]);
    button.title = errors[index] || "可导出";
    button.querySelector("b").textContent = row[0] || "待编号";
    button.querySelector("small").textContent = row[2] + " × " + row[3] + " mm";
    button.setAttribute("aria-label", row[0] + " " + button.title);
  });
  preview();
}

function select(index) {
  current = index;
  for (const [id, col] of Object.entries(controls)) byId(id).value = rows[index]?.[col] ?? "";
  update();
}

function renderList() {
  const items = rows.map((row, index) => {
    const asset = assets.get(row[1]);
    const item = document.createElement("button");
    item.className = "item";
    const thumb = document.createElement(asset ? "img" : "span");
    if (asset) {
      thumb.src = asset.url;
      thumb.alt = "";
    } else thumb.className = "thumb";
    const data = document.createElement("span");
    data.append(document.createElement("b"), document.createElement("small"));
    item.append(thumb, data);
    item.onclick = () => select(index);
    return item;
  });
  byId("list").replaceChildren(...items);
  select(Math.min(current, Math.max(0, rows.length - 1)));
}

function discard() {
  for (const asset of assets.values()) if (asset.file) URL.revokeObjectURL(asset.url);
  assets.clear();
  rows = [];
  current = 0;
  sampleMode = false;
}

async function request(url, init) {
  const response = await fetch(url, init);
  if (!response.ok) throw new Error(await response.text());
  return response;
}

async function readTable(blob) {
  return (await request("/table", {method: "POST", body: blob})).json();
}

async function imageInfo(url, file = null) {
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
    if (image.naturalWidth * image.naturalHeight > 50000000) throw new Error();
    return {url, w: image.naturalWidth, h: image.naturalHeight, file};
  } catch {
    if (file) URL.revokeObjectURL(url);
    throw new Error("请使用完整的 PNG 或 JPG，每张不超过 5000 万像素。");
  }
}

async function samples() {
  const table = await readTable(await (await request("/source/sizes.csv")).blob());
  const loaded = new Map();
  for (const row of table) loaded.set(row[1], await imageInfo("source/" + row[1]));
  discard();
  assets = loaded;
  sampleMode = true;
  rows = table;
  renderList();
  report("已载入江岸系列样稿。可修改规格或换用自己的图片。");
}

async function importTable(file) {
  const parsed = await readTable(file);
  if (sampleMode) discard();
  rows = parsed;
  current = 0;
  renderList();
  report("已读取 " + rows.length + " 种物料。请选择同名图片。");
}

async function importArt(files) {
  if (files.length > 40 || files.reduce((sum, file) => sum + file.size, 0) > 60 * 1024 ** 2)
    throw new Error("每批最多 40 张，合计至多 60 MB。");
  const create = sampleMode || !rows.length;
  const pending = new Map();
  try {
    for (const file of files) {
      if (!/\.(png|jpe?g)$/i.test(file.name)) throw new Error("请选择 PNG 或 JPG。");
      if (pending.has(file.name)) throw new Error("多张图片同名，请分批导入。");
      if (!create && !rows.some(row => row[1] === file.name)) throw new Error("尺寸表中找不到 " + file.name);
      pending.set(file.name, await imageInfo(URL.createObjectURL(file), file));
    }
  } catch (error) {
    for (const asset of pending.values()) URL.revokeObjectURL(asset.url);
    throw error;
  }
  if (create) discard();
  for (const [name, asset] of pending) {
    const previous = assets.get(name);
    if (previous?.file) URL.revokeObjectURL(previous.url);
    assets.set(name, asset);
    if (create) {
      const code = "P-" + String(rows.length + 1).padStart(2, "0");
      const mm = pixels => String(Math.max(30, Math.floor(pixels * 25.4 / 300 - 6)));
      rows.push([code, name, mm(asset.w), mm(asset.h), "3", "250g 哑粉纸"]);
    }
  }
  renderList();
  report(create ? "按 300 ppi 估算成品尺寸，请核对材质和尺寸。" : "已更新 " + files.length + " 幅设计稿。");
}

function encode(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(",")[1]);
    reader.onerror = () => reject(new Error("无法读取设计稿，请重新选择。"));
    reader.readAsDataURL(file);
  });
}

async function download(single) {
  const selected = single ? [rows[current]] : rows;
  const files = Object.create(null);
  const names = new Set(selected.map(row => row[1]));
  let bytes = 0;
  report("正在生成 " + selected.length + " 份 PDF…");
  for (const name of names) {
    const file = assets.get(name).file;
    if (!file) continue;
    bytes += file.size;
    if (bytes > 60 * 1024 ** 2) throw new Error("总图稿超过 60 MB，请分批导出。");
    files[name] = await encode(file);
  }
  const response = await request("/export", {
    method: "POST", headers: {"Content-Type": "application/json"},
    body: JSON.stringify({rows: selected, samples: sampleMode, files, single})
  });
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.download = single ? selected[0][0] + ".pdf" : "印刷文件-" + selected.length + "份.zip";
  link.href = url;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  report("已生成 " + link.download + "，请在浏览器下载列表中查看。");
}

async function action(task) {
  if (busy) return;
  busy = true;
  update();
  try { await task(); }
  catch (error) { report(error.message, true); }
  finally { busy = false; update(); }
}

for (const [id, col] of Object.entries(controls)) {
  byId(id).oninput = e => {
    rows[current][col] = e.target.value.trim();
    update();
  };
}
for (const id of ["art", "table"]) {
  byId(id + "Button").onclick = () => byId(id).click();
  byId(id).onchange = e => {
    const files = [...e.target.files];
    e.target.value = "";
    if (files.length) action(() => id === "art" ? importArt(files) : importTable(files[0]));
  };
}
byId("single").onclick = () => action(() => download(true));
byId("batch").onclick = () => action(() => download(false));
byId("guide").onchange = preview;
byId("sample").onclick = () => {
  if (!rows.length || confirm("重新载入示例将替换当前队列，继续吗？")) action(samples);
};
byId("clear").onclick = () => {
  if (rows.length && !confirm("清空本页队列和未导出的修改？")) return;
  discard();
  renderList();
  report("可导入尺寸表或直接选择图片。");
};
new ResizeObserver(preview).observe(byId("board"));
action(samples);
