const $ = id => document.getElementById(id);
const state = {items: [], index: 0};

const escapeHtml = value => String(value == null ? "" : value).replace(/[&<>"']/g, char => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[char]));

function showMessage(text, kind) {
  const box = $("message");
  box.hidden = !text;
  box.className = kind || "error";
  box.textContent = text;
}

function setStatus(id, text, kind) {
  const element = $(id);
  element.hidden = !text;
  element.className = "status " + (kind || "");
  element.textContent = text;
}

function current() {
  return state.items[state.index];
}

function formatBytes(value) {
  return (value / 1048576).toFixed(2) + " MB";
}

function readFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result));
    reader.onerror = () => reject(new Error("读取图片失败，请重试。"));
    reader.readAsArrayBuffer(file);
  });
}

function sampleUrl(name) {
  const suffix = name === "river" ? "jpg" : name === "hills" ? "png" : "webp";
  return "/samples/" + name + "." + suffix;
}

function drawQueue() {
  $("queue").innerHTML = state.items.map((item, index) =>
    '<button class="thumb ' + (index === state.index ? "selected" : "") +
    '" data-index="' + index + '" type="button"><img src="' + item.url +
    '" alt=""><span>' + escapeHtml(item.name) + "</span></button>").join("");
  document.querySelectorAll(".thumb").forEach(button => {
    button.onclick = () => {
      if (Number(button.dataset.index) === state.index) return;
      state.index = Number(button.dataset.index);
      loadCurrent();
    };
  });
  $("progress").textContent = state.items.length ? (state.index + 1) + " / " + state.items.length : "";
}

function selectItems(items) {
  if (!items.length) return;
  showMessage("");
  if (items.length > 20) {
    showMessage("本次最多选择 20 张图片，已取前 20 张。");
    items = items.slice(0, 20);
  }
  const allowed = items.filter(file =>
    ["image/png", "image/jpeg", "image/webp"].includes(file.type) &&
    file.size <= 16 * 1024 * 1024);
  if (!allowed.length) {
    showMessage("没有可用的静态 PNG、JPEG 或 WebP，或文件超过 16 MB。");
    return;
  }
  state.items.forEach(item => URL.revokeObjectURL(item.url));
  state.items = allowed.map(file => ({
    file, name: file.name, url: URL.createObjectURL(file), bytes: null, result: null, record: null
  }));
  state.index = 0;
  $("trayTitle").textContent = "本次图片";
  $("reset").hidden = false;
  drawQueue();
  loadCurrent();
}

async function loadCurrent() {
  const item = current();
  if (!item) return;
  $("downloadBox").hidden = true;
  $("writeForm").reset();
  setStatus("saveStatus", "");
  setStatus("writeStatus", "");
  setBusy(true);
  drawQueue();
  try {
    if (!item.bytes) item.bytes = await readFile(item.file);
    if (item !== current()) return;
    $("fileName").textContent = item.name;
    $("image").src = item.url;
    $("art").hidden = false;
    $("placeholder").hidden = true;
    $("zoom").disabled = false;
    $("dimensions").textContent = formatBytes(item.bytes.length);
    if (!item.result) await analyze(item);
    if (item !== current()) return;
    item.record = savedRecord(item.result.digest);
    renderResult(item.result);
    hydrateSource();
    switchTab("visible");
  } catch (error) {
    if (item === current()) showMessage(error.message);
  } finally {
    if (item === current()) setBusy(false);
  }
}

function setBusy(busy) {
  $("loading").hidden = !busy;
  $("retry").disabled = busy || !current();
  const blocked = busy || !current()?.result;
  for (const button of document.querySelectorAll("#tabs button")) button.disabled = blocked;
  if (blocked) {
    for (const id of ["visible", "meta", "source"]) $(id).hidden = true;
  }
}

async function analyze(item) {
  if (!item.pending) {
    item.pending = fetch("/api/analyze", {
      method: "POST",
      headers: {"Content-Type": "application/octet-stream"},
      body: item.bytes
    }).then(async response => {
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "检查失败。");
      item.result = result;
    }).finally(() => { item.pending = null; });
  }
  await item.pending;
}

function renderResult(data) {
  $("visible").hidden = false;
  const ocr = data.ocr || {};
  const meta = data.metadata || {};
  const status = ocr.status || "review";
  $("fileName").textContent = current().name;
  $("dimensions").textContent = data.width + " × " + data.height + " · " +
    data.format + " · " + formatBytes(current().bytes.length);
  $("verdict").textContent = status === "found" ? "发现显式标识" :
    status === "none" ? "未读到完整标识" : "请人工复核";
  $("reason").textContent = ocr.reason || "";
  $("outcome").className = "outcome " + status;
  $("indicator").className = status;
  $("found").hidden = status !== "found" && status !== "review";
  if (!$("found").hidden) {
    $("phrase").textContent = ocr.text || "未读到完整提示";
    $("location").textContent = ocr.position || "未确定";
    $("height").textContent = ocr.percent ? ocr.percent + "%" + (ocr.small ? " · 低于 5%" : "") : "未确定";
    $("flags").hidden = !ocr.small;
    $("flags").textContent = "估计字高低于短边 5%，请按原图复核。";
  }
  $("lines").textContent = (ocr.lines || []).join("\n") || "OCR 未读到文字。";
  $("metaLink").textContent = meta.records && meta.records.length ?
    "发现 " + meta.records.length + " 条 · 查看详情" : "未发现 · 写入新副本";
  $("metaLink").onclick = () => switchTab("meta");
}

function switchTab(id) {
  ["visible", "meta", "source"].forEach(name => $(name).hidden = name !== id);
  document.querySelectorAll("#tabs button").forEach(button =>
    button.setAttribute("aria-pressed", String(button.dataset.tab === id)));
  if (id === "meta") renderMeta();
}

function renderMeta() {
  const meta = (current().result || {}).metadata || {};
  const records = meta.records || [];
  $("metaTitle").textContent = records.length ? "已读到隐式标识" : "没有读到 TC260 标识";
  $("records").innerHTML = records.length ? records.map(record => {
    const content = record.data || {};
    return '<div class="record"><b>' + escapeHtml(record.channel) +
      "</b><pre>" + escapeHtml(JSON.stringify(content, null, 2)) + "</pre></div>";
  }).join("") : '<p class="hint">可以为有权首次填写的图片写入副本。复杂或已有凭据会锁定写入。</p>';
  $("locked").hidden = !meta.lock;
  $("locked").textContent = meta.lock ? "写入保护：" + meta.lock : "";
  $("writeForm").hidden = Boolean(meta.lock);
}

async function postCopy() {
  if (!$("writeForm").reportValidity()) return;
  const item = current();
  item.copy = null;
  $("downloadBox").hidden = true;
  $("write").disabled = true;
  setStatus("writeStatus", "正在写入并逐像素回读…");
  try {
    const options = {
      label: $("labelType").value,
      producer: $("producer").value.trim(),
      number: $("number").value.trim(),
      confirmed: $("confirmed").checked
    };
    const response = await fetch("/api/write", {
      method: "POST",
      headers: {
        "Content-Type": "application/octet-stream",
        "X-Label-Options": encodeURIComponent(JSON.stringify(options))
      },
      body: item.bytes
    });
    const body = await response.arrayBuffer();
    if (!response.ok) throw new Error(JSON.parse(new TextDecoder().decode(body)).error || "写入失败。");
    if (item !== current()) return;
    item.copy = new Uint8Array(body);
    $("copyRecords").textContent = "副本已回读并通过像素校验 · " + formatBytes(body.byteLength);
    $("downloadBox").hidden = false;
    setStatus("writeStatus", "写入成功。", "good");
  } catch (error) {
    if (item === current()) setStatus("writeStatus", error.message);
  } finally {
    $("write").disabled = false;
  }
}

function downloadCopy() {
  const item = current();
  const suffix = item.file.type === "image/png" ? "png" : item.file.type === "image/webp" ? "webp" : "jpg";
  if (!item.copy) return;
  const url = URL.createObjectURL(new Blob([item.copy], {type: item.file.type}));
  const link = document.createElement("a");
  link.href = url;
  link.download = item.name.replace(/\.[^.]+$/, "") + ".marked." + suffix;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function hydrateSource() {
  const item = current();
  $("work").value = item.record ? item.record.work : item.name.replace(/\.[^.]+$/, "");
  $("sourceText").value = item.record ? item.record.source : "";
  $("scope").value = item.record ? item.record.scope : "待确定";
  $("rights").value = item.record ? item.record.rights : "待核实";
  $("proof").value = item.record ? item.record.proof : "";
  $("usage").checked = Boolean(item.record && item.record.usage);
  $("third").checked = Boolean(item.record && item.record.third);
  $("human").value = item.record ? item.record.review : "待人工复核";
  risk();
}

function risk() {
  $("risk").textContent = $("usage").checked && $("third").checked ?
    "" : "两项授权核对未完成，保存后请标记为待核实。";
}

function saveSource(event) {
  event.preventDefault();
  if (!$("sourceForm").reportValidity()) return;
  const item = current();
  const record = {
    work: $("work").value.trim(),
    source: $("sourceText").value.trim(),
    scope: $("scope").value,
    rights: $("rights").value,
    proof: $("proof").value.trim(),
    usage: $("usage").checked,
    third: $("third").checked,
    review: $("human").value,
    digest: item.result.digest,
    savedAt: new Date().toISOString()
  };
  if (!record.source || !record.work) return setStatus("saveStatus", "请填写作品名称和素材出处。");
  if (!saveLedger(record)) return;
  item.record = record;
  setStatus("saveStatus", "已保存到本机来源台账。", "good");
}

setBusy(true);
allRecords();
$("choose").onclick = () => $("fileInput").click();
$("fileInput").onchange = event => {
  selectItems([...event.target.files]);
  event.target.value = "";
};
document.addEventListener("dragover", event => event.preventDefault());
document.addEventListener("drop", event => {
  event.preventDefault();
  selectItems([...event.dataTransfer.files]);
});
$("retry").onclick = () => {
  showMessage("");
  current().result = null;
  loadCurrent();
};
$("reset").onclick = () => {
  state.items.forEach(item => URL.revokeObjectURL(item.url));
  location.reload();
};
$("zoom").onclick = () => {
  $("zoomImage").src = current().url;
  $("zoomDialog").showModal();
};
$("art").onclick = () => $("zoom").click();
$("writeForm").onsubmit = event => {
  event.preventDefault();
  postCopy();
};
$("download").onclick = downloadCopy;
$("sourceLink").onclick = () => switchTab("source");
$("tabs").onclick = event => {
  if (event.target.dataset.tab) switchTab(event.target.dataset.tab);
};
$("sourceForm").onsubmit = saveSource;
$("usage").onchange = $("third").onchange = risk;
$("help").onclick = () => $("guide").showModal();
$("openLog").onclick = () => {
  drawLedger();
  $("ledger").showModal();
};
$("scale").onclick = () => $("zoomImage").classList.toggle("native");
document.querySelectorAll("[data-close]").forEach(button =>
  button.onclick = () => button.closest("dialog").close());
$("export").onclick = exportLedger;

window.addEventListener("load", () => {
  const names = ["river", "hills", "sea"];
  Promise.all(names.map(async name => {
    const response = await fetch(sampleUrl(name));
    if (!response.ok) throw new Error("样例读取失败，请重新打开或选择本地图片。");
    const bytes = new Uint8Array(await response.arrayBuffer());
    const file = new File([bytes], name + "." + (name === "river" ? "jpg" : name === "hills" ? "png" : "webp"),
      {type: response.headers.get("Content-Type")});
    return {file, name: file.name, url: URL.createObjectURL(file), bytes, result: null, record: null};
  })).then(items => {
    if (state.items.length) {
      items.forEach(item => URL.revokeObjectURL(item.url));
      return;
    }
    state.items = items;
    state.index = 0;
    $("reset").hidden = true;
    drawQueue();
    loadCurrent();
  }).catch(error => {
    if (state.items.length) return;
    setBusy(false);
    showMessage(error.message);
  });
});
