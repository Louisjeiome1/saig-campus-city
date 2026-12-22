"use strict";

// Pure, metre-based layout and bill of materials. The origin is the upper left of the plan.
const Planner = (() => {
  const billing = typeof module === "undefined" ? Quote : require("./quote.js");
  const kinds = {
    wall:   {name:"主背景", prefix:"A", size:[6,0.45,3], fill:"#5067d8", id:"M01", unit:"㎡", spec:"铝合金桁架 + 哑光喷绘布", price:"85.00"},
    stage:  {name:"舞台", prefix:"B", size:[6,2,0.4], fill:"#3449ae", id:"M02", unit:"㎡", spec:"钢架防滑地台 + 地毯", price:"135.00"},
    chair:  {name:"观众席", prefix:"C", size:[3,1.8,0.82], fill:"#338777", id:"M03", unit:"张", spec:"钢框软垫折叠椅", price:"15.00"},
    desk:   {name:"签到台", prefix:"D", size:[1.8,0.7,0.78], fill:"#cf762e", id:"M04", unit:"套", spec:"折叠桌 + 定制围布", price:"195.00"},
    sign:   {name:"导视牌", prefix:"E", size:[0.65,0.45,1.6], fill:"#b56430", id:"M05", unit:"套", spec:"配重底座 + 双面写真板", price:"145.00"},
    audio:  {name:"音箱", prefix:"F", size:[0.6,0.6,1.4], fill:"#495975", id:"M06", unit:"台", spec:"有源全频箱 + 支架", price:"320.00"},
    stall:  {name:"摊位", prefix:"G", size:[3,3,2.8], fill:"#997042", id:"M07", unit:"套", spec:"钢架防水篷 + 摊桌 + 配重", price:"385.00"},
    block:  {name:"禁放区", prefix:"X", size:[1,1,1], fill:"#9d585e"}
  };
  const modes = {talk:"主题分享会", launch:"品牌开幕式", fair:"创意市集"};
  const round = value => Math.round(value * 100) / 100;
  const capacity = p => Math.floor(round(p.w / 0.6 * 100) / 100) * Math.floor(round(p.d / 0.9 * 100) / 100);
  const validNumber = (n,min,max,integer=false) => Number.isFinite(n) && n >= min && n <= max &&
    (integer ? Number.isInteger(n) : n === round(n));
  const numberRules = {
    width:[5,80], depth:[5,80], edge:[0.2,5], aisle:[0.9,10], front:[0,20],
    people:[1,5000,true], seats:[0,500,true], signs:[0,30,true],
    stalls:[0,40,true], desks:[0,8,true], audio:[0,8,true], clearance:[1.5,30],
    budget:[0,100000000], tax:[0,100]
  };
  const numericText = text => /^\d{1,7}(\.\d{1,2})?$/.test(text);
  const required = (s,max) => typeof s === "string" && !!s.trim() && s.length <= max;
  const inFrame = pair => Array.isArray(pair) && pair.length === 2 && pair.every(v=>Number.isFinite(v) && v>=0 && v<=1);
  function validQuad(points) {
    if (!Array.isArray(points) || points.length!==4 || !points.every(inFrame)) return false;
    const [a,b,c,d] = points;
    if (a[0]>=b[0] || d[0]>=c[0] || a[1]>=d[1] || b[1]>=c[1]) return false;
    return points.every(([x,y],i)=>{
      const [u,v] = points[(i+1)%4], [s,t] = points[(i+2)%4];
      return (u-x)*(t-y) - (v-y)*(s-x) > 0.006;
    });
  }
  function validateBrief(s) {
    if (!s || !required(s.title,40) || !required(s.venue,48) || !Object.hasOwn(modes,s.mode) ||
        !required(s.need,400) || !required(s.priceSource,100)) throw Error("请填写活动名、场地、活动类型、需求与价格来源。");
    for (const [key,limits] of Object.entries(numberRules)) {
      if (!validNumber(s[key],...limits)) throw Error("请核对场地尺寸、数量、税率和预算范围，米数最多保留两位小数。");
    }
    if (s.width < 2*s.edge+s.aisle+1 || s.depth < s.front + s.edge + 1.5 || s.depth < 2*s.edge+1.5)
      throw Error("净宽或净深不足。请缩小边界、通道或前场，入口前至少留 1.5 m。");
    if (!["wall","stage"].every(k=>typeof s[k]==="boolean") || !(s.seats||s.signs||s.stalls||s.desks||s.wall||s.stage||s.audio))
      throw Error("请至少选择一种需要布置的设施。");
  }
  function validatePoint(p) {
    if (!p || !Object.hasOwn(kinds,p.kind) || !new RegExp("^"+kinds[p.kind].prefix+"[0-9]{2,4}$").test(p.code) ||
        !required(p.name,28)) throw Error("点位类型、编号或名称无效。");
    if (![p.x,p.y].every(v=>validNumber(v,-80,160)) || ![p.w,p.d,p.h].every(v=>validNumber(v,0.1,80)))
      throw Error("坐标应在 −80 至 160 m 之间，尺寸应为 0.1 至 80 m，最多两位小数。");
    if (!validNumber(p.qty,1,500,true) || (p.kind!=="chair" && p.qty!==1)) throw Error("请核对点位数量。");
    if (p.kind==="chair" && (p.h!==0.82 || p.qty>capacity(p)))
      throw Error(`按每席 0.6 × 0.9 m，这块区域最多容纳 ${capacity(p)} 席。请调整排布范围或座位数。`);
  }
  function validate(s) {
    validateBrief(s);
    if (s.format!=="SAIG26-v1" || !/^#[a-f0-9]{6}$/i.test(s.color) || !Array.isArray(s.points) || s.points.length>150 ||
        new Set(s.points.map(p=>p.code)).size!==s.points.length) throw Error("项目版本有误、点位重复或超过 150 个。");
    s.points.forEach(validatePoint);
    if (!s.rates) throw Error("缺少价目表。");
    for (const m of Object.values(kinds).filter(m=>m.id)) {
      const r=s.rates[m.id];
      if (!r || !required(r.spec,56) || typeof r.price!=="string" || !numericText(r.price)) throw Error(m.name+" 的材质或单价无效。");
    }
    for (const key of ["photo","plan"]) {
      const item=s[key];
      if (!item || !required(item.source,320) || typeof item.data!=="string" || item.data.length>6500000 ||
          (item.data && !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(item.data)))
        throw Error("项目图片或来源无效，请重新导入。");
    }
    const crop=s.plan.crop;
    if (!Array.isArray(crop) || crop.length!==2 || !crop.every(inFrame) ||
        crop[1][0]-crop[0][0]<0.1 || crop[1][1]-crop[0][1]<0.1 ||
        !validQuad(s.photo.quad) || !validNumber(s.photo.vertical,0.3,2.5)) throw Error("底图或实拍照片的校准参数无效。");
    return s;
  }

  function sample(which,assets) {
    const fair=which==="market";
    const config=fair ? {
      title:"绿荫周末市集", venue:"绿市广场 · 户外区", mode:"fair",
      width:16, depth:20, clearance:8, edge:0.8, aisle:3, front:0,
      people:160, seats:0, desks:1, signs:4, audio:0, stalls:10, wall:false, stage:false,
      need:"160 人流动参观，10 个摊位分列两侧，入口设签到台，4 个导视牌引导逛市。", budget:5800,
      color:"#b94e25", photo:{
        source:"Greenmarket Square lockdown 20200401 · Discott / Wikimedia Commons · CC BY-SA 4.0 · 缩放、叠绘示意",
        quad:[[0.317,0.601],[0.647,0.591],[0.97,0.958],[0.025,0.983]], vertical:0.94
      }
    } : {
      title:"潮汐设计分享会", venue:"光影展厅 · A 区", mode:"talk",
      width:18, depth:12, clearance:5.5, edge:0.6, aisle:2, front:3.8,
      people:80, seats:80, desks:1, signs:4, audio:2, stalls:0, wall:true, stage:true,
      need:"80 人设计分享会，主背景与舞台居中，双区排座，入口签到，4 个导视牌和一对音箱。", budget:7200,
      color:"#2049c4", photo:{
        source:"Empty convention center · Erik Drost / Wikimedia Commons · CC BY 2.0 · 缩放、叠绘示意",
        quad:[[0.26,0.602],[0.534,0.602],[0.842,0.954],[0.024,0.954]], vertical:1.06
      }
    };
    const s={...config, format:"SAIG26-v1", tax:6, priceSource:"场序示例价目表 · 自拟未税人民币单价", rates:{}, points:[]};
    s.plan={source:`自绘${fair?"广场":"展厅"}参考图 · ${s.width} × ${s.depth} m 假设尺寸`,crop:[[0,0],[1,1]],data:assets?.plan || ""};
    s.photo.data=assets?.photo || "";
    for (const {id,spec,price} of Object.values(kinds)) if (id) s.rates[id]={spec,price};
    s.points=generate(s);
    return validate(s);
  }

  function readNeed(need) {
    const result={};
    const input=need.normalize("NFKC").replace(/\s/g,"");
    const patterns={
      people:/(\d+)人/, seats:/(\d+)(?:个|张)?(?:席|座位|椅)/,
      stalls:/(\d+)(?:个|处|顶)?(?:摊位|展位|帐篷)/, desks:/(\d+)(?:个|处|张)?签到/,
      signs:/(\d+)(?:个|处|块|面)?(?:导视|指示牌)/, audio:/(\d+)(?:个|台|只|套)?(?:音箱|音响)/,
      budget:/预算[约为¥￥]?(\d+(?:\.\d+)?)元?/
    };
    for (const [key,re] of Object.entries(patterns)) {
      const match=input.match(re);
      if (match) result[key]=Number(match[1]);
    }
    if (/市集|集市/.test(input)) result.mode="fair";
    else if (/开幕|发布/.test(input)) result.mode="launch";
    else if (/分享|讲座/.test(input)) result.mode="talk";
    if (result.people && result.mode!=="fair" && result.seats==null && !/站立|流动/.test(input)) result.seats=result.people;
    for (const [key,word] of [["stage","舞台"],["wall","背景"],["audio","音响|音箱"],["desks","签到"],["signs","导视"],["seats","座位|座椅"],["stalls","摊位"]]) {
      const bool=["stage","wall"].includes(key);
      if (new RegExp("（?全程站立").test(input) && key==="seats") result.seats=0;
      if (new RegExp("(?:不要|不用|无需|不设|无|取消)(?:主)?(?:"+word+")").test(input)) result[key]=bool?false:0;
      else if (new RegExp(word).test(input) && result[key]==null) result[key]=bool?true:(key==="audio"?2:1);
    }
    return result;
  }
  function route(s) {
    return {x:round((s.width-s.aisle)/2), y:s.front,w:s.aisle,d:round(s.depth-s.front)};
  }
  function overlaps(a,b,gap=0) {
    return a.x < b.x+b.w+gap-1e-7 && b.x < a.x+a.w+gap-1e-7 &&
           a.y < b.y+b.d+gap-1e-7 && b.y < a.y+a.d+gap-1e-7;
  }
  function inBounds(p,s) {
    const edge=p.kind==="block"?0:s.edge;
    return p.x>=edge && p.y>=edge && round(p.x+p.w)<=round(s.width-edge) && round(p.y+p.d)<=round(s.depth-edge);
  }
  function nextPoint(points,kind,changes={}) {
    const {prefix,name,size:[w,d,h]}=kinds[kind];
    let i=1;
    const code=()=>prefix+String(i).padStart(2,"0");
    while (points.some(p=>p.code===code())) i++;
    return {kind,code:code(),name,x:0,y:0,w,d,h,qty:kind==="chair"?10:1,...changes};
  }

  // Search from the desired anchor in 25 cm increments, respecting obstacles and the entry lane.
  function findSpace(s,points,p,x,y,limits={}) {
    const left=limits.left??s.edge, right=round((limits.right??s.width-s.edge)-p.w);
    const top=limits.top??s.edge, bottom=round((limits.bottom??s.depth-s.edge)-p.d);
    if (right<left || bottom<top) return false;
    const clamp=(v,min,max)=>round(Math.min(max,Math.max(min,v)));
    const x0=clamp(x,left,right), y0=clamp(y,top,bottom), lane=route(s);
    const allowed=()=>!overlaps(lane,p) && !points.some(other=>overlaps(other,p,0.12));
    p.x=x0; p.y=y0;
    if (allowed()) return true;
    let best=Infinity, location;
    for (let dx=0;dx<=Math.max(right-x0,x0-left)+0.25 && dx<=best+0.25;dx+=0.25) {
      for (const px of new Set([clamp(x0-dx,left,right),clamp(x0+dx,left,right)])) {
        p.x=px;
        for (let dy=0;dy<=Math.max(bottom-y0,y0-top)+0.25 && dy<=best+0.25;dy+=0.25) {
          for (const py of new Set([clamp(y0-dy,top,bottom),clamp(y0+dy,top,bottom)])) {
            p.y=py;
            const score=Math.abs(px-x0)+Math.abs(py-y0);
            if (score<best && allowed()) {best=score; location={x:px,y:py};}
          }
        }
      }
    }
    if (location) Object.assign(p,location);
    return !!location;
  }
  function generate(s) {
    validateBrief(s);
    const points=s.points.filter(p=>p.kind==="block");
    const center=s.width/2, lane=route(s), left=lane.x, right=lane.x+lane.w;
    const half=left-s.edge;
    function place(kind,x,y,changes={},limits={}) {
      const p=nextPoint(points,kind,changes);
      if (points.length<150 && findSpace(s,points,p,x,y,limits)) points.push(p);
    }
    const span=round(Math.max(2,Math.min(s.mode==="launch"?10:8,(s.width-2*s.edge)*0.44)));
    let y=s.edge;
    if (s.wall) {
      place("wall",center-span/2,y,{w:span,h:round(Math.min(s.clearance,3.2,span*0.48))},{bottom:s.front});
      y+=0.65;
    }
    if (s.stage) {
      const d=round(Math.max(1,Math.min(s.mode==="launch"?3:2,s.front-y-0.3)));
      place("stage",center-span/2,y,{w:span,d},{bottom:s.front});
    }
    for (let i=0;i<s.audio;i++) {
      const x=i%2?center+span/2+0.6:center-span/2-1.2;
      place("audio",x,s.edge+1+Math.floor(i/2));
    }
    for (let side=0;side<2;side++) {
      const qty=side?Math.floor(s.seats/2):Math.ceil(s.seats/2);
      if (!qty) continue;
      const maxCols=Math.floor((half-0.3)/0.6);
      const rows=Math.floor((s.depth-Math.max(s.front,s.edge)-s.edge-0.6)/0.9);
      if (maxCols<1 || rows<1) continue;
      const columns=Math.min(maxCols,qty,Math.max(Math.ceil(Math.sqrt(qty*1.45)),Math.ceil(qty/rows)));
      const w=round(columns*0.6), d=round(Math.ceil(qty/columns)*0.9);
      const x=side?right+0.3:left-w-0.3;
      place("chair",x,Math.max(s.front,s.edge)+0.65,{qty,w,d,name:side?"右侧观众席":"左侧观众席"},
        {top:round(Math.max(s.edge,s.front)),left:side?round(right):s.edge,right:side?s.width-s.edge:left});
    }
    for (let i=0;i<s.desks;i++) {
      place("desk",i%2?right+0.7:left-2.5,s.depth-s.edge-1.2-Math.floor(i/2));
    }
    const pairs=Math.ceil(s.stalls/2);
    const pitch=Math.min(4,(s.depth-s.edge*2-2.5-Math.max(0,s.front-s.edge))/pairs);
    for (let i=0;i<s.stalls;i++) {
      const x=i%2?right+(half-3)/2:s.edge+(half-3)/2;
      place("stall",x,Math.max(s.edge,s.front)+Math.floor(i/2)*pitch,{name:"市集摊位 "+(i+1)},{top:Math.max(s.edge,s.front)});
    }
    for (let i=0;i<s.signs;i++) {
      const row=Math.floor(i/2);
      const py=s.depth-s.edge-0.7-row*(s.depth-2*s.edge-1.4)/Math.max(1,Math.ceil(s.signs/2)-1);
      place("sign",i%2?s.width-s.edge-1.15:s.edge+0.5,py);
    }
    return points;
  }

  function counts(s) {
    const result=Object.fromEntries(Object.keys(kinds).map(key=>[key,0]));
    for (const p of s.points) result[p.kind]+=p.qty;
    return result;
  }
  function review(s) {
    const issues=[];
    const flag=(message,...points)=>issues.push({message,codes:points.map(p=>p.code)});
    const lane=route(s);
    s.points.forEach((p,i)=>{
      if (!inBounds(p,s)) flag(p.code+" 超出可放范围，请内移或减小尺寸",p);
      if (overlaps(p,lane)) flag(p.code+" 占用入口主通道",p);
      if (p.kind!=="block" && p.h>s.clearance) flag(p.code+" 超出场地净高",p);
      for (const other of s.points.slice(0,i)) {
        if (overlaps(p,other)) flag(other.code+" 与 "+p.code+" 重叠",other,p);
      }
    });
    const actual=counts(s);
    for (const [kind,n] of Object.entries({wall:+s.wall,stage:+s.stage,chair:s.seats,sign:s.signs,desk:s.desks,audio:s.audio,stall:s.stalls})) {
      if (actual[kind]<n) flag(`${kinds[kind].name}缺 ${n-actual[kind]}，已布 ${actual[kind]} / 需求 ${n}，请调整空间或需求`);
    }
    return issues;
  }
  function describe(p) {
    return p.kind==="chair" ? "0.46 × 0.50 × 0.82 m / 张" : `${p.w} × ${p.d} × ${p.h} m`;
  }
  function quote(s) {
    const prices=Object.values(kinds).filter(m=>m.id).map(m=>({
      id:m.id, name:m.name+" · "+s.rates[m.id].spec,unit:m.unit,price:s.rates[m.id].price
    }));
    const items=s.points.filter(p=>p.kind!=="block");
    const points=items.map(p=>({
      code:p.code,name:p.name,material:kinds[p.kind].id,qty:String(p.qty),
      width:String(p.kind==="chair"?0.46:p.w),height:String(p.kind==="wall"?p.h:p.kind==="chair"?0.5:p.d)
    }));
    const project={
      format:"SAIG27-v1",title:s.title,number:"SAIG26-"+s.mode.toUpperCase(),tax:String(s.tax),baseTax:String(s.tax),
      originalUpper:"",originalTotal:"",prices,points,lines:points.map(p=>billing.rowFrom(p,prices))
    };
    const result=billing.calculate(project);
    return {...result,items,project};
  }
  function summary(s) {
    const n=counts(s);
    const arrangement=s.points.filter(p=>["wall","stage","desk","chair","stall"].includes(p.kind)).map(p=>p.code+" "+p.name);
    const seating=n.chair?`安排 ${n.chair} 席，${Math.max(0,s.people-n.chair)} 人按流动参与计。`:"按流动参与规划。";
    const main=n.stall?`沿两侧浏览 ${n.stall} 个摊位`:(n.chair?"按座区入席":"前往活动区");
    return [
      `${modes[s.mode]}预计 ${s.people} 人。${seating}${arrangement.length? "主要点位为 "+arrangement.join("、")+"。":""}`,
      `由图下方入场，${n.desk?"在 "+s.points.filter(p=>p.kind==="desk").map(p=>p.code).join("、")+" 签到后，":""}${main}。主通道净宽 ${s.aisle} m，周边留空 ${s.edge} m，净高 ${s.clearance} m。`,
      `先放线标出禁放区和通道，再搭建${n.stage?"舞台与":""}主体，最后摆放小件。${n.stall?"核实棚架配重、风况及雨天撤场安排。":""}${n.audio?"音箱试音并检查线缆防绊。":""}请现场复核尺寸、承重、疏散与审批要求。`
    ];
  }
  return {kinds,modes,numberRules,round,capacity,route,overlaps,validate,validatePoint,validateBrief,validQuad,sample,
    readNeed,generate,findSpace,nextPoint,counts,review,describe,quote,summary};
})();
if (typeof module!=="undefined") module.exports=Planner;
