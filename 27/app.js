"use strict";

const $ = selector => document.querySelector(selector);
const html = value => String(value ?? "").replace(/[&<>"']/g, s => ({"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"}[s]));
const storageKey = "saig27.project." + location.pathname;
const titles = {lines:"报价明细", points:"点位清单", prices:"物料价目表"};
const undoStack = [];
let project = Quote.sample(), tab = "lines", result, pending, hideToast;
try {
  const saved = localStorage.getItem(storageKey);
  if (saved) project = Quote.validateProject(JSON.parse(saved));
  $("#save").textContent = saved ? "已恢复本机草稿" : "示例项目 · 可直接编辑";
} catch {
  $("#save").textContent = "无法读取本机草稿，请导出项目留存";
}

function notify(message) {
  $("#toast").textContent = message;
  $("#toast").hidden = false;
  clearTimeout(hideToast);
  hideToast = setTimeout(() => { $("#toast").hidden = true; }, 3200);
}

function snapshot() {
  const json = JSON.stringify(project);
  if (json !== undoStack.at(-1)) undoStack.push(json);
  if (undoStack.length > 40) undoStack.shift();
}

function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(project));
    $("#save").textContent = "已保存至本机 " + new Date().toLocaleTimeString("zh-CN", {hour12:false});
  } catch {
    $("#save").textContent = "本机存储不可用，请导出项目留存";
  }
}

function change(callback) {
  snapshot();
  callback();
  save();
  render();
}

function button(act, title, cls = "") {
  return `<button class="${cls}" data-act="${act}">${title}</button>`;
}

function field(row, name, label, text = false) {
  return `<input class="${text ? "text" : ""}" data-field="${name}" value="${html(row[name])}"
    aria-label="${html(label)}" maxlength="${text ? 48 : 14}" ${text ? "" : 'inputmode="decimal"'}>`;
}

function select(name, current, label, options) {
  return `<span class="select"><select data-field="${name}" aria-label="${html(label)}">${options.map(([id, text]) =>
    `<option value="${html(id)}" ${id === current ? "selected" : ""}>${html(text)}</option>`).join("")}</select></span>`;
}

function rowMarkup(row, i) {
  const prefix = `第${i+1}行`;
  const remove = `<td><button class="icon" title="删除这一行" aria-label="删除${prefix}" data-act="remove">
    <i class="glyph">&#xE74D;</i></button></td>`;
  const cell = (name, label, isText) => "<td>" + field(row,name,prefix + label,isText) + "</td>";
  let columns;
  if (tab === "prices") {
    columns = `<td>${html(row.id)}</td>${cell("name","物料名称",true)}
      <td>${select("unit", row.unit, prefix + "计费单位", Quote.units.map(u => [u,u]))}</td>
      ${cell("price","基准单价")}<td>${project.points.filter(p => p.material === row.id).length} 个点位</td>`;
  } else {
    const material = project.prices.find(m => m.id === row.material);
    const options = project.prices.map(m => [m.id, m.name]);
    if (!material) options.unshift([row.material, "请选择"]);
    const code = field(row,"code",prefix + "点位编号",true);
    const where = tab === "points" ? `<td>${code}</td>${cell("name","点位名称",true)}` :
      `<td>${code}<span class="where"></span></td>`;
    const dimensions = Quote.areaBased(material) ? cell("width","宽度") + cell("height","高度") :
      '<td><span class="dim">—</span></td>'.repeat(2);
    columns = where + `<td>${select("material",row.material,prefix + "物料",options)}</td>
      ${dimensions}${cell("qty","数量")}`;
    if (tab === "lines") {
      columns += `<td class="num measure"></td>${cell("price","单价")}<td class="num amount"></td>`;
    } else {
      columns += `<td>${html(material?.unit)}</td>`;
    }
  }
  return `<tr data-index="${i}">${columns}${remove}</tr>`;
}

function render() {
  $("#title").textContent = project.title || "填写项目名称";
  $("#number").textContent = "报价编号　" + project.number;
  document.querySelectorAll("[data-tab]").forEach(el => {
    if (el.dataset.tab === tab) el.setAttribute("aria-current","page");
    else el.removeAttribute("aria-current");
  });
  const rows = project[tab];
  $("#sheetTitle").innerHTML = titles[tab] + `<small>${rows.length} 项</small>`;
  const add = {lines:"添加报价", points:"添加点位", prices:"添加物料"};
  $("#actions").innerHTML = (tab === "points" ? button("generate","按清单生成报价") : "") +
    (tab === "prices" ? `<label>基准税率 <span class="percent"><input data-field="baseTax" aria-label="基准税率" maxlength="6" inputmode="decimal" value="${html(project.baseTax)}">%</span></label>` : "") +
    button("add","＋ " + add[tab], "add");
  const layouts = {
    lines: [["点位",15],["物料",15],["宽/m",7.7,1],["高/m",7.7,1],["数量",7.4,1],["计费量",12.5,1],["单价/元",11.5,1],["小计/元",12.8,1],["",5]],
    points: [["编号",12],["点位名称",22],["标准物料",21],["宽/m",10,1],["高/m",10,1],["数量",10,1],["单位",9],["",6]],
    prices: [["物料编号",16],["物料名称",27],["计费单位",15],["基准单价/元",19,1],["使用范围",17],["",6]]
  };
  const layout = layouts[tab];
  const columns = layout.map(([,w]) => `<col width="${w}%">`).join("");
  const labels = layout.map(([label,,num]) => `<th class="${num ? "num" : ""}">${label}</th>`).join("");
  const empty = tab === "lines" && project.points.length ? button("generate","从点位清单生成报价","primary") : button("toPoints","前往添加点位","primary");
  $("#grid").innerHTML = rows.length ? `<table aria-label="${titles[tab]}"><colgroup>${columns}</colgroup>
    <thead><tr>${labels}</tr></thead><tbody>${rows.map(rowMarkup).join("")}</tbody></table>` :
    `<div class="empty">从点位清单开始，填写现场需要的物料。<br>${empty}</div>`;
  for (const name of ["tax", "originalTotal", "originalUpper"]) $("#" + name).value = project[name];
  update();
}

function update() {
  result = Quote.calculate(project);
  $("#undo").disabled = !undoStack.length;
  if (tab === "lines") {
    document.querySelectorAll("#grid tr[data-index]").forEach((tr,i) => {
      const entry = result.entries[i];
      tr.querySelector(".where").textContent = entry.point?.name || "待匹配";
      const quantity = entry.byArea ? Quote.area(entry.size) : (entry.qty ?? "—");
      tr.querySelector(".measure").innerHTML = `${quantity}<span class="unit">${html(entry.material?.unit)}</span>`;
      tr.querySelector(".amount").textContent = Quote.money(entry.amount);
      tr.querySelectorAll("td").forEach(td => {
        td.title = td.querySelector("input,select")?.value || td.textContent;
      });
    });
  }
  const {issues, net, gross, tax, capital, totalArea} = result;
  const value = cents => cents == null ? "待补全" : "¥ " + Quote.money(cents);
  $("#gross").textContent = Quote.money(gross);
  $("#gross").classList.toggle("long", Quote.money(gross).length > 11);
  $("#net").textContent = value(net);
  $("#taxValue").textContent = value(tax);
  $("#capital").textContent = gross == null ? "请补全有效的报价明细" : "人民币" + capital;
  const comparing = project.originalTotal.trim() || project.originalUpper.trim();
  const mismatch = issues.some(x => x.field.startsWith("original"));
  $("#reviewState").textContent = !comparing ? "粘贴核对" : gross == null ? "待计算" : mismatch ? "有差异" : "一致";
  $("#foot").innerHTML = {
    lines: `<span>按面积计费共 <b>${Quote.area(totalArea)} ㎡</b></span><span>未税小计　<b>${value(net)}</b></span>`,
    points:"<span>每个编号对应一个物料点位。修改标准后，可重新生成报价或逐条修正。</span>",
    prices:"<span>基准价按未税单价录入。仅平方米按宽 × 高计费，其余按数量计费。</span>"
  }[tab];
  $(".grid").querySelectorAll(".flagged").forEach(tr => tr.classList.remove("flagged"));
  document.querySelectorAll(".invalid").forEach(el => el.classList.remove("invalid"));
  $("#status").className = issues.length ? "warn" : "";
  $("#status").textContent = issues.length ? issues.length + " 处待核对" : "全部通过";
  $("#checks").innerHTML = issues.length ? issues.map((issue,i) => {
    const target = issueField(issue);
    target?.classList.add("invalid");
    target?.closest("tr")?.classList.add("flagged");
    const fix = issue.fix == null ? "" : button("fix", issue.table === "missing" ? "补入" : "修正");
    return `<div class="issue" data-issue="${i}">${button("locate",html(issue.text))}${fix}</div>`;
  }).join("") : [
    "已覆盖全部 " + project.points.length + " 个点位", "物料、尺寸与数量相符",
    "单价与税率符合基准", comparing ? "原单输入金额与合计相符" : "已按含税合计生成大写"
  ].map(x => `<div class="check"><i>✓</i>${x}</div>`).join("");
}

function issueField(issue) {
  if (issue.table === "project") return $("#" + issue.field);
  if (issue.table !== tab) return null;
  const selector = issue.index == null ? "#actions" : `tr[data-index="${issue.index}"]`;
  return $(selector + ` [data-field="${issue.field}"]`);
}

function handleIssue(issue, fix) {
  if (fix) {
    if (issue.table === "missing" && project.lines.length >= 500) return notify("报价已达 500 行，请先移除多余行。");
    change(() => {
      if (issue.table === "missing") {
        project.lines.splice(issue.index,0,Quote.rowFrom(project.points[issue.index],project.prices));
      } else if (issue.table === "project") project[issue.field] = issue.fix;
      else project[issue.table][issue.index][issue.field] = issue.fix;
    });
    return;
  }
  if (issue.table === "project") {
    if (["title","number"].includes(issue.field)) return rename();
    if (issue.field.startsWith("original")) $("#review").open = true;
  } else {
    tab = issue.table === "missing" ? "points" : issue.table;
    render();
  }
  const target = issue.table === "missing" ? $(`tr[data-index="${issue.index}"] input`) : issueField(issue);
  (target || $('[data-act="add"]')).focus();
}

let editTarget;
document.addEventListener("focusin", () => { editTarget = null; });
document.addEventListener("input", event => {
  const target = event.target, name = target.dataset.field;
  if (!name) return;
  if (editTarget !== target) snapshot();
  editTarget = target;
  const tr = target.closest("tr");
  const row = tr ? project[tab][Number(tr.dataset.index)] : project;
  row[name] = target.value;
  if (name === "material" && tab === "lines") {
    row.price = project.prices.find(m => m.id === row.material)?.price || "";
  }
  save();
  if (target.tagName === "SELECT") render();
  else update();
});

function modal(title, content, callback) {
  $("#dialogTitle").textContent = title;
  $("#dialogContent").innerHTML = content;
  pending = callback;
  if (!$("#dialog").open) $("#dialog").showModal();
}

function confirmAction(title, text, label, callback) {
  modal(title, `<p>${html(text)}</p><div class="buttons">${button("close","取消")}${button("confirm",label,"primary")}</div>`,callback);
}

function choice(act, name, description) {
  return button(act, `<strong>${name}</strong><small>${description}</small>`,"choice");
}

function rename() {
  modal("项目信息", `<label>项目名称<input id="newTitle" maxlength="60" value="${html(project.title)}"></label>
    <label>报价编号<input id="newNumber" maxlength="40" value="${html(project.number)}"></label>
    <div class="buttons">${button("confirm","保存","primary")}</div>`, () => change(() => {
      project.title = $("#newTitle").value.trim();
      project.number = $("#newNumber").value.trim();
    }));
}

function replaceProject(next, title) {
  confirmAction(title, "当前草稿将被替换，可用「撤销」返回。需要长期保留时请先导出项目文件。", "载入项目", () => {
    tab = "lines";
    change(() => { project = next; });
    $("#review").open = !!(next.originalUpper || next.originalTotal);
  });
}

function add() {
  if (project[tab].length >= 500) return notify("每张表最多 500 行");
  const first = project.prices[0];
  const unused = project.points.find(p => !project.lines.some(r => Quote.key(r.code) === Quote.key(p.code)));
  if (tab === "lines" && !project.points.length) tab = "points";
  change(() => {
    let n = 1;
    if (tab === "prices") {
      while (project.prices.some(r => r.id === "M" + n)) n++;
      project.prices.push({id:"M" + n, name:"新物料", unit:"㎡", price:"0.00"});
    } else if (tab === "points") {
      while (project.points.some(p => Quote.key(p.code) === "P" + n)) n++;
      project.points.push({code:"P" + n,name:"新点位",width:"1",height:"1",qty:"1",material:first.id});
    } else {
      const point = unused || {code:"",width:"1",height:"1",qty:"1",material:first.id};
      project.lines.push(Quote.rowFrom(point,project.prices));
    }
  });
  const input = $("#grid tr:last-child input");
  input.focus();
  input.select();
}

function removeRow(index) {
  if (tab === "prices") {
    const id = project.prices[index].id;
    if (project.prices.length === 1 || [...project.points,...project.lines].some(row => row.material === id)) {
      return notify("请保留至少一种物料，并先替换清单和报价中使用的物料。");
    }
  }
  change(() => project[tab].splice(index,1));
}

function download(text,extension,type) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([text],{type}));
  link.download = project.number.replace(/[\\/:*?"<>|]/g,"_") + "-物料报价." + extension;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href),1500);
}

function outputRows() {
  return [["编号","点位","物料","宽/m","高/m","数量","计费量","单位","单价/元","小计/元"], ...project.lines.map((r,i) => {
    const e = result.entries[i];
    return [r.code, e.point?.name || "待匹配", e.material?.name, e.byArea ? r.width : "", e.byArea ? r.height : "",
      r.qty,e.byArea ? Quote.area(e.size) : r.qty,e.material?.unit,r.price,Quote.money(e.amount,false)];
  })];
}

function csv() {
  const rows = [[project.title, project.number], ...outputRows(),["未税合计",Quote.money(result.net,false)],
    ["税率",project.tax+"%"],["税额",Quote.money(result.tax,false)],["含税合计",Quote.money(result.gross,false)],
    ["人民币大写",result.capital],["核查", result.issues.length ? "待核对" : "全部通过"],
    ...result.issues.map(issue => ["待核对",issue.text])];
  function cell(value) {
    const text = String(value ?? "").replace(/"/g,'""');
    return '"' + (/^\s*[=+@-]/.test(text) ? "'" : "") + text + '"';
  }
  download("\uFEFF" + rows.map(r => r.map(cell).join(",")).join("\r\n"),"csv","text/csv;charset=utf-8");
}

window.addEventListener("beforeprint", () => {
  const rows = outputRows().map((row,i) => {
    const tag = i ? "td" : "th";
    return "<tr>" + row.map(cell => `<${tag}>${html(cell)}</${tag}>`).join("") + "</tr>";
  });
  $("#print").innerHTML = `<p class="print-head"><span>量尺　/　物料报价单</span><span>${html(project.number)}</span></p>
    <h1>${html(project.title)}</h1><p>共 ${project.lines.length} 项　　按面积计费 ${Quote.area(result.totalArea)} ㎡　　 金额单位　元</p>
    <table><thead>${rows.shift()}</thead><tbody>${rows.join("")}</tbody></table>
    <div class="print-summary"><p>未税合计 ¥${Quote.money(result.net)}　　税率 ${html(project.tax)}%　　税额 ¥${Quote.money(result.tax)}</p>
    <h2>含税合计　¥${Quote.money(result.gross)}</h2><p>人民币${result.capital}</p></div>
    <p class="warnings">${result.issues.map(i => "待核对　" + html(i.text)).join("<br>")}</p>
    <p class="sign">报价人 __________________　　　　确认人 __________________</p>`;
});

$("#file").addEventListener("change", async event => {
  const file = event.target.files[0];
  if (!file) return;
  event.target.value = "";
  try {
    if (file.size > 2000000) throw Error("文件大于 2 MB");
    const data = Quote.validateProject(JSON.parse(await file.text()));
    replaceProject(data,"导入项目文件");
  } catch {
    $("#dialog").close();
    notify("导入失败，请选用本工具的有效项目 JSON 文件（2 MB 内）。");
  }
});

function act(name, control) {
  switch (name) {
    case "close": $("#dialog").close(); break;
    case "confirm": $("#dialog").close(); pending(); break;
    case "rename": rename(); break;
    case "undo":
      if (undoStack.length) {
        project = JSON.parse(undoStack.pop());
        save();
        render();
      }
      break;
    case "toPoints": tab = "points"; render(); add(); break;
    case "add": add(); break;
    case "remove": removeRow(Number(control.closest("tr").dataset.index)); break;
    case "generate":
      if (!project.points.length) return notify("请先添加点位");
      confirmAction("按标准生成报价","将按当前点位、基准单价和税率替换报价明细，保留原单核对值。","生成报价",() => {
        tab = "lines";
        change(() => {
          project.lines = project.points.map(p => Quote.rowFrom(p,project.prices));
          project.tax = project.baseTax;
        });
      });
      break;
    case "templates":
      modal("项目模板",
        choice("sample","江岸创意市集","8 个点位、7 种物料，含面积与按件计价样例") +
        choice("blank","空白项目","保留示例价目表，从第一条点位开始填写") +
        choice("errors","错漏核查练习","对比含 5 处错漏的报价与标准清单") +
        choice("import","打开本机项目","载入本工具导出的 JSON 项目文件"));
      break;
    case "blank": case "sample": case "errors":
      replaceProject(Quote.sample(name), {blank:"新建空白项目",sample:"载入市集样例",errors:"载入 5 处错漏样例"}[name]);
      break;
    case "import": $("#file").click(); break;
    case "export":
      modal("导出报价", `<p>${result.issues.length ? "有待核对项，导出时将附上差异。" : "已通过自动核查。"}</p>` +
        choice("print","打印 / 另存 PDF","适合交给客户的报价明细与签字栏") +
        choice("csv","下载报价表 CSV","用 Excel 打开明细、税额、大小写与核查结果") +
        choice("json","保存项目 JSON","包含报价、点位与价目表，可再次导入编辑"));
      break;
    case "print": $("#dialog").close(); window.print(); break;
    case "csv": $("#dialog").close(); csv(); break;
    case "json": $("#dialog").close(); download(JSON.stringify(project,null,2),"json","application/json"); break;
    case "fix": case "locate": handleIssue(result.issues[Number(control.parentElement.dataset.issue)],name === "fix"); break;
    case "rules":
      modal("核算规则", `<p>以点位编号匹配清单。一个编号对应一个物料。项目的价目表和基准税率均可修改。</p>
        <p>平方米按宽 × 高 × 数量计价，长宽输入米，最多三位小数。其他单位按整数数量计价。</p>
        <p>未税单价最多两位小数。每行小计四舍五入到分，再汇总。税额按未税合计 × 税率四舍五入到分。含税合计为未税合计加税额。</p>
        <p>大写按含税合计生成，可粘贴原单核对。支持人民币前缀、圆和元、整和正。核对值仅用于比对。</p>
        <p>示例为虚构报价。点位、单价及税率按项目约定录入。修改自动保存在当前浏览器。</p>`);
      break;
  }
}
document.addEventListener("click", event => {
  const button = event.target.closest("button");
  if (!button) return;
  if (button.dataset.tab) {
    tab = button.dataset.tab;
    render();
  } else act(button.dataset.act, button);
});

function blueprint() {
  const ctx = $("#blueprint").getContext("2d");
  ctx.scale(2,2);
  function line(...points) {
    ctx.beginPath();
    for (const [x,y,z] of points) ctx.lineTo(151 + (x-y)*.86, 98+(x+y)*.39-z);
    ctx.stroke();
  }
  ctx.lineWidth = .7;
  ctx.strokeStyle = "rgba(186,222,255,.35)";
  for(let i=-120;i<=120;i+=16) {
    line([i,-120,0],[i,120,0]);
    line([-120,i,0],[120,i,0]);
  }
  ctx.strokeStyle = "rgba(217,241,255,.85)";
  function box(x,y,z,w,d,h) {
    for (const top of [z,z+h]) line([x,y,top],[x+w,y,top],[x+w,y+d,top],[x,y+d,top],[x,y,top]);
    for (const a of [x,x+w]) for (const b of [y,y+d]) line([a,b,z],[a,b,z+h]);
  }
  box(-50,-31,0,106,63,6);
  box(-48,-28,6,102,5,62);
  box(-44,-21,6,9,48,53);
  box(44,-21,6,9,48,53);
  box(-44,19,59,97,8,8);
  box(-15,-4,6,37,13,15);
  line([-48,-29,76],[54,-29,76]);
  line([64,-28,6],[64,-28,68]);
}
blueprint();
render();
