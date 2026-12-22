"use strict";

const Escrow = (() => {
  const initial = [30000, 0, 5000];
  const labels = {
    waiting:"待接单", delivering:"配送中", delivered:"待确认",
    disputed:"人工处理中", paid:"已放款", refunded:"已退回"
  };
  const actions = {
    freeze:  {from:[], to:"waiting", role:"小禾", name:"下单冻结", delta:[-1, 1, 0]},
    accept:  {from:["waiting"], to:"delivering", role:"阿澈", name:"接单", delta:[0, 0, 0]},
    deliver: {from:["delivering"], to:"delivered", role:"阿澈", name:"标记送达", delta:[0, 0, 0]},
    confirm: {from:["delivered"], to:"paid", role:"小禾", name:"确认收货放款", delta:[0, -1, 1]},
    expire:  {from:["waiting"], to:"refunded", role:"系统", name:"超时退回", delta:[1, -1, 0]},
    dispute: {from:["delivering","delivered"], to:"disputed", role:"小禾", name:"提交争议", delta:[0, 0, 0]},
    release: {from:["disputed"], to:"paid", role:"值班员", name:"人工放款", delta:[0, -1, 1]},
    refund:  {from:["disputed"], to:"refunded", role:"值班员", name:"人工退回", delta:[1, -1, 0]}
  };
  const templates = [
    {label:"带饭", title:"一食堂带一份热干面", fee:"8.50", icon:"meal"},
    {label:"取件", title:"帮忙取一件小包裹", fee:"5.00", icon:"parcel"},
    {label:"还书", title:"把借阅图书送回图书馆", fee:"3.50", icon:"book"}
  ];
  const windows = [10,30,180,900,1800];

  function units(value) {
    const text = String(value).trim();
    if (!/^\d{1,5}(\.\d{1,2})?$/.test(text)) return null;
    const [integer, fraction = ""] = text.split(".");
    const cents = Number(integer + fraction.padEnd(2,"0"));
    return cents > 0 ? cents : null;
  }

  function fmt(value) {
    return (value / 100).toFixed(2);
  }

  function dateKey(time) {
    const d = new Date(time);
    return [d.getFullYear(), d.getMonth()+1, d.getDate()].join("-");
  }

  function spent(book, now) {
    const today = dateKey(now);
    return book.orders.reduce((sum,o) => dateKey(o.created) === today ? sum + o.fee : sum, 0);
  }

  function allowance(book, fee, now) {
    if (!Number.isSafeInteger(fee) || fee <= 0) return "请输入大于零的积分，最多两位小数。";
    if (fee > book.single) return "超过单笔上限 " + fmt(book.single) + " 积分。";
    if (spent(book,now) + fee > book.daily) return "超过每日上限，今日剩余 " + fmt(Math.max(0,book.daily - spent(book,now))) + " 积分。";
    if (fee > book.balances[0]) return "小禾的可用积分不足。";
    return "";
  }

  function record(book, order, action, at, note = "") {
    const rule = actions[action];
    const delta = rule.delta.map(sign => sign * order.fee);
    const after = book.balances.map((value,i) => value + delta[i]);
    if (after.some(value => value < 0)) throw Error("余额异常，操作已中止。");
    const entry = {id:book.entries.length+1, order:order.id, action, at, note, delta, after};
    order.state = rule.to;
    book.balances = after;
    book.entries.push(entry);
  }

  function expire(book, now) {
    let count = 0;
    for (const order of book.orders) {
      if (order.state === "waiting" && order.deadline <= now) {
        record(book, order, "expire", now, "接单时限已到，原路退回");
        count++;
      }
    }
    return count;
  }

  function place(book, command, now) {
    const title = String(command.title || "").trim();
    const fee = units(command.fee);
    if (!title || title.length > 48) throw Error("请填写 1 至 48 字的互助内容。");
    if (!windows.includes(command.seconds)) throw Error("请选择有效的接单时限。");
    const error = allowance(book,fee,now);
    if (error) throw Error(error);
    const order = {
      id:book.orders.length+1, title, fee, created:now, deadline:now+command.seconds*1000,
      single:book.single, daily:book.daily, sample:!!command.sample
    };
    book.orders.push(order);
    record(book,order,"freeze",now);
    return order.id;
  }

  function apply(book, command, now) {
    const {action} = command;
    if (action === "limits") {
      const single = units(command.single), daily = units(command.daily);
      if (!single || single>5000) throw Error("单笔上限可设为 0.01 至 50.00 积分。");
      if (!daily || daily>9999999) throw Error("每日上限可设为 0.01 至 99999.99 积分。");
      book.single = single;
      book.daily = daily;
      return;
    }
    if (action === "freeze") return place(book,command,now);
    const order = book.orders.find(item => item.id === command.id);
    const rule = actions[action];
    if (!order || !rule || action === "expire" || !rule.from.includes(order.state)) {
      throw Error("订单状态已更新，请核对当前进度。");
    }
    if (order.state === "waiting" && now >= order.deadline) throw Error("接单已超时。");
    const note = (command.note || "").trim();
    if (["dispute","release","refund"].includes(action) && (!note || note.length > 120)) {
      throw Error("请填写处理说明，限 120 字。");
    }
    record(book,order,action,now,note);
    return order.id;
  }

  function audit(book) {
    const live = new Map();
    const orders = new Map(book.orders.map(o => [o.id,o]));
    let balances = [...initial];
    const fail = error => ({ok:false,error});
    if (orders.size !== book.orders.length) return fail("单号重复");
    for (const [index,entry] of book.entries.entries()) {
      const order = orders.get(entry.order), rule = actions[entry.action];
      if (!order || !rule || entry.id !== index+1 || !Number.isSafeInteger(order.fee) || order.fee<=0 || order.fee>5000) return fail("流水基础信息异常");
      const prior = live.get(order.id);
      const valid = entry.action === "freeze" ? !prior : rule.from.includes(prior);
      if (!valid) return fail("状态迁移异常");
      if (entry.action === "expire" && entry.at < order.deadline) return fail("提前退回");
      if (entry.action === "accept" && entry.at >= order.deadline) return fail("超时接单");
      for (let i=0;i<3;i++) {
        const expected = rule.delta[i] * order.fee;
        balances[i] += expected;
        if (entry.delta[i] !== expected || entry.after[i] !== balances[i] || balances[i]<0) return fail("流水与余额不匹配");
      }
      live.set(order.id,rule.to);
    }
    if (book.orders.some(o => live.get(o.id)!==o.state)) return fail("订单终态不匹配");
    if (balances.some((value,i) => value !== book.balances[i])) return fail("账户余额不匹配");
    const held = book.orders.filter(o => !["paid","refunded"].includes(o.state)).reduce((sum,o) => sum+o.fee,0);
    const total = balances.reduce((sum,value) => sum+value,0);
    if (held !== balances[1] || total !== initial.reduce((a,b)=>a+b,0)) return fail("冻结额或积分总数异常");
    return {ok:true, total, held, checked:book.entries.length};
  }

  function create(now, samples = true) {
    const book = {single:5000, daily:12000, balances:[...initial], entries:[], orders:[], version:0};
    if (samples) {
      const start = new Date(now);
      start.setDate(start.getDate()-1);
      start.setHours(12,0,0,0);
      let time = start.getTime();
      const add = (title,fee) => place(book,{title,fee,seconds:180,sample:true},time);
      const step = (id,action,offset,note) => apply(book,{action,id,note},time+offset*1000);
      const first = add("帮忙带一份午餐","8.50");
      step(first,"accept",30);
      step(first,"deliver",540);
      step(first,"confirm",570);
      time+=3600000;
      add("顺路捎一本笔记本","4.00");
      expire(book,time+180000);
      time+=3600000;
      const third = add("帮忙取一份社团物料","6.00");
      step(third,"accept",40);
      step(third,"deliver",720);
      step(third,"dispute",755,"收件架上缺少一袋物料，请值班员核对交接记录。");
    }
    return book;
  }
  return {initial,labels,actions,templates,windows,units,fmt,spent,allowance,expire,apply,audit,create};
})();
if (typeof module !== "undefined") module.exports = Escrow;
