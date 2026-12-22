"use strict";

const Studio = (() => {
  const $ = selector => document.querySelector(selector);
  const {kinds, modes, round} = Planner;
  const {escape:esc, cash} = Delivery;
  const key = "saig26-project";
  const ui = {view:"layout", zoom:1, grid:true, underlay:true, focus:"", saved:true};
  const past = [], future = [];
  const map = $("#map"), board = $("#board"), dialog = $("#dialog");
  let state, images, drag, onAccept, result, issues, modalId=0;
  const icons = {
    down:"m6 9 6 6 6-6", layout:"M3 3h18v18H3z M11 3v18 M11 12h10",
    image:"M3 4h18v16H3z M3 17l6-6 4 4 3-3 5 5 M15 8h1",
    bill:"M5 3h14v18H5z M9 8h6 M9 12h6 M9 16h4",
    undo:"M9 5 3 11l6 6 M4 11h10a6 6 0 0 1 6 6v1",
    redo:"m15 5 6 6-6 6 M20 11H10a6 6 0 0 0-6 6v1",
    save:"M12 3v12 m-5-5 5 5 5-5 M4 15v5h16v-5",
    grid:"M3 3h18v18H3z M9 3v18 M15 3v18 M3 9h18 M3 15h18",
    layers:"m12 3 10 5-10 5L2 8z M2 12l10 5 10-5 M2 16l10 5 10-5",
    plus:"M12 4v16 M4 12h16", minus:"M4 12h16", close:"m6 6 12 12 M18 6 6 18",
    focus:"M4 9V4h5 M15 4h5v5 M20 15v5h-5 M9 20H4v-5 M8 12h8 M12 8v8",
    edit:"m4 16 12-12 4 4L8 20H4z M14 6l4 4", page:"M5 3h10l4 4v14H5z M9 11h6 M9 15h6",
    ok:"M21 12a9 9 0 1 1-9-9 9 9 0 0 1 9 9 M8 12l3 3 5-6",
    warn:"M12 3 2 21h20z M12 10v4 M12 17v.5", upload:"M4 16v4h16v-4 M12 16V3 M6 9l6-6 6 6"
  };
  function icon(id) {
    return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[id]}"/></svg>`;
  }
  function toast(message) {
    $("#toast").textContent=message;
    $("#toast").hidden=false;
    clearTimeout(toast.timer);
    toast.timer=setTimeout(()=>$("#toast").hidden=true,2800);
  }
  function notice(error) {
    if (!dialog.open) return toast(error.message);
    $("#dialogError").hidden=false;
    $("#dialogError").textContent=error.message;
  }
  function show(title,body,accept="",action=null,extra="") {
    modalId++;
    $("#dialogTitle").textContent=title;
    $("#dialogBody").innerHTML=body;
    $("#dialogBody").scrollTop=0;
    $("#dialogError").hidden=true;
    $("#dialogActions").innerHTML=extra+(accept?`<button class="primary" id="apply">${accept}</button>`:"");
    onAccept=action;
    $("#toast").hidden=true;
    if (!dialog.open) dialog.showModal();
  }
  function close() {
    modalId++;
    dialog.close();
  }
  function field(label,id,value,type="text",attrs="") {
    return `<label class="field"><span>${label}</span><input id="${id}" type="${type}" value="${esc(value)}" ${attrs} required></label>`;
  }
  function number(label,id,value,[min,max,whole]) {
    return field(label,id,value,"number",`min="${min}" max="${max}" step="${whole?1:0.01}" inputmode="${whole?"numeric":"decimal"}"`);
  }
  function select(label,id,options,value) {
    return `<label class="field"><span>${label}</span><select id="${id}">${Object.entries(options).map(([key,title])=>
      `<option value="${key}" ${key===value?"selected":""}>${esc(title)}</option>`).join("")}</select></label>`;
  }
  function read(id) {
    const input=$("#"+id);
    if (!input.checkValidity() || !input.value.trim()) {
      input.focus();
      input.reportValidity();
      throw Error("请检查「"+input.closest("label").querySelector("span").textContent+"」的内容与允许范围。");
    }
    return input.type==="number" ? input.valueAsNumber : input.value.trim();
  }
  async function decode(data) {
    if (!data) return null;
    const image=new Image();
    image.src=data;
    try { await image.decode(); }
    catch { throw Error("图片无法解码，请使用完整的 JPG、PNG 或 WebP。"); }
    const ratio=image.naturalWidth/image.naturalHeight;
    if (ratio<0.3 || ratio>4 || image.naturalWidth*image.naturalHeight>52000000 ||
        Math.min(image.naturalWidth,image.naturalHeight)<80)
      throw Error("请用短边至少 80 像素、宽高比 0.3 至 4、总像素不超过 5200 万的图片。");
    return image;
  }
  async function loadImages(s) {
    const [plan,photo]=await Promise.all([decode(s.plan.data),decode(s.photo.data)]);
    return {plan,photo};
  }
  function remember(stack) {
    stack.push({state,images,focus:ui.focus});
    while (stack.length>32) stack.shift();
  }
  function persist() {
    try {
      localStorage.setItem(key,JSON.stringify(state));
      ui.saved=true;
    } catch {ui.saved=false;}
  }
  function commit(next,focus=ui.focus,media=images) {
    Planner.validate(next);
    remember(past);
    future.length=0;
    state=next;
    images=media;
    ui.focus=state.points.some(p=>p.code===focus)?focus:"";
    persist();
    close();
    render();
  }
  function travel(from,to) {
    if (!from.length || drag || dialog.open) return;
    remember(to);
    const snapshot=from.pop();
    state=snapshot.state;
    images=snapshot.images;
    ui.focus=snapshot.focus;
    persist();
    render();
  }
  function navigate(view) {
    ui.view=view;
    close();
    render();
    window.scrollTo(0,0);
  }
  function pointOptions() {
    return state.points.map(p=>`<option value="${p.code}" ${p.code===ui.focus?"selected":""}>${p.code}　${esc(p.name)}</option>`).join("");
  }
  function panel() {
    const s=state, n=Planner.counts(s), p=s.points.find(x=>x.code===ui.focus);
    const src=s.photo.data || s.plan.data;
    const basic=`<section class="venue">
      <div class="sectionHead"><strong>场地与需求</strong><button data-action="settings" class="link">${icon("edit")}修改</button></div>
      <button class="preview" data-action="calibrate">${src?`<img alt="" src="${src}">`:""}
        <span>${icon("upload")}照片与底图</span></button>
      <div class="meta"><b>${esc(s.venue)}</b><span>${s.width} × ${s.depth} m</span></div>
      <p>${modes[s.mode]}　${s.people} 人　${n.chair?n.chair+" 席":n.stall+" 个摊位"}</p>
    </section>`;
    const warnings=issues.filter(i=>i.codes.includes(p?.code)).map(i=>esc(i.message));
    const list=`<section class="inspector"><div class="sectionHead"><strong>点位属性</strong><span class="muted">共 ${s.points.length} 处</span></div>
      <select id="choose" aria-label="选择点位"><option value="">选择图中点位</option>${pointOptions()}</select>
      ${p?`<div class="pointInfo"><div><small>左上角坐标 X / Y</small><b>${p.x} / ${p.y} m</b></div>
       <div><small>宽 × 深 × 高</small><b>${p.w} × ${p.d} × ${p.h} m</b></div></div>
       ${p.kind==="block"?"<p>保留现有障碍，重排时自动避让。</p>":`<p>${esc(s.rates[kinds[p.kind].id].spec)} · ${p.qty} ${p.kind==="chair"?"席":"件"}</p>`}
       ${warnings.length?`<p class="problem">${warnings.slice(0,2).join("。")}</p>`:""}
       <div class="row"><button class="soft" data-action="edit">${icon("edit")}编辑点位</button>
       <button class="plain" data-action="duplicate">复制</button><button class="plain delete" data-action="delete">删除</button></div>`:
       `<p>选中点位可改位置、规格和数量。添加禁放区标记柱子等障碍。</p>`}</section>`;
    const funds=`<section class="funds"><div class="sectionHead"><strong>含税费用</strong><button class="link" data-action="prices">编辑价目表</button></div>
      <div class="bigMoney">${cash(result.gross)}</div>${Delivery.budget(s,result)}</section>`;
    const photo=`<section><strong>照片投影</strong><p>前场在画面远端，入口在近端。按实拍地面选择四角，校准后可调整立面高度。</p>
      <button class="soft" data-action="calibrate">${icon("focus")}调整投影范围</button></section>`;
    const bill=`<section><strong>计价依据</strong><p>${esc(s.priceSource)}</p><p>主背景按宽 × 高、舞台按宽 × 深，其余按件或席。每行先四舍五入到分，再汇总计税。</p></section>`;
    $("#panel").innerHTML=basic+(ui.view==="layout"?list:ui.view==="effect"?photo:bill)+funds;
    if ($("#choose")) $("#choose").onchange=e=>choose(e.target.value);
  }
  function status() {
    $("#review").className=issues.length?"attention":"safe";
    $("#review").innerHTML=issues.length?icon("warn")+issues.length+" 项待调整":icon("ok")+"空间检查通过";
    $("#total").textContent=cash(result.gross);
  }
  function render() {
    result=Planner.quote(state);
    issues=Planner.review(state);
    $("#title").textContent=state.title;
    $("#saved").textContent=ui.saved?"本机草稿":"存储失败，请导出";
    $("#saved").className=ui.saved?"muted":"problem";
    $("#undo").disabled=!past.length;
    $("#redo").disabled=!future.length;
    document.querySelectorAll("nav [data-view]").forEach(e=>{
      if (e.dataset.view===ui.view) e.setAttribute("aria-current","page");
      else e.removeAttribute("aria-current");
    });
    document.querySelectorAll(".sheet").forEach(e=>e.hidden=e.id!==ui.view);
    $("#scale").textContent=`${state.width} × ${state.depth} m`;
    panel();
    status();
    if (ui.view==="layout") draw();
    if (ui.view==="bill") {
      $("#lineCount").textContent=result.items.length+" 项物料";
      $("#billContent").innerHTML=Delivery.bill(state,result);
      $("#billContent").scrollTop=0;
    }
    if (ui.view==="effect") {
      const canvas=Drawing.effect(state,images.photo);
      canvas.setAttribute("aria-label","布置效果图 · 示意");
      $("#scene").replaceChildren(canvas);
      $("#credit").textContent=state.photo.source;
    }
  }
  function draw(s=state,bad=issues) {
    if (ui.view!=="layout") return;
    const width=board.clientWidth*ui.zoom,height=board.clientHeight*ui.zoom;
    if (!width || !height) return;
    const ratio=Math.min(devicePixelRatio||1,2);
    map.style.width=width+"px";
    map.style.height=height+"px";
    map.width=Math.round(width*ratio); map.height=Math.round(height*ratio);
    const ctx=map.getContext("2d");
    ctx.scale(ratio,ratio);
    ui.map=Drawing.drawPlan(ctx,s,images.plan,width,height,{
      focus:ui.focus,bad:bad.flatMap(i=>i.codes),grid:ui.grid,underlay:ui.underlay
    });
    $("#fit").textContent=Math.round(ui.zoom*100)+"%";
    $("#less").disabled=ui.zoom<=1;
    $("#more").disabled=ui.zoom>=3;
    $("#grid").setAttribute("aria-pressed",ui.grid);
    $("#underlay").setAttribute("aria-pressed",ui.underlay);
  }
  function choose(code) {
    ui.focus=code;
    panel();
    draw();
  }
  function pointer(event) {
    const rect=map.getBoundingClientRect();
    return [(event.clientX-rect.left-ui.map.ox)/ui.map.unit,(event.clientY-rect.top-ui.map.oy)/ui.map.unit];
  }
  function replacePoint(p) {
    return {...state,points:state.points.map(old=>old.code===p.code?p:old)};
  }
  function moved(p,dx,dy) {
    const clamp=v=>round(Math.max(-80,Math.min(160,v)));
    return {...p,x:clamp(p.x+dx),y:clamp(p.y+dy)};
  }
  map.onpointerdown=e=>{
    if (!e.isPrimary || e.button!==0 || drag) return;
    const [x,y]=pointer(e);
    const tolerance=(e.pointerType==="touch"?10:3)/ui.map.unit;
    const hit=[...state.points].reverse().map(p=>({p,distance:Math.hypot(
      Math.max(0,p.x-x,x-p.x-p.w),Math.max(0,p.y-y,y-p.y-p.d)
    )})).filter(item=>item.distance<=tolerance).sort((a,b)=>a.distance-b.distance)[0];
    if (!hit) return choose("");
    drag={x,y,p:hit.p,id:e.pointerId};
    map.setPointerCapture(e.pointerId);
    choose(hit.p.code);
  };
  map.onpointermove=e=>{
    if (!drag || drag.id!==e.pointerId) return;
    const [x,y]=pointer(e);
    drag.next=moved(drag.p,x-drag.x,y-drag.y);
    const draft=replacePoint(drag.next);
    draw(draft,Planner.review(draft));
  };
  map.onpointerup=e=>{
    if (!drag || drag.id!==e.pointerId) return;
    const {p,next}=drag;
    drag=null;
    if (next && (next.x!==p.x || next.y!==p.y)) commit(replacePoint(next));
  };
  map.onlostpointercapture=map.onpointercancel=()=>{if (drag) {drag=null;draw();}};
  map.ondblclick=()=>{if (ui.focus) editPoint();};
  map.onkeydown=e=>{
    const offset={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
    const p=state.points.find(item=>item.code===ui.focus);
    if (!p) return;
    if (e.key==="Enter") return editPoint();
    if (!offset) return;
    e.preventDefault();
    commit(replacePoint(moved(p,...offset.map(x=>x*(e.shiftKey?0.5:0.05)))));
  };

  function settings(base=state,fresh=false) {
    const labels={people:"参与人数",seats:"座位数",stalls:"摊位数",desks:"签到台数",signs:"导视牌数",audio:"音箱数",
      width:"场地宽 / m",depth:"场地深 / m",edge:"周边留空 / m",front:"前场深 / m",aisle:"通道宽 / m",
      clearance:"净高 / m",budget:"预算 / 元（0 为不限）"};
    const fields=keys=>keys.map(k=>number(labels[k],"f-"+k,base[k],Planner.numberRules[k])).join("");
    const options=Object.entries(modes).map(([k,v])=>[k,v]);
    show("场地与活动需求",`
      <div class="formGrid">${field("活动名称","f-title",base.title,"text","maxlength=40")}
      ${field("场地名称","f-venue",base.venue,"text","maxlength=48")}</div>
      <label class="field"><span>活动需求</span><textarea id="f-need" maxlength="400" required>${esc(base.need)}</textarea></label>
      <div class="row"><button class="soft" id="parse">从需求提取数量</button><small id="parsed">可识别“60 人、2 个导视牌”等表述</small></div>
      <h3>布置要求</h3>
      <div class="formGrid">${select("活动类型","f-mode",Object.fromEntries(options),base.mode)}${fields(["budget"])}</div>
      <div class="formGrid three">${fields(["people","seats","stalls","desks","signs","audio"])}</div>
      <div class="row checks">
        <label><input type="checkbox" id="f-wall" ${base.wall?"checked":""}>主背景</label>
        <label><input type="checkbox" id="f-stage" ${base.stage?"checked":""}>舞台</label>
        <label>画面主色 <input type="color" id="f-color" value="${base.color}"></label>
      </div>
      <h3>场地净尺寸</h3>
      <div class="formGrid three">${fields(["width","depth","clearance","edge","aisle","front"])}</div>
      <p>入口位于下边中点，通道延伸到前场。前场从图上边缘起算，需容纳舞台、背景与留边。重排保留禁放区。尺寸调整后请核对底图范围。</p>`,
      fresh?"生成并上传场地":"按需求重排",()=>apply(true),
      fresh?"":'<button class="plain" id="keep">保留现有点位</button>');
    function apply(regenerate) {
      const next={...base};
      for (const k of ["title","venue","mode","need","color",...Object.keys(labels)]) next[k]=read("f-"+k);
      for (const k of ["wall","stage"]) next[k]=$("#f-"+k).checked;
      Planner.validateBrief(next);
      if (regenerate) next.points=Planner.generate(next);
      ui.view="layout"; ui.zoom=1;
      commit(next,regenerate?next.points[0]?.code:ui.focus,fresh?{photo:null,plan:null}:images);
      if (fresh) calibrate();
      else if (issues.length) review();
    }
    if ($("#keep")) $("#keep").onclick=()=>{try {apply(false);} catch(error){notice(error);}};
    function preset(mode) {
      const defaults=mode==="fair"?
        {stage:false,wall:false,front:0,stalls:6,audio:0,seats:0}:
        {stage:true,wall:true,front:mode==="launch"?4.5:3.8,stalls:0,audio:2,seats:mode==="talk"?$("#f-people").value:0};
      fill(defaults);
    }
    function fill(params) {
      for (const [k,value] of Object.entries(params)) {
        const input=$("#f-"+k);
        if (input.type==="checkbox") input.checked=value;
        else input.value=value;
      }
    }
    $("#f-mode").onchange=e=>preset(e.target.value);
    $("#f-people").onchange=e=>{if ($("#f-mode").value==="talk") $("#f-seats").value=e.target.value;};
    $("#parse").onclick=()=>{
      const params=Planner.readNeed($("#f-need").value);
      if (params.mode && params.mode!==$("#f-mode").value) preset(params.mode);
      fill(params);
      $("#parsed").textContent=Object.keys(params).length?"已填入下方，请复核数量和类型":"请用阿拉伯数字填写，或直接改下方数量。";
    };
  }
  function editPoint() {
    const p=state.points.find(x=>x.code===ui.focus);
    if (!p) return;
    const inputs={x:"左边距 X / m",y:"上边距 Y / m",w:"宽 / m",d:"深 / m",h:"高 / m"};
    if (p.kind==="chair") {delete inputs.h;inputs.qty="座位数";}
    show("编辑点位 · "+p.code,`
      ${field("点位名称","p-name",p.name,"text","maxlength=28")}
      <div class="formGrid">${Object.entries(inputs).map(([k,label])=>
        number(label,"p-"+k,p[k],k==="qty"?[1,500,true]:["x","y"].includes(k)?[-80,160]:[0.1,80])).join("")}</div>
      <p>坐标以场地左上角为原点，向右、向下为正。${p.kind==="chair"?"按每席 0.6 × 0.9 m 排布。":""}移动后会检查留边、重叠、通道和净高。</p>`,
      "保存点位",()=>{
        const next={...p,name:read("p-name")};
        for (const k of Object.keys(inputs)) next[k]=read("p-"+k);
        Planner.validatePoint(next);
        commit(replacePoint(next));
      });
  }
  function insert(kind,copy) {
    const changes=copy?{...copy}:{};
    delete changes.code;
    const p=Planner.nextPoint(state.points,kind,changes);
    const hasSpace=Planner.findSpace(state,state.points,p,copy?copy.x+copy.w+0.3:state.width/2-p.w/2,copy?copy.y:state.depth/2-p.d/2);
    if (!hasSpace) throw Error("当前规格放不下，请腾出空间、改变布局或增大场地。");
    commit({...state,points:[...state.points,p]},p.code);
    editPoint();
  }
  function add() {
    show("添加点位",`<div class="kindGrid">${Object.entries(kinds).map(([key,item])=>
      `<button data-kind="${key}"><b style="color:${item.fill}">${item.name}</b><small>${item.size[0]} × ${item.size[1]} m</small></button>`).join("")}</div>
      <p>自动寻找空位，添加后可编辑。用禁放区标记柱子或需留空的范围，重排时将避让该区域。</p>`);
  }
  function prices() {
    const materials=Object.values(kinds).filter(m=>m.id);
    show("编辑价目表",`<div class="priceList">${materials.map(m=>`<div class="priceRow"><b>${m.name}</b>
      ${field("材质与规格","spec-"+m.id,state.rates[m.id].spec,"text","maxlength=56")}
      ${number("元 / "+m.unit,"rate-"+m.id,state.rates[m.id].price,[0,9999999.99])}</div>`).join("")}</div>
      <div class="formGrid">${number("税率 / %","tax",state.tax,[0,100])}
      ${field("价格来源","priceSource",state.priceSource,"text","maxlength=100")}</div>
      <p>填写未税人民币单价，每次保存对所有同类点位生效。</p>`,"保存并重算",()=>{
      const rates={};
      for (const {id} of materials) rates[id]={spec:read("spec-"+id),price:read("rate-"+id).toFixed(2)};
      const next={...state,rates,tax:read("tax"),priceSource:read("priceSource")};
      if (Planner.quote(next).gross==null && result.items.length) throw Error("金额超出上限，请核对单价。");
      commit(next);
    });
  }
  function review() {
    show("空间与需求检查",`<p>场地 ${state.width} × ${state.depth} m，周边留空 ${state.edge} m，主通道 ${state.aisle} m，净高 ${state.clearance} m。</p>
      ${issues.length?issues.map(i=>`<button class="issue" data-jump="${i.codes[0]||""}">${icon("warn")}${esc(i.message)}</button>`).join(""):
        '<p class="good">已核对点位尺寸、边界、互相重叠、入口主通道和要求的数量。</p>'}
      <p>按项目输入的矩形范围检查。请现场核实其他出入口、净空、承重、疏散能力和搭建条件。</p>`,
      "调整需求",settingsFromDialog);
  }
  function settingsFromDialog() {settings();}
  function projects() {
    const samples=["indoor","market"].map(id=>{
      const s=Planner.sample(id,Images[id]);
      return `<button data-sample="${id}"><img src="${s.photo.data}" alt=""><b>${s.title}</b>
        <span>${s.width} × ${s.depth} m　${cash(Planner.quote(s).gross)}</span></button>`;
    });
    show("打开项目",`<div class="sampleCards">${samples.join("")}</div>
      <p>示例使用公开照片、自绘底图与假设尺寸。切换后可撤销，重要项目请先导出保存。</p>
      <button id="importProject" class="soft">${icon("upload")}导入本机项目 JSON</button>`,
      "新建项目",()=>{
        const s=Planner.sample("indoor");
        s.title="新活动"; s.venue="新场地";
        s.need="80 人分享会，舞台、背景、签到台、2 台音箱、4 个导视牌。";
        s.photo.source="未上传照片 · 虚拟空间示意";
        s.plan.source="按输入尺寸绘制 · 空白底图";
        settings(s,true);
      });
    $("#importProject").onclick=()=>$("#import").click();
  }
  async function openProject(next) {
    const serial=modalId;
    Planner.validate(next);
    const media=await loadImages(next);
    if (serial!==modalId || !dialog.open) return;
    ui.zoom=1; ui.view="layout"; ui.underlay=true;
    commit(next,next.points[0]?.code,media);
  }
  $("#import").onchange=async e=>{
    const file=e.target.files[0];
    e.target.value="";
    if (!file) return;
    try {
      if (file.size>14500000) throw Error("项目过大，请选择本工具导出的 JSON。");
      const content=await file.text();
      await openProject(JSON.parse(content));
    } catch(error) {
      notice(error instanceof SyntaxError?Error("项目 JSON 已损坏，请重新选择。"):error);
    }
  };

  function calibrate() {
    const s=state, staged=structuredClone({photo:s.photo,plan:s.plan});
    const loaded={...images};
    const active={photo:0,plan:0};
    const names={photo:"场地照片",plan:"平面底图"};
    let key="photo", pending=0, handle=null;
    const defaultQuad=[[0.29,0.5],[0.71,0.5],[0.94,0.92],[0.06,0.92]];
    show("照片与平面图",`
      <div class="uploadGrid">${Object.entries(names).map(([k,name])=>`<div>
        <button id="tab-${k}" class="plain">${name}</button>
        <button id="pick-${k}" class="soft">${icon("upload")}上传</button>
        <input id="${k}File" type="file" accept="image/jpeg,image/png,image/webp" hidden>
      </div>`).join("")}</div>
      <p id="guide"></p>
      <canvas id="calibration" aria-label="拖动角点校准范围"></canvas>
      <div class="row"><button id="resetCrop" class="link">重置范围</button><span class="muted" id="proportion"></span></div>
      <div id="vertical">${number("立面高度系数","verticalFactor",s.photo.vertical,[0.3,2.5])}</div>
      ${Object.keys(names).map(k=>field(names[k]+"来源与许可","source-"+k,staged[k].source,"text","maxlength=320")).join("")}
      <p>支持 JPG、PNG、WebP，每张至多 18 MB。导入时在本机缩放转码。</p>`,"应用校准",()=>{
        if (pending) throw Error("图片仍在处理，请稍后再试。");
        for (const k of Object.keys(names)) staged[k].source=read("source-"+k);
        staged.photo.vertical=read("verticalFactor");
        ui.underlay=true;
        commit({...s,...staged},ui.focus,loaded);
      });
    const canvas=$("#calibration"), ctx=canvas.getContext("2d"), serial=modalId;
    const points=()=>key==="photo"?staged.photo.quad:staged.plan.crop;
    function refresh() {
      const photo=key==="photo";
      for (const k of Object.keys(names)) $("#tab-"+k).setAttribute("aria-pressed",key===k);
      $("#vertical").hidden=!photo;
      $("#guide").textContent=photo?"拖动地面四角，1、2 对应前场左、右端，3、4 对应入口右、左端。":
        "拖动左上角和右下角，框选场地内边界。请使用正视平面图，入口朝下。";
      const base=loaded[key];
      canvas.hidden=!base;
      if (!base) {
        $("#proportion").textContent="请上传"+names[key];
        return;
      }
      const w=canvas.width=1200, h=canvas.height=Math.round(w*base.height/base.width);
      ctx.drawImage(base,0,0,w,h);
      const vertices=points().map(([x,y])=>[x*w,y*h]);
      const [[x1,y1],[x2,y2]]=vertices;
      const outline=photo?vertices:[[x1,y1],[x2,y1],[x2,y2],[x1,y2]];
      ctx.beginPath();ctx.rect(0,0,w,h);ctx.moveTo(...outline[0]);
      for (const point of outline.slice(1)) ctx.lineTo(...point);
      ctx.closePath();ctx.fillStyle="#09193277";ctx.fill("evenodd");
      ctx.lineWidth=5;ctx.strokeStyle="#fff";ctx.stroke();
      ctx.strokeStyle="#236dea";ctx.lineWidth=2;ctx.stroke();
      const radius=Math.max(17,Math.min(42,w/Math.max(200,canvas.clientWidth)*11));
      vertices.forEach(([x,y],i)=>{
        ctx.beginPath();ctx.arc(x,y,radius,0,Math.PI*2);ctx.fillStyle="#2353cb";ctx.fill();
        ctx.lineWidth=3;ctx.strokeStyle="white";ctx.stroke();
        ctx.fillStyle="white";ctx.font="bold "+Math.round(radius*1.3)+"px sans-serif";
        ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText(String(i+1),x,y);
      });
      const ratio=(x2-x1)/(y2-y1);
      $("#proportion").textContent=photo?"地面投影 · 高度为估算":
        `框选宽深比 ${round(ratio)} / 场地 ${round(s.width/s.depth)}${Math.abs(ratio*s.depth/s.width-1)>0.04?" · 将按输入尺寸缩放，请核对":""}`;
    }
    function coords(e) {
      const r=canvas.getBoundingClientRect();
      return [(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height].map(v=>Math.max(0,Math.min(1,v)));
    }
    canvas.onpointerdown=e=>{
      if (!e.isPrimary) return;
      const [x,y]=coords(e);
      const distances=points().map(([a,b])=>Math.hypot((a-x)*canvas.clientWidth,(b-y)*canvas.clientHeight));
      handle=distances.indexOf(Math.min(...distances));
      canvas.setPointerCapture(e.pointerId);
    };
    canvas.onpointermove=e=>{
      if (handle==null || !e.isPrimary) return;
      const next=points().slice();
      next[handle]=coords(e);
      if (key==="photo" && Planner.validQuad(next)) staged.photo.quad=next;
      if (key==="plan" && next[1][0]-next[0][0]>=0.1 && next[1][1]-next[0][1]>=0.1) staged.plan.crop=next;
      refresh();
    };
    canvas.onlostpointercapture=()=>handle=null;
    $("#resetCrop").onclick=()=>{
      if (key==="photo") staged.photo.quad=structuredClone(defaultQuad);
      else staged.plan.crop=[[0,0],[1,1]];
      refresh();
    };
    for (const k of Object.keys(names)) {
      $("#tab-"+k).onclick=()=>{key=k;refresh();};
      $("#pick-"+k).onclick=()=>$("#"+k+"File").click();
      $("#"+k+"File").onchange=async e=>{
        const file=e.target.files[0];
        e.target.value="";
        if (!file) return;
        const id=++active[k];
        pending++;
        $("#apply").disabled=true;
        $("#dialogError").hidden=true;
        try {
          if (!["image/jpeg","image/png","image/webp"].includes(file.type) || file.size>18*1024*1024)
            throw Error("请选择 18 MB 以内的 JPG、PNG 或 WebP。");
          const url=URL.createObjectURL(file);
          let image;
          try {image=await decode(url);} finally {URL.revokeObjectURL(url);}
          const scale=Math.min(1,2048/Math.max(image.width,image.height));
          const resized=Drawing.surface(image.width*scale,image.height*scale);
          const paint=resized.getContext("2d");
          paint.fillStyle="white";paint.fillRect(0,0,resized.width,resized.height);
          paint.drawImage(image,0,0,resized.width,resized.height);
          const data=resized.toDataURL(k==="photo"?"image/jpeg":"image/webp",0.91);
          const converted=await decode(data);
          if (id!==active[k] || modalId!==serial) return;
          loaded[k]=converted;
          staged[k].data=data;
          $("#source-"+k).value="用户上传 · "+file.name;
          if (k==="photo") {
            staged.photo.quad=structuredClone(defaultQuad);
            $("#verticalFactor").value="1";
          } else staged.plan.crop=[[0,0],[1,1]];
          key=k;
          refresh();
        } catch(error) {if (modalId===serial && id===active[k]) notice(error);}
        finally {
          pending--;
          if (modalId===serial) $("#apply").disabled=pending>0;
        }
      };
    }
    key=ui.view==="layout" && loaded.plan?"plan":"photo";
    refresh();
  }

  function exportMenu() {
    const blocked=issues.length || result.issues.length || !images.photo || !images.plan;
    const files={report:"完整布置方案 · HTML",plan:"比例点位图 · PNG",effect:"效果示意图 · JPG",
      materials:"物料清单 · CSV",quote:"报价单 · CSV",audit:"转入 #27 核价 · JSON",project:"可编辑项目 · JSON"};
    show("导出方案",`<p>${esc(state.title)}　${cash(result.gross)}</p>
      ${blocked?'<p class="problem">请补齐照片、底图、报价及空间检查，完成后可导出客户文件。可先保存项目继续调整。</p>':""}
      <div class="fileList">${Object.entries(files).map(([type,label])=>
        `<button class="${type==="report"?"primary":"soft"}" data-file="${type}" ${blocked&&type!=="project"?"disabled":""}>${icon("save")}${label}</button>`).join("")}</div>
      <p>完整方案包含四项输出及来源，浏览器打开即可打印或另存 PDF。项目文件包含图片与价目表。</p>`);
  }
  function brief() {
    show("布置方案",`<h3>${esc(state.title)}</h3><p>${esc(state.need)}</p>
      ${Planner.summary(state).map(line=>`<p>${esc(line)}</p>`).join("")}
      <p>${esc(state.plan.source)}</p><p>${esc(state.photo.source)}</p><p>${esc(state.priceSource)}</p>`,"修改需求",settingsFromDialog);
  }
  const actions={
    settings:settingsFromDialog,brief,prices,edit:editPoint,calibrate,
    duplicate:()=>{const p=state.points.find(p=>p.code===ui.focus);insert(p.kind,p);},
    delete:()=>commit({...state,points:state.points.filter(p=>p.code!==ui.focus)},"")
  };
  document.addEventListener("click",async e=>{
    const button=e.target.closest("button");
    if (!button || !state) return;
    const {action,view,kind,sample,jump,file}=button.dataset;
    try {
      if (action) actions[action]();
      else if (view) navigate(view);
      else if (kind) insert(kind);
      else if (sample) await openProject(Planner.sample(sample,Images[sample]));
      else if (jump!==undefined) {
        if (!jump) return settings();
        ui.focus=jump;
        navigate("layout");
        editPoint();
      } else if (file) await Delivery.download(file,state,images,result);
      else if (button.id==="apply" && onAccept) await onAccept();
    } catch(error) {notice(error);}
  });
  $("#projects").onclick=projects;
  $("#export").onclick=exportMenu;
  $("#review").onclick=review;
  $("#add").onclick=add;
  $("#undo").onclick=()=>travel(past,future);
  $("#redo").onclick=()=>travel(future,past);
  $("#closeDialog").onclick=close;
  dialog.oncancel=()=>modalId++;
  $("#grid").onclick=()=>{ui.grid=!ui.grid;draw();};
  $("#underlay").onclick=()=>{ui.underlay=!ui.underlay;draw();};
  function zoom(factor) {
    const previous=ui.zoom;
    const x=(board.scrollLeft+board.clientWidth/2)/previous,y=(board.scrollTop+board.clientHeight/2)/previous;
    ui.zoom=factor;
    draw();
    board.scrollLeft=x*factor-board.clientWidth/2;
    board.scrollTop=y*factor-board.clientHeight/2;
  }
  $("#fit").onclick=()=>zoom(1);
  $("#more").onclick=()=>zoom(Math.min(3,ui.zoom+0.5));
  $("#less").onclick=()=>zoom(Math.max(1,ui.zoom-0.5));
  document.addEventListener("keydown",e=>{
    if (dialog.open || !(e.ctrlKey || e.metaKey) || e.key.toLowerCase()!=="z") return;
    e.preventDefault();
    if (e.shiftKey) travel(future,past); else travel(past,future);
  });
  async function init() {
    document.querySelectorAll("[data-icon]").forEach(e=>e.innerHTML=icon(e.dataset.icon));
    try {
      const stored=localStorage.getItem(key);
      if (stored) {
        const restored=Planner.validate(JSON.parse(stored));
        images=await loadImages(restored);
        state=restored;
      }
    } catch {toast("本机草稿读取失败，已切换到样例。可从项目菜单重新导入。");}
    if (!state) {
      state=Planner.sample("indoor",Images.indoor);
      images=await loadImages(state);
    }
    ui.focus=state.points.find(p=>p.kind==="stage")?.code || state.points[0]?.code || "";
    render();
    new ResizeObserver(()=>draw()).observe(board);
  }
  return {init};
})();
Studio.init();
