"use strict";

const Delivery = (() => {
  const escape=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const cash=value=>value==null?"待核算":"¥ "+Quote.money(value);
  function budget(s,q) {
    if (q.gross==null || !s.budget) return "<small>未设预算或待核算</small>";
    const cap=BigInt(Math.round(s.budget*100)), over=q.gross>cap;
    return `<div class="meter"><span style="width:${Math.min(100,Number(q.gross*1000n/cap)/10)}%;background:${over?"#bb3434":"#388576"}"></span></div>
      <small class="${over?"problem":""}">预算 ${cash(cap)}　${over?"超出 "+cash(q.gross-cap):"剩余 "+cash(cap-q.gross)}</small>`;
  }
  const headers=["点位","名称","材质与规格","宽 × 深 × 高","件数","计费量","单位","未税单价（元）","小计（元）"];
  function rows(s,q) {
    return q.items.map((p,i)=>{
      const r=q.entries[i];
      return [p.code,p.name,s.rates[r.material.id].spec,Planner.describe(p),p.qty,r.byArea?Quote.area(r.size):String(p.qty),
        r.material.unit,Quote.money(r.price,false),Quote.money(r.amount,false)];
    });
  }
  function table(head,lines) {
    const header=head.map(x=>`<th>${escape(x)}</th>`).join("");
    const body=lines.map(row=>`<tr>${row.map((x,i)=>`<td data-label="${head[i]}">${escape(x)}</td>`).join("")}</tr>`).join("");
    return `<table><thead><tr>${header}</tr></thead><tbody>${body}</tbody></table>`;
  }
  function bill(s,q) {
    if (q.issues.length) return `<p class="problem">${escape(q.issues[0].text)}</p>`;
    const detail=rows(s,q).map(([code,name,spec,size,qty,measure,unit,price,amount])=>
      [code+" "+name,spec,size,qty,measure+" "+unit,price,amount]);
    return `<div class="summary"><div>未税金额<b>${cash(q.net)}</b></div><div>税额（${s.tax}%）<b>${cash(q.tax)}</b></div>
      <div>含税合计<b>${cash(q.gross)}</b></div></div>
      <div class="capital">人民币${q.capital}</div>
      ${table(["点位","材质与规格","宽 × 深 × 高","件数","计费量","单价 / 元","小计 / 元"],detail)}
      <p>${escape(s.priceSource)}。主背景按宽 × 高、舞台按宽 × 深计面积，其他物料按件数计价。每行四舍五入到分，再汇总计税。</p>`;
  }
  function csv(lines) {
    const cell=value=>{
      const raw=String(value);
      const safe=typeof value==="string" && /^[\s]*[=+\-@]/.test(raw)?"'"+raw:raw;
      return '"'+safe.replaceAll('"','""')+'"';
    };
    return "\ufeff"+lines.map(row=>row.map(cell).join(",")).join("\r\n");
  }
  function spreadsheet(s,q,prices) {
    const lines=[[s.title,s.venue],["价格来源",s.priceSource],["单位","人民币，尺寸为米。背景按宽×高，舞台按宽×深计面积。"]];
    const all=[headers,...rows(s,q)];
    lines.push(...(prices?all:all.map(row=>row.slice(0,7))));
    if (prices) {
      for (const [title,cents] of [["未税合计",q.net],["税额 "+s.tax+"%",q.tax],["含税合计",q.gross]])
        lines.push([title,...Array(7).fill(""),Quote.money(cents,false)]);
      lines.push(["大写","人民币"+q.capital]);
    }
    return csv(lines);
  }
  function photoLicense(s) {
    const licenses = [
      ["indoor", "Empty_convention_center", "by/2.0", "CC BY 2.0"],
      ["market", "Greenmarket_Square_lockdown_20200401", "by-sa/4.0", "CC BY-SA 4.0"],
    ];
    for (const [key, title, path, license] of licenses) {
      if (s.photo.data !== Images[key].photo.data) continue;
      return ' · <a href="https://commons.wikimedia.org/wiki/File:' + title + '.jpg">原图与作者</a> · ' +
        '<a href="https://creativecommons.org/licenses/' + path + '/">本合成图沿用 ' + license + '</a>';
    }
    return "";
  }
  function report(s,images,q) {
    const plan=Drawing.planFile(s,images.plan).toDataURL("image/png");
    const photo=Drawing.effect(s,images.photo).toDataURL("image/jpeg",0.935);
    const positions=s.points.map(p=>[p.code,p.name,p.x,p.y,p.w,p.d,p.h,p.kind==="block"?"禁放":p.qty]);
    return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width,initial-scale=1">
      <title>${escape(s.title)} · 布置方案</title>
      <style>
      *{box-sizing:border-box}body{margin:auto;max-width:1060px;color:#1e304f;font:15px/1.7 "Microsoft YaHei",sans-serif;background:#eaf0f7}
      section{padding:4%;margin:22px 0;background:white;overflow:auto}
      h1{font-size:32px;margin:0}h2{margin:0 0 14px;color:#294eb8;font-size:24px}
      img{display:block;width:100%;max-height:770px;object-fit:contain}p,small,h1,h2{overflow-wrap:anywhere}small{display:block;margin:12px 0;color:#455974}
      table{border-collapse:collapse;width:100%;font-size:13px}td,th{text-align:left;border-bottom:1px solid #dae3ef;padding:9px 6px;overflow-wrap:anywhere}
      th{color:#36486c;background:#edf2fa}td:first-child{font-weight:bold}
      .summary{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;background:#eaf1ff;padding:2% 3%}
      .summary b{display:block;font-size:20px}.capital{margin:12px 0;text-align:right}.problem{color:#ad2222}
      @media screen and (max-width:660px){section{margin:8px 0}thead{display:none}tr{display:block;border-top:2px solid #ccd5e1;margin:6px 0}td{display:flex;justify-content:space-between;gap:12px}td:before{content:attr(data-label);color:#52678b;flex:none}}
      @page{size:A4;margin:14mm}
      @media print{body{background:white;font-size:10pt}section{padding:0;margin:0;overflow:visible;break-before:page}section:first-child{break-before:auto}
      img{max-height:206mm}td,th{font-size:8.5pt;padding:5px 3px}tr,.summary{break-inside:avoid}h2{font-size:18pt}a{color:inherit}}
      </style></head><body>
      <section><h1>${escape(s.title)}</h1><p>${escape(s.venue)}　${s.width} × ${s.depth} m　${s.people} 人　含税 ${cash(q.gross)}</p>
      <h2>布置方案</h2><p>${escape(s.need)}</p>${Planner.summary(s).map(line=>`<p>${escape(line)}</p>`).join("")}
      ${budget(s,q)}<p>${escape(s.priceSource)}</p></section>
      <section><h2>点位图</h2><img src="${plan}" alt="米制点位图"><small>${escape(s.plan.source)}。每格 1 m，绿色为入口通道，虚线为留边。</small></section>
      <section><h2>放线坐标</h2><p>尺寸单位为米，场地左上为原点，X 向右，Y 向下。标注各占地矩形的左上角。前场深 ${s.front} m。</p>
      ${table(["编号","点位","X","Y","宽","深","高","数量"],positions)}
      <small>座区为整体占地，按每席 0.6 × 0.9 m 排布。禁放区只作避让标记。</small></section>
      <section><h2>布置效果图 · 示意</h2><img src="${photo}" alt="照片叠绘效果示意"><small>${escape(s.photo.source)}${photoLicense(s)}。按平面点位与地面四角投影叠绘，高度、光影及遮挡为示意。</small></section>
      <section><h2>物料清单与报价单</h2>${bill(s,q)}</section></body></html>`;
  }
  async function download(type,s,images,q) {
    let blob,suffix;
    if (type==="project" || type==="audit") {
      const data=type==="project"?s:q.project;
      blob=new Blob([JSON.stringify(data,null,2)],{type:"application/json"});
      suffix=type==="project"?"场序项目.json":"SAIG27核价.json";
    } else if (type==="plan" || type==="effect") {
      const canvas=type==="plan"?Drawing.planFile(s,images.plan):Drawing.effect(s,images.photo);
      blob=await new Promise(resolve=>canvas.toBlob(resolve,type==="plan"?"image/png":"image/jpeg",0.935));
      suffix=type==="plan"?"点位图.png":"效果图-示意.jpg";
    } else if (type==="report") {
      blob=new Blob([report(s,images,q)],{type:"text/html;charset=utf-8"});
      suffix="完整方案.html";
    } else {
      blob=new Blob([spreadsheet(s,q,type==="quote")],{type:"text/csv;charset=utf-8"});
      suffix=type==="quote"?"报价单.csv":"物料清单.csv";
    }
    if (!blob) throw Error("导出失败，请减小图片后重试。");
    const a=document.createElement("a");
    a.href=URL.createObjectURL(blob);
    a.download=s.title.replace(/[\\/:*?"<>|]/g,"_")+"-"+suffix;
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  }
  return {escape,cash,budget,bill,download};
})();
