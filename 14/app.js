"use strict";

const $ = selector => document.querySelector(selector);
const modes = {
  pair: {title: "同伴反复互评", rule: "同两人 7 天内双评至少 3 单，互换身份也累计。", limit: "7 天"},
  burst: {title: "集中收满星", rule: "同一接单人 60 分钟内，与至少 4 位发起人互给五星。", limit: "60 分钟"},
  loop: {title: "三人循环互捧", rule: "3 人在 24 小时内按发起到接单方向成环，每单互给五星。", limit: "24 小时"}
};
const outcomes = {pending: "暂缓计入", allow: "已恢复", exclude: "已排除"};
const labels = {all: "全部", open: "待评", closed: "已评", dispute: "争议", miss: "失约"};
const starsText = ["点亮星星打分", "很不满意", "不满意", "一般", "满意", "非常满意"];
const orderNo = id => "#" + String(id).padStart(4, "0");
const rating = score => score === null ? "暂无" : score + " 分";
const percent = rate => rate === null ? "暂无" : (rate / 10).toFixed(1) + "%";
const both = order => Boolean(order.ra && order.rb);
const byId = id => data.orders.find(order => order.id === Number(id));
const creditLink = name => "#credit/" + encodeURIComponent(name);
const other = side => side === "a" ? "b" : "a";
let data;
let currentId = 240;
let side = "a";
let filter = "all";
let student = "江团";
let mode = "pair";
let saving = false;
let ruleHTML;
let audit;

function illustration() {
  return `<div class="river" aria-hidden="true">
    <i class="sun"></i><i class="bridge"></i><i class="wave"></i><i class="wave light"></i>
    <div class="porpoise"><i class="tail"></i><i class="body"></i><i class="flipper"></i>
      <i class="eye"></i><i class="cheek"></i><i class="smile"></i><i class="shine"></i></div>
    <span class="bigstar">★</span><span class="spark">✦</span><span class="spark small">✦</span>
    <i class="splash"></i>
  </div>`;
}

function orderState(order) {
  if (order.status === "争议中") return "dispute";
  if (order.status === "已失约") return "miss";
  return both(order) ? "closed" : "open";
}

function statusText(order) {
  if (order.status !== "已完成") return order.status;
  if (order.risk.length) return outcomes[order.decision];
  if (both(order)) return "已互评";
  return order.ra || order.rb ? "单方已评" : "待互评";
}

function updateList() {
  const query = $("#query").value.trim().replace(/^#/, "");
  const rows = data.orders.filter(order =>
    (filter === "all" || filter === orderState(order)) &&
    [orderNo(order.id), order.title, order.a, order.b, order.place].some(value => value.includes(query)));
  $("#total").textContent = rows.length === data.orders.length ?
    `共 ${rows.length} 单` : `${rows.length} / ${data.orders.length} 单`;
  $("#drawer").textContent = $("#drawer").getAttribute("aria-expanded") === "true" ?
    "收起订单列表" : `查找互助订单（${data.orders.length} 单）⌄`;
  $("#filters").innerHTML = Object.entries(labels).map(([key, label]) => {
    const n = data.orders.filter(item => key === "all" || orderState(item) === key).length;
    return `<button data-filter="${key}" aria-pressed="${key === filter}">${label}<small>${n}</small></button>`;
  }).join("");
  $("#orderList").innerHTML = rows.map(order => `
    <button data-order="${order.id}" class="order" aria-current="${order.id === currentId}">
      <span class="between"><b>${order.title}</b>
        <span class="state ${order.risk.length ? 'warning' : orderState(order)}">${statusText(order)}</span>
      </span>
      <span class="between meta"><span>${orderNo(order.id)}　${order.a} / ${order.b}</span>
        <time>${order.at.slice(5, 10).replace("-", "/")}</time>
      </span>
    </button>`).join("") || '<p class="empty">没有匹配的订单，请更换关键词或筛选条件。</p>';
}

function participants(order, completed) {
  return `<div class="between role-label"><h2>${completed ? "选择评价身份" : "订单双方"}</h2>
      <span>${completed ? "双方提交后，星级和标签同时公开" : "查看各自的信用明细"}</span></div>
    <div class="roles">${["a", "b"].map(key => {
      const sent = order["r" + key];
      const name = order[key];
      const label = `${key === "a" ? "发起人" : "接单人"} ${name}`;
      const inside = `<span class="avatar ${key}">${name[0]}</span>
        <span><small>${key === "a" ? "发起人" : "接单人"}</small><b>${name}</b></span>`;
      if (!completed) {
        return `<a class="role" href="${creditLink(name)}">${inside}<em>${rating(data.credits[name].score)} ›</em></a>`;
      }
      return `<button class="role" data-side="${key}" aria-pressed="${key === side}" aria-label="作为${label}">
        ${inside}<em>${sent ? "已提交" : "待评价"}</em><i class="tick" aria-hidden="true"></i></button>`;
    }).join("")}</div>`;
}

function reviewForm(order) {
  const name = order[other(side)];
  const account = data.credits[name];
  return `<form id="reviewForm">
    <div class="between review-title">
      <h2>给${name}打几星？</h2>
      <a href="${creditLink(name)}">${name}的信用 <b>${rating(account.score)}</b> ›</a>
    </div>
    <div class="star-row">
      <div class="stars" role="radiogroup" aria-label="满意度">
        ${[1, 2, 3, 4, 5].map(n => `<label class="star"><input name="stars" type="radio" value="${n}" required
          aria-label="${n} 星，${starsText[n]}"><span aria-hidden="true">★</span></label>`).join("")}
      </div>
      <output id="ratingLabel">${starsText[0]}</output>
    </div>
    <div class="tag-title"><b>这次互助怎么样？</b><span id="tagCount">选填，最多 3 项</span></div>
    <div class="tags" role="group" aria-label="评价标签">${data.tags.map(tag =>
      `<label><input name="tags" type="checkbox" value="${tag}"><span>${tag}</span></label>`).join("")}</div>
    <div class="between action-bar">
      <span><i class="lock" aria-hidden="true"></i> 每人仅评一次，提交后锁定</span>
      <button class="primary" type="submit" disabled>提交评价</button>
    </div>
  </form>`;
}

function receipt(order) {
  const risk = order.risk.length ?
    `<a class="risk-link" href="#risk/${order.risk[0]}">${modes[order.risk[0]].title} · ${outcomes[order.decision]}，查看核查 ›</a>` :
    '<span>双方收到的星级已计入各自信用</span>';
  return `<div class="between receipt-title"><h2>互评已公开</h2>${risk}</div>
    <div class="receipts">${["a", "b"].map(key => {
      const review = order["r" + key];
      const name = order[other(key)];
      return `<div class="receipt">
        <div class="between"><b>${order[key]} 评 ${name}</b>
          <strong><span class="gold" aria-hidden="true">${"★".repeat(review.stars)}</span> ${review.stars} 星</strong>
        </div>
        <p>${review.tags.join("　") || "未选标签"}</p>
        <a href="${creditLink(name)}">查看${name}信用　${rating(data.credits[name].score)} ›</a>
      </div>`;
    }).join("")}</div>`;
}

function ticketBody(order) {
  if (order.status !== "已完成") {
    const dispute = order.status === "争议中";
    const innocent = order.fault === order.a ? order.b : order.a;
    return `${participants(order, false)}
      <div class="exception ${dispute ? '' : 'miss'}">
        <h2>${dispute ? "争议待处理，暂停互评" : order.fault + "失约，本单关闭互评"}</h2>
        <p>${dispute ? "双方的履约分母与收到的星级都暂时排除这笔订单。" :
          `仅给${order.fault}记 1 次失约。${innocent}免责，履约率和星级不受影响。`}</p>
        <a href="#rules">查看公开规则 ›</a>
      </div>`;
  }
  if (both(order)) return receipt(order);
  if (!order["r" + side]) return participants(order, true) + reviewForm(order);
  const next = other(side);
  return `${participants(order, true)}<div class="sealed">
    <i class="lock" aria-hidden="true"></i><h2>${order[side]}的评价已封存</h2>
    <p>本单已计履约。等${order[next]}提交后，双方星级才会一起计入。</p>
    <button class="primary" data-side="${next}">切换到${order[next]}评价</button>
  </div>`;
}

function renderTicket() {
  const order = byId(currentId);
  $("#ticket").innerHTML = `<div class="ticket-banner">
    ${illustration()}
    <div class="banner-info">
      <div class="order-line">互助单 ${orderNo(order.id)}<span class="stamp ${orderState(order)}">${order.status}</span></div>
      <h1>${order.title}</h1>
      <div class="ticket-meta"><span>${order.at.slice(5, 7)} 月 ${order.at.slice(8, 10)} 日 ${order.at.slice(11)}</span>
        <span>${order.place}</span><span>${order.points} 虚拟积分</span></div>
    </div></div><div class="ticket-body">${ticketBody(order)}</div>
    ${both(order) ? `<div class="ticket-footer"><span>双方评价已锁定</span><a href="#rules">了解信用怎么算 ›</a></div>` : ""}`;
}

function displayStars(value) {
  document.querySelectorAll(".star").forEach((star, index) => star.classList.toggle("lit", index < value));
  $("#ratingLabel").textContent = starsText[value];
}

function updateForm() {
  const form = $("#reviewForm");
  const checked = form.querySelectorAll('input[name="tags"]:checked').length;
  const value = Number(form.elements.stars.value);
  displayStars(value);
  $("#tagCount").textContent = checked ? `已选 ${checked} / 3 项` : "选填，最多 3 项";
  form.querySelectorAll('[name="tags"]').forEach(box => box.disabled = !box.checked && checked >= 3);
  form.querySelector("button").disabled = !value || saving;
}

// 直接枚举公开的双评流水，不使用服务端的命中集合推断结果。
function minutes(order) {
  return Date.parse(order.at.replace(" ", "T") + ":00Z") / 60000;
}

function independentHits(orders) {
  const records = orders.filter(order => order.status === "已完成" && both(order));
  const fives = records.filter(order => order.ra.stars === 5 && order.rb.stars === 5);
  const hits = {pair: new Set(), burst: new Set(), loop: new Set()};
  const inRange = (first, next, limit) => {
    const gap = minutes(next) - minutes(first);
    return gap >= 0 && gap <= limit;
  };
  for (const first of records) {
    const group = records.filter(item =>
      (item.a === first.a && item.b === first.b || item.a === first.b && item.b === first.a)
      && inRange(first, item, 10080));
    if (group.length >= 3) group.forEach(item => hits.pair.add(item.id));
  }
  for (const first of fives) {
    const group = fives.filter(item => item.b === first.b && inRange(first, item, 60));
    if (new Set(group.map(item => item.a)).size >= 4) group.forEach(item => hits.burst.add(item.id));
    for (const second of fives.filter(item => item.a === first.b && item.b !== first.a)) {
      for (const third of fives.filter(item => item.a === second.b && item.b === first.a)) {
        const times = [first, second, third].map(minutes);
        if (Math.max(...times) - Math.min(...times) <= 1440) {
          [first, second, third].forEach(item => hits.loop.add(item.id));
        }
      }
    }
  }
  return hits;
}

function reconcile() {
  const hits = independentHits(data.orders);
  const discrepancies = data.orders.filter(order => Object.keys(modes).some(key =>
    hits[key].has(order.id) !== order.risk.includes(key)));
  const matched = {};
  const round = n => Math.floor(n + 0.5 + 1e-10);
  for (const [name, credit] of Object.entries(data.credits)) {
    const mine = data.orders.filter(item => item.a === name || item.b === name);
    const valid = mine.filter(item => item.status === "已完成" &&
      (item.decision === "allow" || !Object.values(hits).some(set => set.has(item.id))));
    const done = valid.length;
    const missed = mine.filter(item => item.status === "已失约" && item.fault === name).length;
    const received = valid.filter(both).map(item => (item.a === name ? item.rb : item.ra).stars);
    const count = received.length;
    const stars = received.reduce((sum, value) => sum + value, 0);
    const fraction = done / (done + missed);
    const mean = count ? stars / count : 3;
    const score = done + missed ? round(70 * fraction + 30 * mean / 5) : null;
    const rate = done + missed ? round(1000 * fraction) : null;
    const expected = {done, missed, stars, count, rate, score};
    matched[name] = Object.entries(expected).every(([key, value]) => credit[key] === value);
  }
  return {matched, discrepancies, passed: Object.values(matched).filter(Boolean).length};
}

function ledgerReason(order, name) {
  if (order.status === "争议中") return "争议暂缓";
  if (order.status === "已失约") return order.fault === name ? "本人失约 +1" : "对方失约，免责";
  if (order.risk.length && order.decision !== "allow") return outcomes[order.decision];
  if (!both(order)) return "完成 +1，星级待公开";
  return `${order.risk.length ? "复核恢复，" : ""}完成 +1，收到 ${order.a === name ? order.rb.stars : order.ra.stars} 星`;
}

function renderCredit() {
  const c = data.credits[student];
  const history = data.orders.filter(item => item.a === student || item.b === student);
  const total = c.done + c.missed;
  const weight = c.count ? `${c.stars} ÷ ${c.count}` : "3（暂无双评）";
  const formula = total ?
    `<dl class="calc">
      <div><dt>履约率</dt><dd>${c.done} ÷ (${c.done} + ${c.missed})</dd><dd>${percent(c.rate)}</dd></div>
      <div><dt>收到的均星</dt><dd>${weight}</dd><dd>${c.count ? (c.stars / c.count).toFixed(2) : "3.00"} 星</dd></div>
      <div><dt>信用分</dt><dd>70 × ${c.done}/${total} + 6 × ${c.count ? c.stars + "/" + c.count : "3"}</dd><dd>${rating(c.score)}</dd></div>
    </dl><p>履约占 70 分，星级占 30 分。计算使用原始分数，最后四舍五入。</p>` :
    '<p class="empty">还没有有效完成或本人失约记录，暂不显示履约率与信用分。</p>';
  $("#credit").innerHTML = `<div class="section-head">
    <div><h1>信用明细</h1><p>按虚拟同学查看每一单的影响</p></div>
    <label>选择同学 <select id="person" aria-label="选择虚拟同学">
      ${Object.keys(data.credits).map(name => `<option ${name === student ? "selected" : ""}>${name}</option>`).join("")}
    </select></label></div>
    <div class="score-layout">
      <article class="identity">${illustration()}
        <div class="name">${student} <span>互助信用</span></div>
        <strong id="finalScore">${c.score === null ? "暂无" : c.score}<small>${c.score === null ? "" : " / 100"}</small></strong>
        <div class="score-data"><span>履约率<b>${percent(c.rate)}</b></span>
          <span>有效完成<b>${c.done} 单</b></span><span>本人失约<b>${c.missed} 单</b></span></div>
      </article>
      <article class="formula">
        <div class="between"><h2>按公开规则复算</h2>
          <span class="check ${audit.matched[student] ? '' : 'bad'}">${audit.matched[student] ? "✓ 与后台一致" : "发现差异"}</span></div>
        ${formula}<a href="#rules">核对全部同学与公开规则 ›</a>
      </article>
    </div>
    <article class="ledger">
      <div class="between"><h2>订单流水 <small>${history.length} 单</small></h2>
        <span>争议 ${c.disputed}　免责 ${c.exempt}　核查暂缓 ${c.held}　排除 ${c.excluded}</span></div>
      ${history.map(item => `<a class="entry" href="#orders/${item.id}/${item.a === student ? 'a' : 'b'}">
        <span>${orderNo(item.id)}　${item.at.slice(5,10)}</span><b>${item.title}</b>
        <span>${item.a} → ${item.b}</span><strong>${ledgerReason(item, student)} ›</strong></a>`).join("") ||
        '<p class="empty">新同学，暂无互助记录。</p>'}
    </article>`;
}

function spanLabel(rows) {
  if (!rows.length) return "";
  const times = rows.map(minutes);
  const diff = Math.max(...times) - Math.min(...times);
  if (mode === "burst") return diff + " 分钟";
  if (diff >= 2880 && diff % 1440 === 0) return diff / 1440 + " 天";
  return Math.floor(diff / 60) + " 小时" + (diff % 60 ? " " + diff % 60 + " 分钟" : "");
}

function evidence(rows, sample) {
  const compare = sample ? "正常对照" : "命中订单";
  const flagged = rows.filter(item => item.risk.includes(mode)).length;
  const note = sample ? `${flagged} / ${rows.length} 单命中` : `${flagged} 单命中`;
  const summary = mode === "burst" ? `${new Set(rows.map(item => item.a)).size} 位发起人` :
    mode === "loop" ? "发起人 → 接单人" : "双向累计";
  return `<article class="evidence ${sample ? "normal" : ""}">
    <div class="between"><h2>${compare}</h2><strong>${note}</strong></div>
    <p>${summary}，首末相隔 <b>${spanLabel(rows)}</b>，阈值 ${modes[mode].limit}</p>
    <div class="evidence-row legend"><span>单号 / 结单时间</span><span>发起 → 接单 / 互评</span><span>${sample ? "判定" : "逐单复核"}</span></div>
    ${rows.map(item => `<div class="evidence-row">
      <a href="#orders/${item.id}">${orderNo(item.id)}<small>${item.at.slice(5)}</small></a>
      <span><b>${item.a} → ${item.b}</b><small>${item.ra.stars} 星 / ${item.rb.stars} 星</small></span>
      ${sample ? `<span class="ok">${item.risk.length ? "需核查" : "正常计入"}</span>` :
        `<button class="decision ${item.decision}" data-decide="${item.id}" aria-label="复核 ${orderNo(item.id)}">${outcomes[item.decision]} ›</button>`}
    </div>`).join("")}
  </article>`;
}

function renderRisk() {
  const pending = data.orders.filter(item => item.risk.length && item.decision === "pending").length;
  $("#risk").innerHTML = `<div class="section-head">
    <div><h1>刷分核查</h1><p>按结单时间滚动核对。命中只提示复核，暂缓整单计分。</p></div>
    <strong class="pending-total">${pending} 单待复核</strong></div>
    <div class="risk-modes">${Object.entries(modes).map(([key, rule]) =>
      `<a href="#risk/${key}" aria-current="${key === mode}"><div class="between">
        <h2>${rule.title}</h2><span>${data.hits[key].length} 单</span></div><p>${rule.rule}</p></a>`).join("")}
    </div><div class="compare">${evidence(data.hits[mode].map(byId), false)}
      ${evidence(data.controls[mode].map(byId), true)}</div>
    <div class="risk-foot">复核结论只影响选中订单，命中记录保留。<a href="#rules">查看完整规则 ›</a></div>`;
}

function showDecision(id) {
  const order = byId(id);
  const dialog = $("#decisionBox");
  dialog.innerHTML = `<div class="between"><h2 id="decisionTitle">复核互助单 ${orderNo(id)}</h2>
    <button data-close aria-label="关闭复核">×</button></div>
    <p>${order.title}　${order.at}</p>
    <p>${order.a} → ${order.b}　双方给星 ${order.ra.stars} / ${order.rb.stars}</p>
    <p>命中${order.risk.map(key => modes[key].title).join("、")}，当前${outcomes[order.decision]}。</p>
    <p>若核实属于正常互助，可恢复双方履约和星级。确认异常则整单排除。之后可再次复核。</p>
    <div class="choices">${[["allow", "核实正常，恢复计分"], ["exclude", "确认异常，排除本单"], ["pending", "退回待复核"]]
       .filter(([value]) => value !== order.decision)
       .map(([value, text]) => `<button data-choice="${value}" data-id="${id}" class="${value === 'allow' ? 'primary' : 'outline'}">${text}</button>`).join("")}
    </div>`;
  dialog.showModal();
}

function renderRules() {
  const total = Object.keys(data.credits).length;
  const count = data.orders.length;
  const failed = Object.keys(audit.matched).filter(name => !audit.matched[name]);
  const problems = [...failed, ...audit.discrepancies.map(item => orderNo(item.id))];
  $("#audit").innerHTML = `<h2>公开规则与后台核对</h2><p>
    浏览器按原始流水复算　信用与履约 <b>${audit.passed}/${total} 人</b> 一致　
    三种风险判定 <b>${count - audit.discrepancies.length}/${count} 单</b> 一致
    ${problems.length ? "　差异涉及 " + problems.join("、") : ""}</p>`;
  $("#ruleContent").innerHTML = ruleHTML;
}

function refresh(next) {
  data = next;
  audit = reconcile();
  const pending = data.orders.filter(item => item.risk.length && item.decision === "pending").length;
  $("#badge").textContent = pending || "";
}

function openDrawer(expanded) {
  $("#drawer").setAttribute("aria-expanded", String(expanded));
  $("#catalog").classList.toggle("expanded", expanded);
  updateList();
}

function showPage(focus = false) {
  const [section, param, selectedSide] = location.hash.slice(1).split("/");
  const page = ["credit", "risk", "rules"].includes(section) ? section : "orders";
  for (const element of document.querySelectorAll("main > section")) element.hidden = element.id !== page;
  for (const link of document.querySelectorAll("nav a")) {
    if (link.hash === "#" + page) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  if (page === "orders") {
    const order = byId(param) || byId(currentId) || data.orders[0];
    if (order.id !== currentId || param) side = selectedSide === "b" ? "b" : "a";
    currentId = order.id;
    openDrawer(false);
    if (!$("#orderList [aria-current=true]")) {
      $("#query").value = "";
      filter = "all";
      updateList();
    }
    renderTicket();
    const list = $("#orderList");
    const active = $("#orderList [aria-current=true]");
    if (active.offsetTop < list.scrollTop || active.offsetTop + active.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = active.offsetTop;
    }
  } else if (page === "credit") {
    const name = Object.keys(data.credits).find(value => encodeURIComponent(value) === param);
    student = name || student;
    renderCredit();
  } else if (page === "risk") {
    if (Object.hasOwn(modes, param)) mode = param;
    renderRisk();
  } else {
    renderRules();
  }
  if (focus) {
    window.scrollTo(0, 0);
    $(page === "orders" ? "#ticket" : "#main").focus({preventScroll: true});
  }
}

function go(hash) {
  if (location.hash === hash) showPage(true);
  else location.hash = hash;
}

function errorMessage(message) {
  const notice = $("#notice");
  notice.textContent = message + " ";
  const reload = document.createElement("button");
  reload.textContent = "刷新";
  reload.onclick = () => location.reload();
  notice.append(reload);
  notice.hidden = false;
}

async function save(action, payload) {
  if (saving) return;
  saving = true;
  $("#notice").hidden = true;
  const startHash = location.hash;
  try {
    const response = await fetch("/api/" + action, {
      method: "POST", headers: {"Content-Type": "application/json"},
      body: JSON.stringify({...payload, revision: data.revision})
    });
    const result = await response.json();
    if (!response.ok) {
      errorMessage(result.error);
      return;
    }
    refresh(result);
    showPage(false);
    if (startHash === location.hash) {
      if (action === "decisions") {
        $(`[data-decide="${payload.id}"]`)?.focus({preventScroll: true});
      } else {
        $("#ticket").focus({preventScroll: true});
        window.scrollTo(0, 0);
      }
    }
  } catch {
    errorMessage("本机连接中断，请刷新核对保存结果。");
  } finally {
    saving = false;
  }
}

function setup() {
  window.addEventListener("hashchange", () => showPage(true));
  $("#query").addEventListener("input", () => {
    updateList();
    $("#orderList").scrollTop = 0;
  });
  $("#drawer").onclick = () => {
    const expanded = $("#drawer").getAttribute("aria-expanded") !== "true";
    openDrawer(expanded);
    if (expanded) $("#query").focus();
  };
  document.addEventListener("click", event => {
    const skip = event.target.closest(".skip");
    if (skip) {
      event.preventDefault();
      $(skip.hash).focus();
      return;
    }
    const button = event.target.closest("button");
    if (!button || saving) return;
    const key = button.dataset;
    if (key.order) go("#orders/" + key.order + "/a");
    if (key.side && key.side !== side) go(`#orders/${currentId}/${key.side}`);
    if (key.filter) {
      filter = key.filter;
      updateList();
      $("#orderList").scrollTop = 0;
      $(`[data-filter="${filter}"]`).focus();
    }
    if (key.decide) showDecision(key.decide);
    if (key.close !== undefined) $("#decisionBox").close();
    if (key.choice) {
      $("#decisionBox").close();
      save("decisions", {id: Number(key.id), outcome: key.choice});
    }
  });
  $("#ticket").addEventListener("change", updateForm);
  $("#ticket").addEventListener("submit", event => {
    event.preventDefault();
    const values = new FormData(event.target);
    save("reviews", {id: currentId, side, stars: Number(values.get("stars")), tags: values.getAll("tags")});
  });
  $("#credit").addEventListener("change", event => {
    if (event.target.id === "person") go(creditLink(event.target.value));
  });
  $("#print").onclick = () => window.print();
}

async function boot() {
  try {
    const [state, sheet] = await Promise.all([fetch("/api/state"), fetch("/rules.html")]);
    if (!state.ok || !sheet.ok) throw new Error();
    const documentRules = new DOMParser().parseFromString(await sheet.text(), "text/html");
    ruleHTML = documentRules.querySelector("style").outerHTML + documentRules.querySelector("article").outerHTML;
    refresh(await state.json());
    setup();
    showPage();
  } catch {
    errorMessage("暂时无法加载互助簿，请检查本机服务。");
  }
}

boot();
