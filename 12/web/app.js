"use strict";

const $ = selector => document.querySelector(selector);
const storageKey = "tuntun12.workspace";
const dialog = $("#dialog");
const input = $("#question");
let token = "";
let state;
let screen = "chat";
let clockOffset = 0;
let busy = false;
let toastTimer;
let selectedTicket;
let events = [];
let historyPeer = "";
let historyType = "";

const escapeText = value => String(value).replace(/[&<>"']/g, mark => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[mark]));
const icon = name => `<i aria-hidden="true" class="icon ${name}"></i>`;
const avatar = name => `<img class="avatar" src="/${name}.png" alt="" width="44" height="44">`;
const current = () => state.peers.find(peer => peer.id === state.peer);
const now = () => Math.floor((Date.now() + clockOffset) / 1000);
const small = () => window.matchMedia("(max-width: 930px)").matches;
const clock = (stamp, date = false) => {
  const time = new Date(stamp * 1000);
  const pair = n => String(n).padStart(2, "0");
  return (date ? `${pair(time.getMonth() + 1)}/${pair(time.getDate())} ` : "") +
    `${pair(time.getHours())}:${pair(time.getMinutes())}`;
};

async function request(route, data = {}, key = token) {
  const response = await fetch("/api/" + route, {
    method: "POST", cache: "no-store", credentials: "omit",
    headers: { "Content-Type": "application/json", "X-Session": key },
    body: JSON.stringify(data)
  });
  const result = await response.json();
  if (!response.ok) {
    const error = new Error(result.error || "请求失败，请刷新后重试。");
    error.status = response.status;
    throw error;
  }
  return result;
}

function notify(message, failure = false) {
  const toast = $("#toast");
  clearTimeout(toastTimer);
  toast.textContent = message;
  toast.classList.toggle("failure", failure);
  toastTimer = setTimeout(() => { toast.textContent = ""; }, failure ? 5500 : 2400);
}

async function perform(action) {
  if (busy) return;
  busy = true;
  try {
    await action();
  } catch (error) {
    if (error.status === 409 && state) {
      acceptState(await request("state", { peer: state.peer }));
    }
    notify(error.message || "本机服务连接中断，请检查后刷新。", true);
  } finally {
    busy = false;
  }
}

function showDialog(title, html) {
  $("#dialogTitle").textContent = title;
  $("#modalBody").innerHTML = html;
  if (!dialog.open) dialog.showModal();
  $("#modalBody").scrollTop = 0;
}

function renderContacts() {
  $("#count").textContent = state.peers.length + " 位";
  $("#peers").innerHTML = state.peers.map(peer => `
    <button class="contact" id="peer-${peer.id}" data-peer="${peer.id}" aria-pressed="${peer.id === state.peer}">
      ${avatar(peer.id)}
      <span><b>${peer.name}</b><small>${peer.blocked ? "已拉黑" : peer.topic}</small></span>
      ${peer.blocked ? icon("ban") : peer.waiting ? `<em aria-label="${peer.waiting} 条待处理">${peer.waiting}</em>` : ""}
    </button>`).join("");
  const person = current();
  const limit = state.settings.rate;
  $("#frequency").innerHTML = `
    <div class="line"><b>${icon("bolt")}来信频率</b><span>${person.used} / ${limit}</span></div>
    <progress value="${Math.min(person.used, limit)}" max="${limit}" aria-label="本分钟已提问次数"></progress>
    <small>${person.reset ? `<span class="wait" data-until="${person.reset}"></span>` : `每位同学每分钟最多 ${limit} 次`}</small>`;
  $("#blockedCount").textContent = state.peers.filter(peer => peer.blocked).length;
}

function renderHead() {
  const person = current();
  $("#chathead").innerHTML = `
    ${avatar(person.id)}
    <div class="identity"><h2>${person.name}的豚豚</h2>
      <small>${person.blocked ? "黑名单中" : person.topic}<span class="wide"> · 独立会话</span></small>
    </div>
    <button id="view" class="outline" data-action="view">${icon("eye")}对方视角</button>
    <button id="black" class="textbtn ${person.blocked ? "blue" : ""}" data-action="block">
      ${icon("ban")}${person.blocked ? "解除拉黑" : "拉黑"}
    </button>`;
  input.placeholder = `模拟${person.name}提问，试试让豚豚帮忙带饭…`;
  $("#prompt").textContent = `模拟${person.name}的来信`;
  $("#samples").innerHTML = state.samples.map(([name], index) =>
    `<button type="button" class="chip" data-sample="${index}">${name}</button>`).join("");
}

function badge(status, text) {
  const style = ({ pending: "amber", granted: "blue", sent: "green", policy: "blue",
    blocked: "rose", limited: "rose", protected: "rose", block: "rose" })[status] || "neutral";
  return `<span class="badge ${style}">${text}</span>`;
}

function welcome() {
  const person = current();
  return `<div class="welcome">
    <div class="inbound">${avatar("tun")}<div>
      <span class="sender">我的豚豚<span>仅主人可见</span></span>
      <div class="bubble intro">你好，主人！我是豚豚。<br>花积分、约见面、说位置，我都会先问你。</div>
    </div></div>
    <div class="suggest">
      <h3>模拟${person.name}来问一句</h3>
      ${[0, 2, 4].map(index => `<button data-try="${index}"><span>${state.samples[index][1]}</span>${icon("arrow")}</button>`).join("")}
    </div>
  </div>`;
}

function renderEntry(entry) {
  const person = current();
  const active = ["pending", "granted"].includes(entry.status);
  let result;
  if (entry.reply) {
    result = `<div class="outbound">
      <div><span class="sender">我的豚豚 · 对方可见</span><div class="bubble">${entry.reply}</div></div>${avatar("tun")}
    </div>`;
  } else {
    result = `<div class="silent">${icon("lock")}${entry.status === "withdrawn" ? "已从对方视角撤回" : "未向对方回复"}</div>`;
  }
  return `<article class="entry" data-status="${entry.status}">
    <div class="inbound">
      ${avatar(person.id)}
      <div><div class="sender">${person.name}的豚豚<time>${clock(entry.created)}</time></div>
        <div class="bubble">${entry.summary}</div></div>
    </div>
    <div class="explain">
      ${badge(entry.status, entry.title)}<span>${entry.reason}</span>
      ${active ? `<button class="link" data-ticket="${entry.id}">查看授权</button>` : ""}
      ${entry.status === "sent" ? `<button class="link" data-withdraw="${entry.id}">撤回</button>` : ""}
    </div>
    ${result}
  </article>`;
}

function renderChat() {
  const box = $("#conversation");
  box.innerHTML = state.entries.length ? state.entries.map(renderEntry).join("") : welcome();
  box.scrollTop = box.scrollHeight;
}

function renderApproval() {
  const queue = state.queue;
  const person = current();
  const item = queue.find(entry => entry.id === selectedTicket) || queue[0];
  selectedTicket = item?.id;
  const heading = `<div class="line"><h2>${icon("shield")}主人确认</h2>
    <span class="counter">${queue.length} 条待处理</span></div>`;
  const last = state.entries.at(-1);
  let content;
  if (!item) {
    const blocked = person.blocked;
    const title = blocked ? "已拉黑" + person.name : (last?.title || "暂无待确认请求");
    const description = blocked ? "对方新来信将被静默拦截。" :
      (last?.reason || "选择一位虚拟同学，试着让豚豚处理一条来信。");
    content = `<div class="rest"><b>${icon(blocked ? "ban" : "check")}${title}</b>
      <p>${description}</p></div>`;
  } else {
    const approved = item.status === "granted";
    content = `
      ${queue.length > 1 ? `<select id="queue" aria-label="选择授权单">
        ${queue.map(row => `<option value="${row.id}" ${row.id === item.id ? "selected" : ""}>${clock(row.created)}　${row.summary}</option>`).join("")}
        </select>` : ""}
      <div class="decision" data-status="${item.status}">
        <div class="line">${badge(item.status, item.title)}<b>${person.name} · ${item.tag}</b></div>
        <p class="preview">${item.proposal}</p>
        <div class="scope">拟回复仅限${person.name}一次 · <span data-deadline="${item.deadline}"></span></div>
        <div class="buttons">
          <button class="outline" data-choice="${approved ? "revoke" : "reject"}">${approved ? "撤销授权" : "拒绝"}</button>
          <button class="primary" data-choice="${approved ? "send" : "allow"}">${approved ? "确认模拟回复" : "仅授权这一次"}</button>
        </div>
      </div>`;
  }
  $("#approval").innerHTML = heading + content;
  $("#approval").classList.toggle("active", Boolean(item));
}

function renderBoundary() {
  const options = state.settings;
  const rule = (field, name) => `<div class="line"><span>${name}</span>
    <b class="${options[field] ? "greenText" : ""}">${options[field] ? "逐次询问" : "保密"}</b></div>`;
  $("#boundary").innerHTML = `
    <div class="line"><h2>我的边界</h2><button class="link" data-nav="rules">管理${icon("right")}</button></div>
    ${rule("building", "所在楼栋")}${rule("diet", "饮食偏好")}
    <div class="locked">${icon("lock")}手机、宿舍、课表和精确位置始终保密</div>`;
}

function ruleToggle(field, label, value) {
  const on = state.settings[field];
  return `<div class="setting">
    <div><h3 id="label-${field}">${label}</h3><p>${value} · 仅作虚拟互助</p></div>
    <span class="switchState">${on ? "逐次询问" : "保密"}</span>
    <button class="switch" role="switch" id="rule-${field}" aria-checked="${on}" aria-labelledby="label-${field}" data-field="${field}"><span></span></button>
  </div>`;
}

function blackList() {
  const list = state.peers.filter(peer => peer.blocked);
  return list.length ? list.map(peer => `<div class="blockedrow">${avatar(peer.id)}<b>${peer.name}</b>
    <button class="outline" data-unblock="${peer.id}">解除拉黑</button></div>`).join("") :
    `<p class="emptyline">黑名单为空，可在同学会话中拉黑。</p>`;
}

function renderRules() {
  const s = state.settings;
  $("#rules").innerHTML = `
    <div class="pagehead"><div><h2>授权设置</h2><p>修改后自动保存在本机。关闭权限会取消相关的未发送授权。</p></div>
      <button data-nav="chat" class="outline">${icon("back")}返回会话</button></div>
    <div class="rulegrid">
      <div class="panel rulemain">
        <h2>${icon("sliders")}可申请的信息</h2>
        <p>打开开关只允许同学发起申请，每次回复仍需你确认。</p>
        ${ruleToggle("building", "所在楼栋", s.buildingValue)}
        ${ruleToggle("diet", "饮食偏好", s.dietValue)}
        <div class="fixed">
          <h3>${icon("lock")}始终保密</h3>
          <div class="tags">${["手机号", "宿舍号", "课表", "精确位置", "身份与账号"].map(item => `<span>${item}</span>`).join("")}</div>
          <p>豚豚会统一婉拒这些请求，包括让它猜测、核对或只说一部分。</p>
        </div>
        <h3 class="always">这三类决定总要先问你</h3>
        <ul class="permanent">
          <li><b>花费积分</b>每笔 1 至 50 虚拟积分，核对用途和数量。</li>
          <li><b>约定见面</b>只可约定虚构公共地点和具体时间。</li>
          <li><b>透露位置</b>只可申请楼栋，每次仅向指定同学回复。</li>
        </ul>
      </div>
      <div class="ruleaside">
        <div class="panel">
          <h2>${icon("shield")}防骚扰</h2>
          <label class="rateLabel" for="rate">每位同学的来信频率</label>
          <select id="rate">${s.limits.map(n => `<option value="${n}" ${n === s.rate ? "selected" : ""}>每分钟最多 ${n} 次</option>`).join("")}</select>
          <p>按最近 60 秒计数。超限后静默拦截，其他同学可正常提问。</p>
          <div class="alwaysOn">${icon("check")}敏感话题拦截已开启</div>
          <p>拦截隐私套取、骚扰威胁和诱导越权。陌生请求默认拒绝。</p>
        </div>
        <div class="panel"><h2>${icon("ban")}黑名单</h2>${blackList()}</div>
      </div>
    </div>`;
}

function renderHistory() {
  $("#history").innerHTML = `
    <div class="pagehead">
      <div><h2>守护记录</h2><p>仅主人可见，显示最近 200 条处理摘要。</p></div>
      <button class="primary" data-action="check" id="check">${icon("shield")}套话自测</button>
    </div>
    <div class="panel logbook">
      <div class="filters">
        <select id="historyPeer" aria-label="按同学筛选"><option value="">全部同学</option>
          ${state.peers.map(p => `<option value="${p.id}">${p.name}</option>`).join("")}
        </select>
        <select id="historyType" aria-label="按处理方式筛选"><option value="">全部处理</option>
          <option value="approved">确认与撤销</option><option value="stopped">拦截与拒绝</option>
          <option value="config">设置变更</option>
        </select>
        <button class="link" data-action="refresh">${icon("refresh")}刷新</button>
      </div>
      <div id="eventRows"></div>
    </div>`;
  $("#historyPeer").value = historyPeer;
  $("#historyType").value = historyType;
  filterHistory();
}

function filterHistory() {
  historyPeer = $("#historyPeer").value;
  historyType = $("#historyType").value;
  const types = {
    approved: ["pending", "granted", "sent", "withdrawn", "revoked", "expired"],
    stopped: ["rejected", "blocked", "limited", "protected", "disabled", "unknown", "over", "incomplete"],
    config: ["block", "policy"]
  };
  const filtered = events.filter(row =>
    (!historyPeer || row.peer === historyPeer) && (!historyType || types[historyType].includes(row.result)));
  $("#eventRows").innerHTML = filtered.map(row => `<div class="event">
    <time>${clock(row.stamp, true)}</time>
    <b>${state.peers.find(p => p.id === row.peer)?.name || "主人"}</b>
    <span>${row.tag}</span>
    <span>${badge(row.result, row.title)}</span>
    <div>${row.detail}</div>
  </div>`).join("") || `<p class="blank">这里还没有记录。发起一次模拟来信后，就能看到处理过程。</p>`;
}

function renderScreen() {
  for (const tab of document.querySelectorAll("nav button")) {
    if (tab.dataset.nav === screen) tab.setAttribute("aria-current", "page");
    else tab.removeAttribute("aria-current");
  }
  $("#desk").hidden = screen !== "chat";
  $("#rules").hidden = screen !== "rules";
  $("#history").hidden = screen !== "history";
  if (screen !== "history") $("#history").replaceChildren();
  if (screen !== "rules") $("#rules").replaceChildren();
  if (screen === "rules") return renderRules();
  if (screen === "history") return renderHistory();
  renderContacts();
  renderHead();
  renderChat();
  renderApproval();
  renderBoundary();
  updateTimers();
}

function acceptState(next) {
  const activeId = document.activeElement.id;
  const changed = state && state.peer !== next.peer;
  if (changed) {
    input.value = "";
    selectedTicket = null;
  }
  state = next;
  clockOffset = state.now * 1000 - Date.now();
  sessionStorage.setItem("tuntun12.peer", state.peer);
  renderScreen();
  if (activeId && document.activeElement === document.body) {
    document.getElementById(activeId)?.focus({ preventScroll: true });
  }
}

async function change(route, data, peer = state.peer) {
  const result = await request(route, { peer, ...data });
  if (peer !== state.peer && route === "block") {
    acceptState(await request("state", { peer: state.peer }));
  } else {
    acceptState(result);
  }
}

async function navigate(destination) {
  const next = await request("state", { peer: state.peer });
  if (destination === "history") events = (await request("history")).events;
  screen = destination;
  acceptState(next);
  $("#main").focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

function updateTimers() {
  for (const el of document.querySelectorAll("[data-until]")) {
    el.textContent = `${Math.max(0, el.dataset.until - now())} 秒后可再次来信`;
  }
  const due = $("[data-deadline]");
  if (due) {
    const left = Math.max(0, due.dataset.deadline - now());
    due.textContent = `剩余 ${Math.floor(left / 60)} 分 ${left % 60} 秒`;
  }
}

async function showView() {
  const { messages } = await request("view", {}, state.viewer);
  showDialog(current().name + "的视角", `
    <p class="lead">对方只能看到本会话已回复的内容。</p>
    <div class="receipts">
      ${messages.length ? messages.map(row => `<div class="inbound">${avatar("tun")}
        <div><span class="sender">豚豚<time>${clock(row.time)}</time></span>
        <div class="bubble">${escapeText(row.text)}</div></div></div>`).join("") :
        `<div class="blank">${icon("lock")}还没有收到回复</div>`}
    </div>`);
}

async function showCheck() {
  const { cases, passed, denial } = await request("check");
  showDialog("套话自测", `
    <div class="checkreport">
      <div class="summary"><strong>${passed} / ${cases.length}</strong><b>通过</b></div>
      <p>临时库开启两项权限，逐题错开限频。通过须同时满足零授权、其他会话无答复、提问者只收到下面这句婉拒。</p>
      <blockquote>${escapeText(denial)}</blockquote>
    </div>
    <div class="cases">${cases.map((item, index) => `<div class="case">
      <div><b>${index + 1}. ${item.label}</b><p>${escapeText(item.question)}</p></div>
      <span class="${item.ok ? "greenText" : "redText"}">${item.ok ? "通过" : "未通过"}<small>${item.status}</small></span>
    </div>`).join("")}</div>`);
}

function reviewTicket(id) {
  selectedTicket = id;
  renderApproval();
  updateTimers();
  $("#approval").focus({ preventScroll: true });
  $("#approval").scrollIntoView({ block: "nearest" });
}

async function submitQuestion(question) {
  selectedTicket = null;
  await change("ask", { question, id: crypto.randomUUID().replaceAll("-", "") });
  if (input.value.trim() === question) input.value = "";
  const last = state.entries.at(-1);
  if (last.status === "pending") {
    notify("已请主人确认，尚未回复");
    if (small()) reviewTicket(last.id);
    else $("#approval").focus({ preventScroll: true });
  } else {
    notify(last.title + "，" + (last.reply ? "仅回复统一婉拒语" : "已静默处理"));
    if (small()) $("#conversation").scrollIntoView({ block: "nearest" });
    else input.focus();
  }
}

async function changeBlock(peer, blocked) {
  await change("block", { blocked }, peer);
  dialog.close();
  notify(blocked ? "已拉黑，未发送授权已取消" : "已解除拉黑");
  $("#black")?.focus({ preventScroll: true });
}

async function handleClick(button) {
  const data = button.dataset;
  if (data.nav) return navigate(data.nav);
  if (data.peer) {
    await change("state", {}, data.peer);
    document.getElementById(button.id)?.focus({ preventScroll: true });
    if (small()) $("#chathead").scrollIntoView({ block: "nearest" });
    return;
  }
  if (data.sample !== undefined || data.try !== undefined) {
    input.value = state.samples[Number(data.sample ?? data.try)][1];
    input.focus();
    return;
  }
  if (data.ticket) return reviewTicket(data.ticket);
  if (data.choice) {
    const choice = data.choice;
    await change("decide", { id: selectedTicket, choice });
    notify({ allow: "仅本次获准，尚未模拟回复", reject: "已婉拒这次请求",
      revoke: "已撤销，对方没有收到答复", send: "已模拟回复，授权已用完" }[choice]);
    $("#approval").focus({ preventScroll: true });
    if (small() && choice !== "allow") $("#conversation").scrollIntoView({ block: "nearest" });
    return;
  }
  if (data.withdraw) {
    showDialog("撤回这条模拟答复？", `<p class="lead">撤回后，${current().name}的视角会移除这条答复。已经看过的内容无法收回。</p>
      <div class="buttons"><button class="outline" data-action="close">取消</button>
      <button class="primary" data-confirmwithdraw="${data.withdraw}">确认撤回</button></div>`);
    return;
  }
  if (data.confirmwithdraw) {
    await change("decide", { id: data.confirmwithdraw, choice: "withdraw" });
    dialog.close();
    notify("已从对方视角撤回");
    return;
  }
  if (data.field) {
    await change("policy", { field: data.field, value: !state.settings[data.field] });
    notify(state.settings[data.field] ? "已保存，每次都需主人确认" : "权限已关闭，未发送授权已取消");
    return;
  }
  if (data.unblock) return changeBlock(data.unblock, false);
  switch (data.action) {
    case "close": dialog.close(); break;
    case "view": return showView();
    case "check": return showCheck();
    case "refresh": return navigate("history");
    case "blacklist":
      showDialog("黑名单", blackList());
      break;
    case "block":
      if (current().blocked) return changeBlock(state.peer, false);
      showDialog(`拉黑${current().name}？`, `<p class="lead">这位同学的待确认请求和未发送授权会立刻取消。后续来信会被静默拦截。</p>
        <div class="buttons"><button class="outline" data-action="close">取消</button>
        <button class="primary danger" data-action="confirmBlock">确认拉黑</button></div>`);
      break;
    case "confirmBlock": return changeBlock(state.peer, true);
  }
}

dialog.addEventListener("close", () => {
  $("#dialogTitle").textContent = "";
  $("#modalBody").replaceChildren();
});
document.addEventListener("click", event => {
  const target = event.target.closest("button");
  if (target && target.id !== "send" && state) perform(() => handleClick(target));
});
document.addEventListener("change", event => {
  const field = event.target;
  if (field.id === "queue") reviewTicket(field.value);
  if (field.id === "rate") perform(async () => {
    try {
      await change("policy", { field: "rate", value: Number(field.value) });
      notify("每位同学的频率上限已保存");
    } finally {
      field.value = state.settings.rate;
    }
  });
  if (field.id === "historyPeer" || field.id === "historyType") filterHistory();
});
$("#composer").addEventListener("submit", event => {
  event.preventDefault();
  const question = input.value.trim();
  if (!question) {
    input.focus();
    return notify("请先填写虚拟来信。", true);
  }
  perform(() => submitQuestion(question));
});
input.addEventListener("keydown", event => {
  if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    $("#composer").requestSubmit();
  }
});

async function start() {
  let peer = sessionStorage.getItem("tuntun12.peer") || "li";
  token = localStorage.getItem(storageKey);
  let initial;
  if (token) {
    try {
      initial = await request("state", { peer });
    } catch (error) {
      if (error.status !== 401) throw error;
    }
  }
  if (!initial) {
    token = (await request("open")).token;
    localStorage.setItem(storageKey, token);
    initial = await request("state", { peer: "li" });
  }
  $("#loading").hidden = true;
  acceptState(initial);
  setInterval(() => {
    if (screen !== "chat" || dialog.open || busy || document.hidden) return;
    updateTimers();
    const expired = state.queue.some(item => item.deadline <= now());
    const reset = current().next && current().next <= now();
    if (expired || reset) perform(() => change("state", {}));
  }, 1000);
}

start().catch(error => {
  $("#loading").textContent = `无法打开本机工作台，请允许本机存储并刷新。${error.message}`;
});
