"use strict";

const $ = selector => document.querySelector(selector);
const mobile = matchMedia("(max-width:900px)");
const groups = ["全部", "面食", "小菜", "饮品"];
const stages = ["已收单", "制作中", "已出餐"];
const storageKey = "taoxianju-v1";
let dishes = [];
let local = false;
let mode = "";
let group = "全部";
let lastQuestion = "";
let menuRevision = "";
let boardRevision = "";
let receiptRevision = "";
let ticket = null;
let editing = null;
let sending = false;
let refreshing = false;
let noticeTimeout;
let shareOptions;
let cart = loadCart();

function newCart() {
  return {key: "", mode: "堂食", items: [], pending: false, receipt: ""};
}
function loadCart() {
  try {
    const state = JSON.parse(localStorage.getItem(storageKey));
    if (state && Array.isArray(state.items) && ["堂食","打包"].includes(state.mode)) return state;
  } catch {}
  return newCart();
}
function persist() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(cart));
  } catch {
    notify("浏览器未开启存储，请保留本页等待回执。");
  }
}
function uniqueKey() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), v => v.toString(16).padStart(2, "0")).join("");
}
function notify(message) {
  const toast = $("#toast");
  clearTimeout(noticeTimeout);
  toast.textContent = message;
  toast.hidden = false;
  noticeTimeout = setTimeout(() => { toast.hidden = true; }, 3200);
}
function escapeText(value) {
  return String(value).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;")
    .replaceAll('"',"&quot;").replaceAll("'","&#39;");
}
function price(cents) {
  return (cents / 100).toFixed(2);
}
function money(cents) {
  return '<strong class="money"><span>¥</span>' + price(cents) + '</strong>';
}
function timeLabel(stamp) {
  const date = new Date(stamp);
  const today = new Date().toDateString() === date.toDateString();
  return (today ? "" : date.toLocaleDateString("zh-CN") + " ") + date.toTimeString().slice(0,8);
}
function number(id) {
  return "A" + String(id).padStart(3,"0");
}
function getDish(id) {
  return dishes.find(item => item.id === id);
}
function picture(dish) {
  return '<img src="/art/' + dish.art + '.png" alt="">';
}
async function api(url, data) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9500);
  try {
    const options = data ? {method:"POST", body: JSON.stringify(data), headers:{"Content-Type":"application/json"}} : {};
    const response = await fetch("/api/" + url, {...options, signal:controller.signal, cache:"no-store"});
    const result = await response.json();
    if (!response.ok) {
      const error = new Error(result.error || "请稍后重试。");
      error.status = response.status;
      throw error;
    }
    return result;
  } finally {
    clearTimeout(timer);
  }
}
function replaceContent(target, html) {
  const focus = target.contains(document.activeElement) && document.activeElement.dataset.focus;
  const scroller = target.querySelector(".items");
  const offset = scroller?.scrollTop || 0;
  target.innerHTML = html;
  const next = target.querySelector(".items");
  if (next) next.scrollTop = offset;
  if (focus) target.querySelector('[data-focus="' + focus + '"]')?.focus({preventScroll:true});
}

function cartStatus(line) {
  const dish = getDish(line.id);
  if (!dish || dish.sold) return "sold";
  if (dish.version !== line.version || dish.price !== line.price || dish.name !== line.name) return "changed";
  return "ok";
}
function stepper(dish, qty, area) {
  const name = escapeText(dish.name);
  const id = dish.id;
  const disabled = sending || cart.pending;
  const extra = disabled ? "disabled" : "";
  const add = 'data-plus="' + id + '" data-focus="plus-' + id + '" aria-label="加一份' + name + '"';
  if (!qty) return '<button class="add" ' + add + ' ' + extra + '>＋</button>';
  const noMore = disabled || qty >= 20 || (area === "cart" && cartStatus(dish) !== "ok");
  return '<div class="step"><button data-minus="' + id + '" data-focus="minus-' + id +
    '" aria-label="减一份' + name + '" ' + extra + '>−</button><b>' + qty + '</b><button ' +
    add + (noMore ? " disabled" : "") + '>＋</button></div>';
}
function renderMenu() {
  replaceContent($("#filters"), groups.map((name,i) =>
    '<button data-group="' + i + '" data-focus="group-' + i + '" aria-pressed="' + (group === name) + '">' + name + '</button>'
  ).join(""));
  const visible = dishes.filter(dish => group === "全部" || dish.category === group);
  replaceContent($("#dishes"), visible.map(dish => {
    const qty = cart.items.find(line => line.id === dish.id)?.qty || 0;
    const action = dish.sold ? '<span class="soldTag">已售罄</span>' : stepper(dish, qty, "menu");
    return '<article class="dish' + (dish.sold ? " sold" : "") + '" data-dish="' + dish.id + '">' +
      picture(dish) + '<div class="info"><h3>' + escapeText(dish.name) + '</h3><p>' +
      dish.flavor + ' · ' + escapeText(dish.description) + '</p><div class="priceRow">' +
      money(dish.price) + action + '</div></div></article>';
  }).join("") || "<p>这个分类暂时没有餐品，请换一个看看。</p>");
}
function lineItem(line) {
  const current = getDish(line.id);
  const status = cartStatus(line);
  let warning = "";
  if (status === "sold") {
    warning = '已售罄，暂时无法下单。<button data-remove="' + line.id + '">移除此项</button>';
  } else if (status === "changed") {
    warning = '菜单已更新为 ' + escapeText(current.name) + '，¥' + price(current.price) +
      ' / 份。<button data-accept="' + line.id + '">接受更新</button>';
  }
  return '<div class="lineItem"><div class="row"><strong>' + escapeText(line.name) +
    '</strong><b>¥' + price(line.price * line.qty) + '</b></div><div class="row"><span class="dim">' +
    (status === "changed" ? "原价 " : "") + '¥' + price(line.price) + ' / 份</span>' +
    stepper(line, line.qty, "cart") + '</div>' +
    (warning && !cart.pending ? '<div class="warn" role="alert">' + warning + '</div>' : "") + '</div>';
}
function itemList(order) {
  return order.items.map(line =>
    '<div class="row"><div><strong>' + escapeText(line.name) + ' × ' + line.qty +
    '</strong><p class="dim">¥' + price(line.price) + ' / 份</p></div><b>¥' + price(line.price * line.qty) + '</b></div>'
  ).join("");
}
function renderTicket() {
  const panel = $("#cart");
  const bar = $("#bar");
  bar.hidden = !mobile.matches;
  if (cart.receipt && ticket) {
    const stage = ticket.stage === "已收单" ? "后厨已收单" : ticket.stage;
    bar.innerHTML = '<strong>' + number(ticket.id) + ' · ' + stage + '</strong><span>查看小票</span>';
    replaceContent(panel, '<div class="receipt"><h2>取餐小票</h2><div class="stage" role="status"><p>' +
      ticket.mode + '取餐号</p><div class="number">' + number(ticket.id) + '</div><strong>' + stage +
      '</strong><p class="dim">下单时间 ' + timeLabel(ticket.created) + '</p></div><div class="items">' +
      itemList(ticket) + '</div><div class="total">合计' + money(ticket.total) +
      '</div><button class="primary" data-next>再点一单</button><p class="note">虚拟订单，无需支付</p></div>');
    return;
  }
  const count = cart.items.reduce((sum,item) => sum + item.qty,0);
  const total = cart.items.reduce((sum,item) => sum + item.qty * item.price,0);
  const invalid = cart.items.some(line => cartStatus(line) !== "ok");
  const locked = cart.pending || sending;
  const label = sending ? "正在送到后厨…" : cart.pending ? "用原单重试" : invalid ? "请先核对变动" : "确认下单";
  const modes = ["堂食","打包"].map(name =>
    '<button data-mode="' + name + '" data-focus="mode-' + name + '" aria-pressed="' + (cart.mode === name) +
    '" ' + (locked ? "disabled" : "") + '>' + name + '</button>'
  ).join("");
  bar.innerHTML = '<strong>' + (invalid ? "菜单有变动" : count + ' 份　¥' + price(total)) +
    '</strong><span>' + (cart.pending ? "查询原单" : "查看已选") + '</span>';
  const empty = '<div class="empty"><img src="/art/sign.png" alt=""><strong>还没选菜</strong>' +
    '<p>点菜品旁的 ＋ 加入点单</p></div>';
  const retry = cart.pending && !sending ? '<p class="warn" role="alert">收单结果待确认。请用原单重试，已有订单会直接返回小票。</p>' : "";
  replaceContent(panel, '<div class="ticketTitle"><h2>我的点单' + (count ? ' <small>' + count + ' 份</small>' : "") +
    '</h2>' + (count && !locked ? '<button class="clear" data-clear>清空</button>' : "") +
    '</div><div class="mode" role="group" aria-label="用餐方式">' + modes + '</div>' +
    (count ? '<div class="items">' + cart.items.map(lineItem).join("") + '</div>' : empty) + retry +
    '<div class="total">' + (invalid ? "原合计" : "合计") + money(total) + '</div><button class="primary" id="submit" ' +
    (!count || sending || (invalid && !cart.pending) ? "disabled" : "") + '>' + label +
    '</button><p class="note">虚拟订单，无需支付</p>');
}
function redraw() {
  renderMenu();
  renderTicket();
}
function openBasket() {
  if (mobile.matches && !$("#basket").open) $("#basket").showModal();
}
function dock() {
  const target = mobile.matches ? $("#drawer") : $("#rail");
  if (!mobile.matches) $("#basket").close();
  target.append($("#cart"));
  renderTicket();
}
function snapshot(dish, qty) {
  return {id:dish.id, name:dish.name, version:dish.version, price:dish.price, qty};
}
function updateCart(action, id) {
  if (cart.pending || sending) return;
  if (cart.receipt) {
    if (!ticket) return notify("正在读取上张小票，请稍候。");
    cart = newCart();
    ticket = null;
  }
  const line = cart.items.find(item => item.id === id);
  const dish = getDish(id);
  if (action === "plus") {
    if (!dish || dish.sold) return notify("这道菜已售罄。");
    if (line && cartStatus(line) !== "ok") {
      openBasket();
      return notify("请在点单里核对变动。");
    }
    if (!line && cart.items.length >= 30) return notify("一单可选择 30 种菜。");
    if (line && line.qty >= 20) return notify("每道菜一单可选 20 份。");
    if (line) line.qty += 1;
    else cart.items.push(snapshot(dish,1));
  }
  if (action === "minus" && line) line.qty -= 1;
  if (action === "remove" && line) line.qty = 0;
  if (action === "accept" && line && dish && !dish.sold) Object.assign(line,snapshot(dish,line.qty));
  cart.items = cart.items.filter(item => item.qty > 0);
  if (!cart.key) cart.key = uniqueKey();
  if (!cart.items.length) cart.key = "";
  persist();
  redraw();
}
async function submitOrder() {
  if (sending || !cart.items.length || !cart.key) return;
  if (!cart.pending && cart.items.some(item => cartStatus(item) !== "ok")) return;
  const request = {key:cart.key,mode:cart.mode,items:cart.items.map(({id,version,price,qty}) => ({id,version,price,qty}))};
  sending = true;
  cart.pending = true;
  persist();
  redraw();
  try {
    const result = await api("order",request);
    showReceipt(request.key,result);
  } catch (error) {
    if (error.status && error.status < 500) {
      cart.pending = false;
      persist();
      notify(error.message);
      await refresh();
    }
  } finally {
    sending = false;
    redraw();
  }
}
function showReceipt(key, result) {
  cart = {...newCart(),receipt:key};
  ticket = result;
  receiptRevision = JSON.stringify(ticket);
  persist();
  renderTicket();
}
async function refreshReceipt() {
  const key = cart.receipt || (cart.pending && !sending ? cart.key : "");
  if (!key) return;
  try {
    const result = await api("receipt",{key});
    if (key !== (cart.receipt || cart.key) || sending) return;
    if (cart.pending || JSON.stringify(result) !== receiptRevision || !ticket) showReceipt(key,result);
  } catch (error) {
    if (error.status !== 404) throw error;
    if (key === cart.receipt) {
      cart = newCart();
      ticket = null;
      persist();
      redraw();
    }
  }
}


function answerMenu(text) {
  const query = text.replace(/\s/g,"").replace(/一百|[一二两三四五六七八九]?十[一二三四五六七八九]?|[一二两三四五六七八九](?=元|块)/g, value => {
    const digits = "零一二三四五六七八九";
    if (value === "一百") return "100";
    const parts = value.replace("两","二").split("十");
    if (parts.length === 1) return String(digits.indexOf(parts[0]));
    return String(10 * (digits.indexOf(parts[0]) || 1) + digits.indexOf(parts[1]));
  });
  if (/过敏|忌口|麸质|清真|素食|素面|不吃肉|纯素/.test(query)) {
    return {message:"这里只列出部分配料。过敏、忌口或特殊饮食，请先向店员确认食材和共用厨具。",matches:[]};
  }
  const priceMatch = query.match(/(\d+(?:\.\d{1,2})?)(?:元|块|以内|以下|预算|左右)/)
    || query.match(/(?:不超[过]?|预算|低于|少于|小于|不高于)(\d+(?:\.\d{1,2})?)/);
  const budget = priceMatch ? Math.round(Number(priceMatch[1])*100) : null;
  const direct = dishes.filter(d => query.includes(d.name));
  const category = /饮品|豆浆|喝|饮料|酸梅汤/.test(query) ? "饮品" :
    /小菜|配菜|卤蛋|凉菜/.test(query) ? "小菜" : /面/.test(query) ? "面食" : "";
  const withoutSpice = /不[要吃能带加]?辣|免辣|清淡|不放辣|别放辣|不要放辣|不想吃辣/.test(query);
  const flavor = withoutSpice ? "不辣" : /微辣|少辣|一点辣/.test(query) ? "微辣" :
    /香辣|很辣/.test(query) ? "香辣" : "";
  const spicy = !flavor && /吃辣|带辣|辣的|有辣/.test(query);
  const ingredients = new Set(dishes.flatMap(d => [d.name.slice(0,2), ...d.description.split(/[， 、]/)]));
  const tokens = [...ingredients].filter(word => word.length >= 2 && query.includes(word));
  for (const word of ["鱼籽","鸡丝","牛肉","黄瓜","葱油","炸酱","酸梅","鸡蛋","豆浆","牛腩","卤蛋"]) {
    if (query.includes(word)) tokens.push(word);
  }
  const excluded = query.match(/(?:不要|不加|不想吃|不吃|不放|去掉)(花生|葱|鱼籽|黄瓜|鸡蛋|蒜|鸡丝|牛肉|肉)/);
  if (excluded) {
    return {message:"无法保证去除指定食材，请先向店员核对。可以直接问菜名或配料。", matches:[]};
  }
  if (direct.length && direct.every(d => d.sold)) {
    return {message:direct.map(d => d.name).join("、") + "已售罄。可以问我还有哪些面食或小菜。", matches:[]};
  }
  const soldQuery = /售罄|卖完|卖光/.test(query) && !direct.length;
  let options = (direct.length ? direct : dishes).filter(d => Boolean(d.sold) === soldQuery);
  if (!direct.length && category) options = options.filter(d => d.category === category);
  if (!direct.length && tokens.length) {
    options = options.filter(d => tokens.some(t => d.name.includes(t) || d.description.includes(t)));
  }
  if (budget !== null) {
    const strict = /低于|少于|小于|不到/.test(query);
    options = options.filter(d => strict ? d.price < budget : d.price <= budget);
  }
  if (!direct.length && flavor) options = options.filter(d => d.flavor === flavor);
  if (!direct.length && spicy) options = options.filter(d => d.flavor !== "不辣");
  if (soldQuery) return {message:options.length ? "已售罄的有" + options.map(d => d.name).join("、") + "。" : "暂时没有符合条件的售罄菜品。", matches:[]};
  if (!direct.length && !tokens.length && !category && !priceMatch && !flavor && !spicy &&
      !/推荐|招牌|来点|菜单|吃什么|有啥|便宜|有什么菜|价格|多少钱/.test(query)) {
    return {message:"我能查今天的菜单、价格、辣度和配料。试试问“鱼籽炸酱面多少钱”或“15 元以内的面”。", matches:[]};
  }
  if (!options.length) return {message:"在售菜品里没有符合条件的，换个预算或口味试试。", matches:[]};
  if (/便宜/.test(query)) options.sort((a,b) => a.price - b.price);
  if (direct.length || options.length === 1) {
    const dish = options[0];
    return {message:dish.name + "每份 " + price(dish.price) + " 元，" + dish.flavor + "，配料有" +
      dish.description + "。",matches:[dish]};
  }
  if (/推荐|招牌|吃什么/.test(query)) {
    const pick = options[0];
    return {message:"推荐" + pick.name + "，" + pick.flavor + "，配料有" + pick.description +
      "。每份 " + price(pick.price) + " 元。", matches:[pick]};
  }
  return {message:"符合条件的有 " + options.length + " 种，点菜名就能加一份。",matches:options};
}
function answer(question) {
  lastQuestion = question.trim() || "招牌推荐";
  const result = answerMenu(lastQuestion);
  $("#answer").hidden = false;
  const buttons = result.matches.map(d =>
    '<button class="minor" data-plus="' + d.id + '" data-focus="choice-' + d.id +
    '">＋ ' + escapeText(d.name) + ' ¥' + price(d.price) + '</button>'
  ).join("");
  replaceContent($("#reply"), "<p>" + escapeText(result.message) + "</p>" +
    (buttons ? '<div class="extras">' + buttons + '</div>' : ""));
  return result;
}
function stopVoice() {
  if ("speechSynthesis" in window) speechSynthesis.cancel();
  $("#listen span").textContent = "听推荐";
}
function voiceUnavailable() {
  stopVoice();
  notify("本机没有可用的离线中文语音，请看文字推荐。");
}
function listen() {
  if ($("#listen span").textContent === "停止播放") return stopVoice();
  const result = answer($("#ask").value || lastQuestion);
  const first = result.matches[0];
  $("#listen span").textContent = "停止播放";
  const voice = window.speechSynthesis?.getVoices().find(v => v.localService && /^zh[-_]/i.test(v.lang));
  if (!voice) return voiceUnavailable();
  const text = first ? first.name + "，" + first.flavor + "，每份" + price(first.price) + "元。" : result.message;
  const speech = new SpeechSynthesisUtterance(text);
  speech.voice = voice;
  speech.lang = voice.lang;
  speech.onend = stopVoice;
  speech.onerror = voiceUnavailable;
  speechSynthesis.speak(speech);
}

function renderOwner() {
  const available = dishes.filter(d => !d.sold).length;
  $("#summary").textContent = "在售 " + available + " 道　售罄 " + (dishes.length - available) + " 道　·　虚拟菜单";
  replaceContent($("#ownerList"), dishes.map(d =>
    '<div class="dishRow' + (d.id === editing?.id ? " active" : "") + '" data-row="' + d.id + '">' +
    picture(d) + '<div class="info"><h3>' + escapeText(d.name) + '</h3><p class="dim">' + d.category + ' · ' +
    d.flavor + ' · ' + (d.sold ? '<b class="danger">已售罄</b>' : "在售") +
    '</p></div>' + money(d.price) + '<button class="minor" data-edit="' + d.id + '" data-focus="edit-' +
    d.id + '" aria-label="编辑' + escapeText(d.name) + '">编辑</button><button class="minor toggle" data-toggle="' +
    d.id + '" data-focus="toggle-' + d.id + '" aria-label="' + (d.sold ? "恢复供应" : "售罄") +
    escapeText(d.name) + '">' + (d.sold ? "恢复供应" : "售罄") + '</button></div>'
  ).join(""));
}
function editDish(dish, focus=false) {
  editing = dish ? {...dish} : {id:null,version:null,category:"面食", flavor:"不辣"};
  const form = $("#editor").elements;
  for (const name of ["category","flavor","name","description"]) form[name].value = editing[name] || "";
  form.price.value = dish ? price(dish.price) : "";
  form.sold.checked = !!editing.sold;
  $("#editTitle").textContent = dish ? "编辑菜品" : "新增菜品";
  $("#save").textContent = dish ? "保存修改" : "添加到菜单";
  $("#editInfo").hidden = true;
  renderOwner();
  if (focus) {
    $(".editor").scrollIntoView({block:"nearest"});
    form.name.focus({preventScroll:true});
  }
}
function editMessage(text, error=false) {
  const element = $("#editInfo");
  element.hidden = false;
  element.classList.toggle("error",error);
  element.textContent = text;
}
function versionedData(d) {
  const {id,version,name,category,flavor,description,price} = d;
  return {id,version,name,category,flavor,description,price,sold:!!d.sold};
}
async function saveDish(values, toggle=false) {
  if ($("#save").disabled) return;
  $("#save").disabled = true;
  try {
    const saved = await api("manager/dish",values);
    await readMenu();
    if (mode !== "owner") return;
    if (!toggle || editing?.id === saved.id) editDish(getDish(saved.id) || saved);
    const message = saved.name + (saved.sold ? "已售罄" : toggle ? "已恢复供应" : "已保存，单价 ¥" + price(saved.price));
    editMessage(message);
    if (toggle || mobile.matches) notify(message);
  } catch (error) {
    const message = error.status ? error.message : "保存结果待确认，请刷新菜单核对。";
    editMessage(message,true);
    notify(message);
  } finally {
    $("#save").disabled = false;
  }
}
function editSubmit(event) {
  event.preventDefault();
  const form = event.target.elements;
  const value = form.price.value.trim();
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(value) || Number(value) <= 0) {
    editMessage("请填写 0.01 至 999.99 元的单价，保留至多两位小数。",true);
    form.price.focus();
    return;
  }
  const [whole,decimal=""] = value.split(".");
  const cents = Number(whole) * 100 + Number(decimal.padEnd(2,"0"));
  saveDish(versionedData({...editing, name:form.name.value.trim(), category:form.category.value,
    description:form.description.value.trim(), flavor:form.flavor.value, price:cents, sold:form.sold.checked}));
}
function renderBoard(orders) {
  replaceContent($("#lanes"), stages.map((name,index) => {
    const list = orders.filter(row => row.stage === name);
    if (index < 2) list.reverse();
    const actions = ["开始制作","确认出餐"];
    const slips = list.map(order => {
      const action = index === 2 ? "" : '<button class="' + (index ? "secondary" : "primary") +
        '" data-order="' + order.id + '" data-stage="' + index + '" data-focus="order-' +
        order.id + '">' + actions[index] + '</button>';
      return '<article class="slip" data-ticket="' + order.id + '"><div class="headings"><h3>' +
        number(order.id) + ' · ' + order.mode + '</h3><time>' + timeLabel(order.created) + '</time></div>' +
        itemList(order) + '<div class="row totals"><b>合计</b>' + money(order.total) + '</div>' + action + '</article>';
    }).join("");
    const title = index === 0 ? "已收单 · 待制作" : name;
    const empty = ["等待顾客下单","暂无制作中的餐品","暂无已出餐订单"];
    return '<section class="lane"><h2>' + title + '<span>' + list.length + '</span></h2>' +
      (slips || '<p class="vacant">' + empty[index] + '</p>') +
      (index === 2 && list.length === 20 ? '<p class="note">仅展示最近 20 张</p>' : "") + '</section>';
  }).join(""));
}
let boardSerial = 0;
async function readBoard() {
  const serial = ++boardSerial;
  const result = await api("manager/board");
  if (serial !== boardSerial || mode !== "kitchen") return;
  const revision = JSON.stringify(result);
  if (revision !== boardRevision) {
    boardRevision = revision;
    renderBoard(result.orders);
  }
  $("#sync").textContent = "自动收单　" + timeLabel(Date.now()) + " 已同步";
}
async function advance(button) {
  button.disabled = true;
  try {
    await api("manager/advance",{id:Number(button.dataset.order), stage:stages[Number(button.dataset.stage)]});
    await readBoard();
  } catch (error) {
    notify(error.status ? error.message : "暂时无法更新，请核对看板。");
    button.disabled = false;
  }
}


async function readMenu() {
  const result = await api("menu");
  dishes = result.dishes;
  local = result.local;
  const revision = JSON.stringify(dishes);
  if (revision !== menuRevision) {
    menuRevision = revision;
    if (!editing) editDish(null);
    renderMenu();
    if (mode === "owner") renderOwner();
    if (lastQuestion) answer(lastQuestion);
  }
  if (!cart.pending && !cart.receipt) {
    const invalid = cart.items.some(line => cartStatus(line) !== "ok");
    if (invalid) renderTicket();
  }
  $("#offline").hidden = true;
}
async function switchView(nextMode) {
  mode = nextMode;
  $("#menu").hidden = nextMode !== "menu";
  $("#owner").hidden = nextMode !== "owner";
  $("#kitchen").hidden = nextMode !== "kitchen";
  document.querySelectorAll("nav a").forEach(link => link.toggleAttribute("aria-current", link.hash.slice(1) === nextMode));
  if (nextMode === "owner") {
    if (!local) {
      notify("店主和后厨只允许本机操作。");
      return switchView("menu");
    }
    renderOwner();
  }
  if (nextMode === "kitchen") {
    if (!local) {
      notify("店主和后厨只允许本机操作。");
      return switchView("menu");
    }
    await readBoard();
  }
  if (nextMode === "menu") redraw();
  document.title = nextMode === "owner" ? "陶仙居 · 店主菜单" : nextMode === "kitchen" ? "陶仙居 · 后厨看板" : "陶仙居 · 扫码点单";
  window.scrollTo({top:0,behavior:"instant"});
}
async function readShare() {
  try {
    shareOptions = await api("manager/share");
    const addresses = $("#addresses");
    addresses.innerHTML = shareOptions.urls.map((url, index) =>
      '<option value="' + index + '">' + escapeText(new URL(url).host) + '</option>').join("");
    $("#ipChoice").hidden = !shareOptions.lan || shareOptions.urls.length < 2;
    $("#scope").textContent = shareOptions.lan ? "扫码后打开顾客点单页，店主和后厨仍留在这台电脑。" : "当前仅本机可访问。启动时加 --lan 才会生成同网扫码入口。";
    setShare(0);
  } catch (error) {
    notify("二维码暂时无法读取，请重试。");
  }
}
function setShare(index) {
  if (!shareOptions) return;
  const url = shareOptions.urls[index];
  $("#code").src = "/api/manager/qr.png?index=" + index;
  $("#url").textContent = url;
  $("#url").href = url;
  $("#help").textContent = shareOptions.lan ? "请让手机连接同一 Wi‑Fi，并打开这个地址。" : "把这张二维码留在本机浏览器里，用于核对点单入口。";
}
function openShare() {
  if (!local) return notify("扫码入口仅在店主电脑显示。");
  readShare();
  $("#shareBox").showModal();
}
function acceptOrderChange(id) {
  const line = cart.items.find(item => item.id === id);
  const dish = getDish(id);
  if (line && dish && !dish.sold) {
    Object.assign(line,snapshot(dish,line.qty));
    persist();
    redraw();
    notify("已接受菜单新价 " + price(dish.price) + " 元。");
  }
}
function routeHash() {
  const hash = location.hash.slice(1);
  return ["menu","owner","kitchen"].includes(hash) ? hash : "menu";
}
function refreshLayout() {
  dock();
  if (mode === "menu") renderMenu();
}
function startPolling() {
  setInterval(async () => {
    try {
      if (mode === "kitchen") await readBoard();
      else {
        await readMenu();
        if (cart.pending || cart.receipt) await refreshReceipt();
      }
    } catch {
      $("#offline").hidden = false;
    }
  }, 2500);
}
document.addEventListener("click", async event => {
  const button = event.target.closest("button,a");
  if (!button) return;
  if (button.matches("nav a")) {
    event.preventDefault();
    location.hash = button.hash;
    return;
  }
  if (button.id === "large") {
    const pressed = button.getAttribute("aria-pressed") === "true";
    button.setAttribute("aria-pressed", String(!pressed));
    document.documentElement.classList.toggle("large", !pressed);
    localStorage.setItem("taoxianju-large", String(!pressed));
    return;
  }
  if (button.id === "share") return openShare();
  if (button.id === "listen") return listen();
  if (button.id === "dismiss") {
    $("#answer").hidden = true;
    stopVoice();
    return;
  }
  if (button.closest("#filters") && button.dataset.group) {
    group = groups[Number(button.dataset.group)];
    renderMenu();
    return;
  }
  if (button.dataset.query) {
    $("#ask").value = button.dataset.query;
    answer(button.dataset.query);
    return;
  }
  if (button.dataset.plus) {
    updateCart("plus",Number(button.dataset.plus));
    if (event.detail === 0) button.blur();
    return;
  }
  if (button.dataset.minus) {
    updateCart("minus",Number(button.dataset.minus));
    return;
  }
  if (button.dataset.remove) {
    updateCart("remove",Number(button.dataset.remove));
    return;
  }
  if (button.dataset.accept) {
    acceptOrderChange(Number(button.dataset.accept));
    return;
  }
  if (button.dataset.mode) {
    if (!cart.pending && !sending) {
      cart.mode = button.dataset.mode;
      persist();
      renderTicket();
    }
    return;
  }
  if (button.dataset.clear) {
    cart = newCart();
    ticket = null;
    persist();
    redraw();
    return;
  }
  if (button.id === "submit") {
    await submitOrder();
    return;
  }
  if (button.dataset.next) {
    cart = newCart();
    ticket = null;
    persist();
    redraw();
    return;
  }
  if (button.dataset.edit) {
    editDish(getDish(Number(button.dataset.edit)), true);
    return;
  }
  if (button.dataset.toggle) {
    const dish = getDish(Number(button.dataset.toggle));
    if (dish) saveDish(versionedData({...dish,sold:!dish.sold}),true);
    return;
  }
  if (button.id === "new") {
    editDish(null,true);
    return;
  }
  if (button.dataset.order) {
    await advance(button);
  }
});
document.addEventListener("submit", async event => {
  if (event.target.id === "question") {
    event.preventDefault();
    answer($("#ask").value);
  }
  if (event.target.id === "editor") editSubmit(event);
});
document.addEventListener("change", event => {
  if (event.target.id === "addresses") setShare(Number(event.target.value));
});
window.addEventListener("hashchange", () => switchView(routeHash()));
window.addEventListener("resize", refreshLayout);
(async () => {
  const savedLarge = localStorage.getItem("taoxianju-large") === "true";
  document.documentElement.classList.toggle("large",savedLarge);
  $("#large").setAttribute("aria-pressed",String(savedLarge));
  try {
    await readMenu();
    $("#loading").hidden = true;
    $("#menu").hidden = false;
    $("#nav").hidden = !local;
    $("#share").hidden = !local;
    await switchView(routeHash());
    startPolling();
  } catch (error) {
    $("#loading").textContent = "菜单暂时无法打开，请刷新页面重试。";
    $("#offline").hidden = false;
  }
  if (cart.receipt || cart.pending) refreshReceipt().catch(() => {});
})();
