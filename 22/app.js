"use strict";

const patterns = [
  {id:"jiang-an-echo", name:"江面回声", description:"水纹、回声与沿江风向", palette:["#214957","#D9A35F","#F5ECDD"], geometry:"waves"},
  {id:"wharf-mark", name:"码头印记", description:"节拍、铆点与手作秩序", palette:["#9A473B","#E1B66B","#F2E4D0"], geometry:"blocks"},
  {id:"paper-lantern", name:"纸灯影", description:"灯影、光束与夜行方向", palette:["#7C4D5A","#D39A52","#F4EBD8"], geometry:"lanterns"}
];

const carriers = [
  {id:"postcard", name:"明信片", size:"148 × 100 mm", ratio:1.48},
  {id:"tote", name:"帆布袋", size:"220 × 260 mm", ratio:.846},
  {id:"magnet", name:"冰箱贴", size:"90 × 70 mm", ratio:1.286}
];

const state = {
  pattern:patterns[0],
  carrier:carriers[0],
  title:"江岸老街",
  subtitle:"沿江而生 · 把记忆带回家",
  background:"#F5ECDD"
};

const $ = selector => document.querySelector(selector);
const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({
  "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
}[char]));

function svgShell(inner) {
  const width = 600;
  const height = Math.round(width / state.carrier.ratio);
  return "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 " + width + " " + height + "\" role=\"img\" aria-label=\"" +
    escapeHtml(state.pattern.name) + " · " + escapeHtml(state.carrier.name) + "\">" +
    "<title>" + escapeHtml(state.title) + " · " + escapeHtml(state.pattern.name) + "</title>" +
    "<metadata data-ai-assisted=\"true\">AI 辅助生成 · 矢量重绘。自有原创几何元素，无外部图片素材，不描摹历史建筑。</metadata>" +
    "<rect width=\"" + width + "\" height=\"" + height + "\" fill=\"" + state.background + "\"/>" +
    inner +
    "<g fill=\"" + state.pattern.palette[0] + "\" opacity=\".72\" font-family=\"Arial, sans-serif\">" +
      "<text x=\"36\" y=\"54\" font-size=\"20\" letter-spacing=\"2\">" + escapeHtml(state.title) + "</text>" +
      "<text x=\"36\" y=\"78\" font-size=\"10\" letter-spacing=\"1.6\" opacity=\".74\">" + escapeHtml(state.subtitle) + "</text>" +
    "</g>" +
    "<g transform=\"translate(" + (width - 182) + ", " + (height - 31) + ")\" fill=\"" + state.pattern.palette[0] + "\" opacity=\".7\" font-family=\"Arial, sans-serif\">" +
      "<text font-size=\"8\" letter-spacing=\"1.2\">AI ASSISTED · VECTOR REDRAW</text>" +
    "</g></svg>";
}

function patternInner(geometry, width, height) {
  const ink = state.pattern.palette[0];
  const accent = state.pattern.palette[1];
  const paper = state.pattern.palette[2];
  if (geometry === "waves") {
    return "<g fill=\"none\" stroke=\"" + ink + "\" stroke-width=\"3.2\" stroke-linecap=\"round\" opacity=\".93\">" +
      "<path d=\"M-20 " + height * .42 + " C 80 " + height * .14 + ", 120 " + height * .73 + ", 235 " + height * .45 + " S 410 " + height * .16 + ", 640 " + height * .45 + "\"/>" +
      "<path d=\"M-20 " + height * .53 + " C 85 " + height * .25 + ", 142 " + height * .84 + ", 252 " + height * .56 + " S 420 " + height * .28 + ", 640 " + height * .56 + "\"/>" +
      "<path d=\"M-20 " + height * .64 + " C 92 " + height * .37 + ", 160 " + height * .95 + ", 267 " + height * .67 + " S 430 " + height * .39 + ", 640 " + height * .67 + "\"/>" +
      "</g><g fill=\"" + accent + "\"><circle cx=\"110\" cy=\"" + height * .38 + "\" r=\"11\"/><circle cx=\"290\" cy=\"" + height * .68 + "\" r=\"6\"/><circle cx=\"438\" cy=\"" + height * .31 + "\" r=\"14\"/><circle cx=\"520\" cy=\"" + height * .63 + "\" r=\"7\"/></g>" +
      "<path d=\"M70 " + height * .18 + " h74 M82 " + height * .18 + " v38 M132 " + height * .18 + " v38\" fill=\"none\" stroke=\"" + accent + "\" stroke-width=\"2\"/>";
  }
  if (geometry === "blocks") {
    return "<g fill=\"" + ink + "\"><rect x=\"52\" y=\"" + height * .28 + "\" width=\"88\" height=\"88\"/><rect x=\"168\" y=\"" + height * .48 + "\" width=\"58\" height=\"58\"/><rect x=\"264\" y=\"" + height * .22 + "\" width=\"110\" height=\"110\"/><rect x=\"412\" y=\"" + height * .46 + "\" width=\"76\" height=\"76\"/></g>" +
      "<g fill=\"" + accent + "\"><circle cx=\"96\" cy=\"" + height * .4 + "\" r=\"16\"/><circle cx=\"197\" cy=\"" + height * .57 + "\" r=\"10\"/><circle cx=\"319\" cy=\"" + height * .37 + "\" r=\"21\"/><circle cx=\"450\" cy=\"" + height * .55 + "\" r=\"13\"/></g>" +
      "<g stroke=\"" + ink + "\" stroke-width=\"2\" fill=\"none\" opacity=\".9\"><path d=\"M44 " + height * .77 + " h160 M244 " + height * .77 + " h310\"/><path d=\"M78 " + height * .82 + " h50 M294 " + height * .82 + " h84 M472 " + height * .82 + " h50\"/></g>";
  }
  return "<g stroke=\"" + accent + "\" stroke-width=\"2\" fill=\"none\" opacity=\".86\"><path d=\"M74 " + height * .27 + " L74 " + height * .55 + " M205 " + height * .2 + " L205 " + height * .53 + " M346 " + height * .26 + " L346 " + height * .55 + " M488 " + height * .18 + " L488 " + height * .52 + "\"/></g>" +
    "<g fill=\"" + ink + "\"><circle cx=\"74\" cy=\"" + height * .62 + "\" r=\"45\"/><circle cx=\"205\" cy=\"" + height * .6 + "\" r=\"53\"/><circle cx=\"346\" cy=\"" + height * .62 + "\" r=\"43\"/><circle cx=\"488\" cy=\"" + height * .59 + "\" r=\"57\"/></g>" +
    "<g fill=\"" + paper + "\" opacity=\".94\"><circle cx=\"74\" cy=\"" + height * .62 + "\" r=\"19\"/><circle cx=\"205\" cy=\"" + height * .6 + "\" r=\"23\"/><circle cx=\"346\" cy=\"" + height * .62 + "\" r=\"18\"/><circle cx=\"488\" cy=\"" + height * .59 + "\" r=\"25\"/></g>" +
    "<g stroke=\"" + accent + "\" stroke-width=\"3\" stroke-linecap=\"round\"><path d=\"M52 " + height * .62 + " h44 M205 " + height * .6 + " l22 0 M324 " + height * .62 + " h44 M460 " + height * .59 + " h56\"/></g>";
}

function createSvg() {
  const height = Math.round(600 / state.carrier.ratio);
  return svgShell(patternInner(state.pattern.geometry, 600, height));
}

function renderPatternList() {
  const current = state.pattern;
  $("#pattern-list").innerHTML = patterns.map(pattern => {
    state.pattern = pattern;
    const thumb = svgShell(patternInner(pattern.geometry, 600, 405));
    const selected = pattern.id === current.id ? " is-selected" : "";
    return "<button type=\"button\" class=\"pattern-card" + selected + "\" data-pattern=\"" + pattern.id + "\" aria-pressed=\"" + (pattern.id === current.id) + "\">" +
      "<span class=\"pattern-thumb\">" + thumb + "</span>" +
      "<span><span class=\"pattern-name\">" + pattern.name + "</span><span class=\"pattern-description\">" + pattern.description + "</span></span></button>";
  }).join("");
  state.pattern = current;
}

function renderCarrierList() {
  $("#carrier-list").innerHTML = carriers.map(carrier => {
    const selected = carrier.id === state.carrier.id ? " is-selected" : "";
    return "<button type=\"button\" class=\"carrier-option" + selected + "\" data-carrier=\"" + carrier.id + "\" aria-pressed=\"" + (carrier.id === state.carrier.id) + "\">" +
      "<span><strong>" + carrier.name + "</strong><small>" + carrier.size + " · 含 3mm 出血</small></span><span>PDF</span></button>";
  }).join("");
}

function renderPreview() {
  $("#preview-frame").innerHTML = createSvg();
  $("#stage-title").textContent = state.pattern.name;
  $("#preview-pattern").textContent = state.pattern.name;
  $("#preview-carrier").textContent = state.carrier.name;
  $("#stage-size").textContent = state.carrier.name + " · " + state.carrier.size;
  $("#bg-value").textContent = state.background.toUpperCase();
  document.title = state.pattern.name + " · 江岸老街文创图案设计助手";
}

function renderOutputGrid() {
  const currentPattern = state.pattern;
  const currentCarrier = state.carrier;
  const cards = [];
  patterns.forEach(pattern => carriers.forEach(carrier => {
    state.pattern = pattern;
    state.carrier = carrier;
    cards.push("<article class=\"output-card\"><div class=\"output-thumb\">" + createSvg() + "</div>" +
      "<div class=\"output-meta\"><div><strong>" + pattern.name + " · " + carrier.name + "</strong><small>" + carrier.size + " · 3mm bleed</small></div>" +
      "<button type=\"button\" class=\"download-link\" data-download-pdf=\"" + pattern.id + "|" + carrier.id + "\">下载 PDF</button></div></article>");
  }));
  state.pattern = currentPattern;
  state.carrier = currentCarrier;
  $("#output-grid").innerHTML = cards.join("");
}

function render() {
  renderPatternList();
  renderCarrierList();
  renderPreview();
  renderOutputGrid();
  $("#title-input").value = state.title;
  $("#subtitle-input").value = state.subtitle;
  $("#bg-input").value = state.background;
}

function notify(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.hidden = false;
  window.clearTimeout(notify.timer);
  notify.timer = window.setTimeout(() => { toast.hidden = true; }, 2800);
}

function downloadBlob(name, content, type) {
  const blob = new Blob([content], {type:type});
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function downloadSource() {
  downloadBlob(state.pattern.id + "-" + state.carrier.id + "-editable.svg", createSvg(), "image/svg+xml;charset=utf-8");
  notify("已下载当前 SVG 可编辑源稿");
}

function downloadLedger() {
  const link = document.createElement("a");
  link.href = "source/source-manifest.csv";
  link.download = "source-manifest.csv";
  link.click();
  notify("已下载素材来源登记表");
}

function bindEvents() {
  document.addEventListener("click", event => {
    const patternButton = event.target.closest("[data-pattern]");
    if (patternButton) {
      state.pattern = patterns.find(pattern => pattern.id === patternButton.dataset.pattern);
      render();
      return;
    }
    const carrierButton = event.target.closest("[data-carrier]");
    if (carrierButton) {
      state.carrier = carriers.find(carrier => carrier.id === carrierButton.dataset.carrier);
      render();
      return;
    }
    const pdfButton = event.target.closest("[data-download-pdf]");
    if (pdfButton) {
      const parts = pdfButton.dataset.downloadPdf.split("|");
      const link = document.createElement("a");
      link.href = "exports/" + parts[0] + "-" + parts[1] + ".pdf";
      link.download = parts[0] + "-" + parts[1] + ".pdf";
      link.click();
      notify("已准备下载印刷 PDF");
      return;
    }
    const action = event.target.closest("[data-action]") && event.target.closest("[data-action]").dataset.action;
    if (action === "download-source") downloadSource();
    if (action === "download-ledger") downloadLedger();
    if (action === "reset") {
      Object.assign(state, {pattern:patterns[0], carrier:carriers[0], title:"江岸老街", subtitle:"沿江而生 · 把记忆带回家", background:"#F5ECDD"});
      render();
      notify("已恢复示例主题");
    }
  });
  $("#title-input").addEventListener("input", event => { state.title = event.target.value; renderPreview(); renderOutputGrid(); });
  $("#subtitle-input").addEventListener("input", event => { state.subtitle = event.target.value; renderPreview(); renderOutputGrid(); });
  $("#bg-input").addEventListener("input", event => { state.background = event.target.value; renderPreview(); renderOutputGrid(); });
}

bindEvents();
render();
