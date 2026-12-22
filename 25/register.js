"use strict";

// Each image has its own key, so edits in other tabs keep unrelated records.
const ledgerPrefix = "saig25.source.v1.";

function savedRecord(hash) {
  try {
    const record = JSON.parse(localStorage.getItem(ledgerPrefix + hash));
    if (!record) return null;
    if (record.digest === hash && typeof record.savedAt === "string" &&
        typeof record.work === "string" && typeof record.source === "string") {
      return record;
    }
    throw new Error("登记格式异常");
  } catch {
    setStatus("storageNotice", "有记录无法读取，请检查浏览器存储设置或备份。");
    return null;
  }
}

function allRecords() {
  const records = [];
  setStatus("storageNotice", "");
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(ledgerPrefix)) continue;
      const record = savedRecord(key.slice(ledgerPrefix.length));
      if (record) records.push(record);
    }
  } catch {
    setStatus("storageNotice", "浏览器禁止本地存储。允许网站数据后可使用台账。");
  }
  records.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  $("count").textContent = String(records.length);
  $("export").disabled = records.length === 0;
  return records;
}

function saveLedger(record) {
  try {
    localStorage.setItem(ledgerPrefix + record.digest, JSON.stringify(record));
  } catch {
    setStatus("saveStatus", "保存失败，请检查本地存储权限和可用空间。");
    return false;
  }
  allRecords();
  return true;
}

function reviewStatus(record) {
  if (record.rights === "未获授权") return "未获授权";
  return record.usage && record.third && record.scope !== "待确定" &&
    record.rights !== "待核实" ? "已完成人工勾选" : "待核实";
}

function drawLedger() {
  const entries = $("entries");
  const rows = allRecords();
  entries.replaceChildren();
  if (!rows.length) entries.textContent = "暂无登记。选中图片后可在「版权自查」填写来源。";
  for (const row of rows) {
    const card = document.createElement("article");
    card.className = "ledger-item";
    const title = document.createElement("strong");
    title.textContent = row.work;
    const source = document.createElement("p");
    source.textContent = row.source;
    const details = document.createElement("span");
    details.textContent = [row.scope, row.rights, reviewStatus(row), row.review].join(" · ");
    const date = document.createElement("small");
    date.textContent = new Date(row.savedAt).toLocaleString() + " · SHA-256 " + row.digest.slice(0, 12);
    card.append(title, source, details, date);
    entries.append(card);
  }
}

function csvField(value) {
  let text = String(value ?? "");
  if (/^\s*[=+\-@]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

function exportLedger() {
  const records = allRecords();
  if (!records.length) return;
  const rows = [
    ["作品名称", "素材、作者与出处", "用途", "授权情况", "凭证", "用途已核对", "署名与权利已核对",
      "核对状态", "人工复核", "原图 SHA-256", "保存时间 UTC"]
  ];
  for (const row of records) {
    rows.push([row.work, row.source, row.scope, row.rights, row.proof, row.usage ? "是" : "否",
      row.third ? "是" : "否", reviewStatus(row), row.review, row.digest, row.savedAt]);
  }
  const text = rows.map(row => row.map(csvField).join(",")).join("\r\n");
  const file = new Blob(["\ufeff", text], {type: "text/csv;charset=utf-8"});
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = "图片来源台账.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

window.addEventListener("storage", () => {
  if ($("ledger").open) drawLedger();
  else allRecords();
});
