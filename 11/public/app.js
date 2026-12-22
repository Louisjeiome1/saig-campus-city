"use strict";

const $ = selector => document.querySelector(selector);
const board = $("#board");
const dialog = $("dialog");
const owner = "P00";
const examples = [
  "帮我带一份番茄鸡蛋饭，12:30 前送到东苑一栋，跑腿费 6 积分",
  "中午十二点半前带份牛肉面到图书馆，给五积分",
  "想吃一碗热干面，下午五点四十送到南苑五栋，跑腿费 8.5 元"
];
const names = {pending:"待主人确认",skip:"规则婉拒",pass:"已婉拒",rejected:"已谢绝",closed:"已结束"};
let model, draft, input = examples[0], busy = false;
const person = id => model.people.find(p => p.id === id);
const author = id => id === owner ? "小禾" : person(id)?.name || "本轮同学";
function escapeText(text) {
  const box = document.createElement("span");
  box.textContent = text;
  return box.innerHTML.replaceAll('"', "&quot;");
}
function button(action, label, cls = "", value = "") {
  return `<button type="button" data-do="${action}" data-val="${value}" class="${cls}">${label}</button>`;
}
async function request(action, data) {
  const response = await fetch("/api/" + action, {
    method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(data)
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}
async function sync(action = "state", data = {}) {
  const task = model?.task;
  model = await request(action, {actor:owner, id:task?.id, version:task?.version, ...data});
  draft = null;
  dialog.close();
  render();
}
function show(title, content) {
  $("#popTitle").textContent = title;
  $("#pop").innerHTML = content + '<p id="popError" role="alert" hidden></p>';
  dialog.showModal();
  dialog.scrollTop = 0;
}
function ticket(terms) {
  return `<div class="ticket"><span class="price">${terms.price} 积分</span>
    <strong>${escapeText(terms.meal)}</strong><p>${terms.due} 前 · ${terms.dest}门口</p></div>`;
}
function feeTime(terms) {
  return `<label>送达时间<input type="time" name="due" required value="${terms.due}"></label>
    <label>跑腿费（积分）<input type="number" name="price" min="0.01" max="50" step="0.01" required value="${terms.price}"></label>`;
}
function draftView() {
  if (!draft) {
    return `<div class="heading"><h2>小禾的带饭请求</h2><span>仅自己可见</span></div>
      <form id="compose"><label>给我的豚豚留言
      <textarea id="sentence" rows="2" required maxlength="160">${escapeText(input)}</textarea></label>
      <div class="actions"><button class="primary">整理任务卡</button></div></form>
      <div class="examples"><p>点一句试试</p>
      ${examples.slice(1).map((s,i)=>button("example",s,"",i+1)).join("")}</div>`;
  }
  return `<div class="heading"><h2>核对任务卡</h2><span>尚未发出</span></div>
    <p class="note">${escapeText(input)}</p>
    <form id="send">
    <div class="fields">
      <label>餐品与口味<input name="meal" required maxlength="32" placeholder="吃什么？" value="${escapeText(draft.meal)}"></label>
      <label>公共交接点<select name="dest" required><option value="">选择地点</option>
      ${model.points.map(p=>`<option value="${p}" ${p===draft.dest?"selected":""}>${p}门口</option>`).join("")}</select></label>
      ${feeTime(draft)}
    </div>
    <p class="notice">确认后，仅把这四项发给附近 3 位同学的豚豚。接单后还要你确认见面和费用。</p>
    <div class="actions">${button("edit","改原话")}<button class="primary">同意分享并询问</button></div></form>`;
}
function contactView(contact) {
  const p = person(contact.agent);
  return `<div class="peer"><span class="avatar">${p.name[0]}</span>
    <div><strong>${p.name} · ${p.mood}型</strong><small>${contact.metres} 米　${p.start}–${p.end}　${p.minimum} 分起</small></div>
    ${contact.status==="pending" ? button("review","由"+p.name+"答复","",p.id) : `<span class="tag">${names[contact.status]}</span>`}</div>`;
}
function nextAction(t) {
  const name = author(t.partner);
  if (t.phase === "asking") {
    const current = t.contacts.filter(c=>c.round===t.round);
    let more = "";
    if (!current.some(c=>c.status==="pending")) {
      more = t.contacts.length < model.people.length
        ? button("more","同意再问 3 人","primary")
        : "<span>已询问全部同学，可撤回后改时间。</span>";
    }
    return `<h3>第 ${t.round} 轮 · 接单人视角</h3>${current.map(contactView).join("")}
      <div class="actions">${button("cancel","撤回请求","danger")}${more}</div>`;
  }
  if (t.phase === "offered") {
    return `<h3>${name}愿意帮忙，请小禾核对新约定</h3>
      <p class="notice">原约定　${t.terms.due} 前，${t.terms.price} 积分<br>
      ${name}确认　${t.offer.due} 前，${t.offer.price} 积分。接单后在${t.offer.dest}门口见面。</p>
      <div class="actions">${button("reject","谢绝这次提议")}${button("accept","确认费用和见面","primary")}</div>`;
  }
  if (t.phase === "enroute") {
    return `<h3>${name}正在带饭</h3><p>请抵达约定地点后再通知小禾。</p>
      <div class="actions">${button("arrive",name+"确认已到达","primary")}</div>`;
  }
  if (t.phase === "arrived") {
    return `<h3>${name}已到，轮到小禾确认</h3><p>先核对餐品，再确认收到。</p>
      <div class="actions">${button("receive","确认收到，付 "+t.offer.price+" 积分","primary")}</div>`;
  }
  if (t.phase === "cancelled") return "<p>已撤回，本单没有积分支出。</p>";
  return `<h3>${t.phase==="done"?"互助完成，谢谢你们！":"交接完成，给彼此留个评价"}</h3>
    <p class="note">小禾已向${name}支付 ${t.paid} 虚拟积分。</p>
    ${[owner,t.partner].map(id=>{
      const label = author(id)+" 评价 "+(id===owner?name:"小禾");
      if (t.ratings[id]) return `<p class="ticket">${label}　${t.ratings[id]} 星</p>`;
      return `<form class="actions row" data-actor="${id}">
        <label>${label}<select name="stars" required><option value="">选择星级</option>
        ${[5,4,3,2,1].map(n=>`<option value="${n}">${n} 星</option>`).join("")}</select></label>
        <button class="primary">提交评价</button></form>`;
    }).join("")}`;
}
function render() {
  const t = model.task;
  $("#export").hidden = !t;
  board.innerHTML = !t ? draftView() :
    `<div class="heading"><h2>${model.phases[t.phase]}</h2>${button("refresh","刷新进度")}</div>
      ${ticket(t.offer || t.terms)}${nextAction(t)}`;
  if (!t) {
    $("#thread").innerHTML = `<div class="msg"><small>我的豚豚</small><p>${draft ?
      "我把能看懂的内容填好了。请检查餐品和时间，缺的地方你来补。" :
      "我会先问附近同学的豚豚。你点头前，留言只在这儿。"
    }</p></div><ol><li>确认任务卡后，问附近 3 个豚豚</li><li>各自检查空闲时间和跑腿费</li>
    <li>两边主人同意见面与费用</li><li>当面收餐，记积分、互相评价</li></ol>`;
    return;
  }
  $("#thread").innerHTML = t.events.slice().reverse().map(e=>
    `<article class="msg ${e.from===owner?"mine":""}">
    <small><span>${author(e.from)}的豚豚　给${author(e.to)}</span><time>${e.at.slice(11,19)}</time></small>
    <p>${escapeText(e.text)}</p></article>`).join("");
  $("#thread").scrollTop = 0;
}
async function act(action, value) {
  const t = model.task;
  switch(action) {
    case "example": $("#sentence").value = examples[value]; $("#sentence").focus(); break;
    case "edit": draft = null; render(); break;
    case "new": input=examples[0]; await sync("state",{id:null,new:true}); break;
    case "refresh": await sync(); break;
    case "close": dialog.close(); break;
    case "people": show("24 位虚拟同学",model.people.map(p=>
      `<div class="peer"><span class="avatar">${p.name[0]}</span><div><strong>${p.name} · ${p.mood}型</strong>
      <small>${p.block}　${p.start}–${p.end}　${p.minimum} 积分起</small></div></div>`).join("")); break;
    case "history": show("我的订单",model.history.map(h=>
      `<div class="peer"><div><strong>${escapeText(h.meal)}</strong><small>${h.id.slice(0,8)} · ${h.phase}</small></div>
      ${button("open","查看","",h.id)}</div>`).join("") || "还没有发出的任务。"); break;
    case "open": await sync("state",{id:value}); break;
    case "review": {
      const p = person(value);
      show("由"+p.name+"决定是否接单",`${ticket(t.terms)}
        <p>${p.name}同学，愿意到${t.terms.dest}门口和小禾交接吗？可以提前到，也可以商量跑腿费。</p>
        <form id="offer" data-actor="${p.id}"><div class="fields">${feeTime(t.terms)}</div>
        <div class="actions">${button("pass","这次不方便","",p.id)}<button class="primary">同意见面并提议</button></div></form>`);
      break;
    }
    case "cancel": show("撤回这份请求？",`<p>将结束本轮询问，保留协商记录。</p><div class="actions">${button("withdraw","确认撤回","danger")}</div>`); break;
    case "withdraw": await sync("cancel",{confirm:true}); break;
    case "pass": await sync("pass",{actor:value}); break;
    case "accept": await sync("accept",{confirm:true,terms:t.offer}); break;
    case "arrive": await sync("arrive",{actor:t.partner,confirm:true}); break;
    case "receive": case "more": case "reject": await sync(action,{confirm:true}); break;
    case "export": {
      const file = new Blob([JSON.stringify(t.events,null,2)],{type:"application/json"});
      const link = document.createElement("a");
      link.href = URL.createObjectURL(file);
      link.download = "fin-"+t.id+".json";
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),1000);
      break;
    }
  }
}
async function safely(job) {
  if (busy) return;
  busy = true;
  $("#error").hidden = true;
  try { await job(); }
  catch (error) {
    const box = dialog.open ? $("#popError") : $("#error");
    box.textContent = error.message;
    box.className = "notice";
    box.hidden = false;
    box.scrollIntoView({block:"nearest"});
  } finally { busy = false; }
}
document.addEventListener("click",event=>{
  const control = event.target.closest("[data-do]");
  if (control) safely(()=>act(control.dataset.do,control.dataset.val));
});
document.addEventListener("submit",event=>{
  event.preventDefault();
  const form = event.target;
  const values = Object.fromEntries(new FormData(form));
  safely(async()=>{
    if (form.id==="compose") {
      input = $("#sentence").value;
      draft = await request("parse",{text:input});
      render();
    } else if (form.id==="send") {
      await sync("send",{id:model.nonce,terms:values,confirm:true});
    } else if (form.id==="offer") {
      await sync("offer",{actor:form.dataset.actor,terms:{...model.task.terms,...values},confirm:true});
    } else {
      await sync("rate",{actor:form.dataset.actor,stars:Number(values.stars)});
    }
  });
});
safely(()=>sync());
