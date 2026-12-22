"use strict";

const $ = selector => document.querySelector(selector);
const html = value => String(value ?? "").replace(/[&<>"']/g, s => ({"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"}[s]));
const {actions,labels,templates,fmt} = Escrow;
const form = $("#create");
const dialog = $("dialog");
const orderNo = id => "TT-" + String(id).padStart(4,"0");
const clock = time => new Date(time).toLocaleTimeString("zh-CN",{hour12:false});
const stamp = time => new Date(time).toLocaleDateString("zh-CN",{month:"2-digit",day:"2-digit"}) + " " + clock(time);
const terminal = order => ["paid","refunded"].includes(order.state);
let book, selected, currentTab = "home", filter = "all", journalId = 0;
let processing = false, toastTimer, modalCommand, today;

function notify(message) {
  clearTimeout(toastTimer);
  $("#toast").textContent = message;
  $("#toast").hidden = false;
  toastTimer = setTimeout(() => { $("#toast").hidden = true; },3300);
}

function selectTemplate(index) {
  const template = templates[index];
  form.elements.title.value = template.title;
  form.elements.fee.value = template.fee;
  document.querySelectorAll("[data-template]").forEach((button,i) => {
    button.setAttribute("aria-pressed",i===index);
  });
  checkForm();
}

function checkForm() {
  if (!book) return;
  const value = Escrow.units(form.elements.fee.value);
  const error = Escrow.allowance(book,value,Date.now());
  $("#warning").textContent = error;
  $("#place").disabled = !!error || !form.elements.title.value.trim() || processing;
  $("#place").textContent = value ? "下单并冻结 " + fmt(value) + " 积分" : "下单并冻结积分";
}

function showQuota() {
  const now=Date.now();
  today = new Date(now).toDateString();
  const used = Escrow.spent(book,now);
  $("#daily").textContent = fmt(used) + " / " + fmt(book.daily);
  $("#progress").max = book.daily;
  $("#progress").value = used;
  $("#limitsHint").textContent = "单笔上限 " + fmt(book.single) + "　今日可用 " + fmt(Math.max(0,book.daily-used));
  checkForm();
}

function button(act,text,cls="") {
  return `<button type="button" data-act="${act}" class="${cls}">${text}</button>`;
}

function detail(order) {
  const entries = book.entries.filter(e => e.order === order.id);
  const timeline = entries.map(entry => `<li>${actions[entry.action].name}<small>${clock(entry.at)}</small></li>`).join("");
  const amount = fmt(order.fee) + " 积分";
  let description, controls = "";
  switch(order.state) {
    case "waiting":
      description = `已冻结 ${amount}，剩余 <strong data-time="${order.deadline}"></strong>。超时将自动退回。`;
      controls = button("accept","阿澈接单","primary");
      break;
    case "delivering":
      description = "阿澈已接单。送达后由小禾确认收货。";
      controls = button("deliver","阿澈标记送达","primary") + button("dispute","发起争议");
      break;
    case "delivered":
      description = "阿澈标记已送达，小禾确认后将放款 " + amount + "。";
      controls = button("confirm","小禾确认收货","primary") + button("dispute","发起争议");
      break;
    case "disputed":
      description = `<strong>${amount} 继续冻结。 </strong>${html(entries.at(-1).note)}`;
      controls = button("judge","值班员处理争议","primary");
      break;
    case "paid":
      description = "阿澈已收到 " + amount + "。" + html(entries.at(-1).note);
      break;
    case "refunded":
      description = "小禾已收回 " + amount + "。" + html(entries.at(-1).note);
      break;
  }
  return `<div class="detail"><ol class="timeline">${timeline}</ol>
    <p class="description">${description}</p><div class="actions">${controls}${button("ledger","查看本单流水","link")}</div></div>`;
}

function orderMarkup(order) {
  const expanded = order.id === selected;
  const icon = /饭|面|餐/.test(order.title) ? "meal" : /书|本/.test(order.title) ? "book" : "parcel";
  return `<article class="order" data-id="${order.id}">
    <button class="summary" data-act="toggle" aria-expanded="${expanded}">
      <span class="tile ${icon}-icon"><i class="pict ${icon}"></i></span>
      <span class="info"><strong>${html(order.title)}</strong>
        <small>${orderNo(order.id)}　${stamp(order.created)}${order.sample ? "　示例" : ""}</small></span>
      <span class="price">${fmt(order.fee)}<small>积分</small></span>
      <span class="badge ${order.state}">${labels[order.state]}</span>
      <span class="arrow" aria-hidden="true"></span>
    </button>${expanded ? detail(order) : ""}</article>`;
}

function renderList() {
  const orders = book.orders.filter(o => filter === "all" || (filter === "closed") === terminal(o)).reverse();
  document.querySelectorAll("[data-filter]").forEach(control => control.setAttribute("aria-pressed",control.dataset.filter===filter));
  $("#count").textContent = orders.length + " 单";
  $("#list").innerHTML = orders.map(orderMarkup).join("") ||
    `<div class="empty">${book.orders.length ? "此分组暂无订单" : "选择一个模板，发起第一笔互助。"} </div>`;
  clocks();
}

function signed(value) {
  return value ? (value > 0 ? "+" : "−") + fmt(Math.abs(value)) : "—";
}

function filteredEntries() {
  return book.entries.filter(e => !journalId || e.order === journalId).reverse();
}

function renderJournal() {
  const options = [...book.orders].reverse().map(o => `<option value="${o.id}">${orderNo(o.id)}　${labels[o.state]}</option>`);
  $("#orderFilter").innerHTML = '<option value="0">全部订单</option>' + options.join("");
  $("#orderFilter").value = String(journalId);
  $("#entries").innerHTML = filteredEntries().map(e => {
    const rule = actions[e.action];
    const changes = e.delta.map(v => `<td class="${v>0 ? "plus" : v<0 ? "minus" : ""}">${signed(v)}</td>`).join("");
    return `<tr><td>${stamp(e.at)}<small>${orderNo(e.order)}　流水 ${e.id}</small></td>
      <td>${rule.role}</td><td>${rule.name} <small>${html(e.note)}</small></td>${changes}
      <td>${e.after.map(fmt).join(" / ")}</td></tr>`;
  }).join("") || '<tr><td colspan="7">暂无流水，等待下单。</td></tr>';
  const check = Escrow.audit(book);
  $("#audit").textContent = check.ok ?
    `全账本 ${check.checked} 条流水核对通过。期初 300.00 / 0.00 / 50.00，当前冻结 ${fmt(check.held)}，三账户合计 ${fmt(check.total)} 积分。` : check.error;
}

function render() {
  ["payer","held","helper"].forEach((id,i) => { $("#" + id).textContent = fmt(book.balances[i]); });
  const check = Escrow.audit(book);
  $("#balanceCheck").innerHTML = check.ok ?
    `<i class="glyph">&#xE73E;</i>账目平衡　合计 ${fmt(check.total)} 积分　/　${check.checked} 条流水` : html(check.error);
  showQuota();
  renderList();
  if (currentTab === "journal") renderJournal();
}

function switchTab(next,orderId=0) {
  currentTab = next;
  document.querySelectorAll("[data-tab]").forEach(control => {
    const show = next === control.dataset.tab;
    if (show) control.setAttribute("aria-current","page");
    else control.removeAttribute("aria-current");
    $("#" + control.dataset.tab).hidden = !show;
  });
  journalId = orderId;
  if (next === "journal") renderJournal();
  window.scrollTo(0,0);
}

function download() {
  const rows = [["流水号","互助单","日期时间","互助内容","积分","角色","动作","小禾变动","冻结变动","阿澈变动","小禾结余","冻结结余","阿澈结余","说明"]];
  for (const e of filteredEntries().reverse()) {
    const order = book.orders.find(o => o.id === e.order);
    const action = actions[e.action];
    rows.push([e.id,orderNo(e.order),new Date(e.at).toLocaleString("zh-CN",{hour12:false}),order.title,fmt(order.fee),
      action.role,action.name,...e.delta.map(fmt),...e.after.map(fmt),e.note]);
  }
  function cell(value) {
    const text = String(value).replace(/"/g,'""');
    return '"' + (/^\s*[=+@-]/.test(text) && !/^-?\d+\.\d\d$/.test(text) ? "'" : "") + text + '"';
  }
  const csv = "\uFEFF" + rows.map(r=>r.map(cell).join(",")).join("\r\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
  link.download = "豚豚积分流水-" + (journalId ? orderNo(journalId) : "全部") + ".csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href),1500);
}

function showDialog(action, order) {
  const submit = (value,label,primary=true) => `<button type="submit" value="${value}" class="${primary ? "primary" : ""}">${label}</button>`;
  const reason = label => `<label>${label}<textarea name="note" required maxlength="120" placeholder="请简要说明，使用虚构内容"></textarea></label>`;
  const amount = order && fmt(order.fee) + " 积分";
  const reference = order ? `<p>${orderNo(order.id)}　${html(order.title)}　<b>${amount}</b></p>` : "";
  modalCommand = {id:order?.id,version:book.version};
  let title, body, controls;
  switch (action) {
    case "confirm":
      title = "确认收到物品";
      body = reference + `<p>小禾确认收货后，担保账户将把 ${amount} 转入阿澈的可用余额，订单随即结清。</p>`;
      controls = submit("confirm","确认并放款");
      break;
    case "dispute":
      title = "小禾发起争议";
      body = reference + "<p>提交后积分保持冻结，由值班员处理。</p>" + reason("争议原因");
      controls = submit("dispute","提交人工处理");
      break;
    case "judge":
      title = "值班员处理争议";
      body = reference + `<p>小禾提交的原因<br>${html(book.entries.find(e=>e.order === order.id && e.action==="dispute").note)}</p>` + reason("核查记录与裁决理由");
      controls = submit("refund","退回小禾",false) + submit("release","放款给阿澈");
      break;
    case "limits":
      title = "设置积分限额";
      body = `<div class="pair"><label>单笔上限<input name="single" inputmode="decimal" required value="${fmt(book.single)}"></label>
        <label>每日上限<input name="daily" inputmode="decimal" required value="${fmt(book.daily)}"></label></div>
        <p>单笔最多 50 积分。每日额度按本机自然日累计下单金额，已退回订单仍占当日额度。</p>
        <p>调整后对后续订单生效，今日已用 ${fmt(Escrow.spent(book,Date.now()))} 积分。</p>`;
      controls = submit("limits","保存限额");
      break;
    case "reset":
      title = "重置本机沙盒";
      body = "<p>这会替换当前订单、流水和限额。可在积分流水页先下载记录。</p><p>空白账本从小禾 300 分、阿澈 50 分开始。示例账本包含昨天的放款、超时和争议订单。</p>";
      controls = submit("blank","清空重开",false) + submit("samples","恢复示例");
      break;
  }
  $("#dialogTitle").textContent = title;
  $("#body").innerHTML = body;
  $("#modalError").textContent = "";
  $("#dialogButtons").innerHTML = button("close","取消") + controls;
  dialog.showModal();
}

async function sync(command) {
  if (command && processing) return;
  if (command) {
    processing = true;
    checkForm();
  }
  try {
    const result = await Journal.run(command);
    if (book && book.version > result.book.version) return;
    const isNew = !book || book.version !== result.book.version;
    book = result.book;
    if (command && !result.message) {
      if (dialog.open) dialog.close();
      if (command.action === "reset") {
        filter = "all";
        selected = null;
        journalId = 0;
        selectTemplate(0);
        form.elements.seconds.value = "180";
      }
      if (result.id) {
        selected = result.id;
        filter = "all";
      }
      const feedback = {freeze:"已下单，积分已冻结",accept:"阿澈已接单",deliver:"等待小禾确认收货",confirm:"已放款给阿澈",
        dispute:"争议已转交值班员",refund:"已退回小禾",release:"已放款给阿澈",limits:"已保存积分限额",reset:"已重置沙盒"};
      notify(feedback[command.action]);
    } else if (result.message) {
      if (dialog.open && !isNew && command.version === book.version) $("#modalError").textContent = result.message;
      else { dialog.close(); notify(result.message); }
    } else if (result.expired) notify("接单超时，" + result.expired + " 单已自动退回");
    if (isNew || command) {
      if (!selected || !book.orders.some(o => o.id === selected)) selected = book.orders.at(-1)?.id;
      if (journalId && !book.orders.some(o=>o.id===journalId)) journalId = 0;
      render();
      if (command?.action === "freeze" && result.id && innerWidth <= 940) $(".orders").scrollIntoView({block:"start"});
    }
  } catch (error) {
    notify("账本操作失败　" + error.message);
  } finally {
    if (command) {
      processing = false;
      checkForm();
    }
  }
}

form.addEventListener("input", event => {
  if (event.target.name !== "seconds") {
    document.querySelectorAll("[data-template]").forEach(el => el.setAttribute("aria-pressed","false"));
  }
  checkForm();
});
form.addEventListener("submit", event => {
  event.preventDefault();
  if (!book || processing || $("#place").disabled) return;
  const fields = Object.fromEntries(new FormData(form));
  sync({...fields,action:"freeze",seconds:Number(fields.seconds),version:book.version});
});
$("#dialogForm").addEventListener("submit", event => {
  event.preventDefault();
  if (!event.submitter || processing) return;
  const action = event.submitter.value;
  const command = {...modalCommand,...Object.fromEntries(new FormData(event.target)),action};
  if (action === "blank" || action === "samples") Object.assign(command,{action:"reset", samples:action==="samples"});
  sync(command);
});
$("#orderFilter").addEventListener("change", event => {
  journalId = Number(event.target.value);
  renderJournal();
});
document.addEventListener("click", event => {
  const button = event.target.closest("button");
  if (!button || !book || processing) return;
  const data = button.dataset;
  if (data.tab) return switchTab(data.tab);
  if (data.template != null) return selectTemplate(Number(data.template));
  if (data.filter) {
    filter = data.filter;
    renderList();
    return;
  }
  const id = Number(button.closest(".order")?.dataset.id);
  const order = book.orders.find(o => o.id===id);
  switch (data.act) {
    case "toggle":
      selected = selected === id ? null : id;
      renderList();
      $(`[data-id="${id}"] .summary`).focus({preventScroll:true});
      break;
    case "accept": case "deliver": sync({id,action:data.act,version:book.version}); break;
    case "limits": case "confirm": case "dispute": case "judge": case "reset": showDialog(data.act,order); break;
    case "close": dialog.close(); break;
    case "ledger": switchTab("journal",id); break;
    case "download": download(); break;
    case "print": window.print(); break;
  }
});

function clocks() {
  const now = Date.now();
  document.querySelectorAll("[data-time]").forEach(el => {
    const seconds = Math.max(0,Math.ceil((Number(el.dataset.time)-now)/1000));
    el.textContent = Math.floor(seconds / 60) + " 分 " + seconds%60 + " 秒";
  });
}
async function init() {
  $("#presets").innerHTML = templates.map((t,i) => `<button data-template="${i}"><i class="pict ${t.icon}"></i>${t.label}</button>`).join("");
  selectTemplate(0);
  const persistent = await Journal.open(() => sync());
  $("#storage").textContent = persistent ? "账本保存在当前浏览器 · 离线演示" : "浏览器存储不可用，账本仅在本页有效";
  await sync();
  setInterval(() => {
    if (!book) return;
    clocks();
    if (today !== new Date().toDateString()) showQuota();
    if (!processing && book.orders.some(o=>o.state === "waiting" && o.deadline<=Date.now())) sync();
  },400);
  window.addEventListener("focus",() => sync());
  document.addEventListener("visibilitychange",() => { if (!document.hidden) sync(); });
}
init();
