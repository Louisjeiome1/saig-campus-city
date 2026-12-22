/* 日记原图与本地下载共用一张 1200 × 1680 画布。 */
function drawPoster(canvas, diary) {
  canvas.width = 1200;
  canvas.height = 1680;
  const ctx = canvas.getContext('2d');
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const {mood, events} = diary;
  const p = Painting.palettes[mood];
  const {shape,gradient,box,ellipse,local} = Painting.pen(ctx);
  const sans = '"Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", sans-serif';
  const brush = '"STKaiti", "KaiTi", "Kaiti SC", ' + sans;
  function line(text, x, y, size, color, weight=500, family=sans, align='left') {
    ctx.fillStyle=color;
    ctx.font=weight+' '+size+'px '+family;
    ctx.textAlign=align;
    ctx.textBaseline='middle';
    ctx.fillText(text,x,y);
  }
  function pill(x,y,w,h,fill,stroke) {
    ctx.beginPath();
    ctx.roundRect(x,y,w,h,h/2);
    ctx.fillStyle=fill;
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle=stroke;
      ctx.lineWidth=2;
      ctx.stroke();
    }
  }
  box(0,0,1200,1680,p.paper);
  ctx.drawImage(Painting.landscape(mood),-329,0,1800,650);
  box(0,0,1200,510,gradient(0,0,0,510,'#ffffff73','#ffffff00'));
  local(837,548,1.13,()=>Painting.splash(ctx,mood));
  local(830,363,1,()=>ctx.drawImage(Painting.paperBoat(mood),-320,-202,640,419),-.11);
  Painting.bubble(ctx,552,254,18);
  Painting.bubble(ctx,585,214,9);
  Painting.bubble(ctx,1110,348,26);
  Painting.spark(ctx,564,157,23,p.scarf[2]);
  Painting.spark(ctx,595,132,10);
  Painting.spark(ctx,987,189,16);
  line('豚豚日记',76,82,46,p.ink,900);
  pill(295,53,168,58,'#ffffffb8');
  line(diary.moodName,379,83,32,p.accent,700,sans,'center');
  line(diary.date.replaceAll('-','.'),1120,83,36,p.ink,700,sans,'right');
  local(67,212,.95,()=>{
    shape('M0 148 Q190 114 410 132 Q450 139 397 143 L136 155 Q44 166 0 148',p.scarf[1]);
    line(diary.title.slice(0,3),0,0,104,p.ink,900,brush);
    line(diary.title.slice(3),0,111,104,p.ink,900,brush);
  },-.04);
  shape('M0 603 Q230 562 481 597 Q860 652 1200 568 L1200 1680 L0 1680Z','#ffffffc7');
  shape('M0 619 C310 541 695 728 1200 589 L1200 1680 H0Z',p.paper);
  line(diary.job,82,710,63,p.ink,800);
  line('下个上课日  /  '+diary.place,84,791,36,p.ink,500);
  local(981,730,1,()=>{
    const color=diary.agreement?p.accent:'#996045';
    pill(-139,-53,278,106,'#ffffff99',color);
    ctx.setLineDash([6,7]);
    pill(-129,-43,258,86,'#ffffff00',color);
    ctx.setLineDash([]);
    line(diary.status,0,3,47,color,900,brush,'center');
  },-.10);
  line(diary.opening,84,866,40,p.ink,700,brush);
  line(diary.reply,84,921,35,p.ink,600,brush);
  const space=Math.min(112,400/(events.length-1));
  const first=1000;
  const last=first+space*(events.length-1);
  box(105,first,3,last-first,'#b1ccd1');
  events.forEach((event,i)=>{
    const y=first+i*space;
    ellipse(106,y,11,11,p.paper);
    ellipse(106,y,8,8,event.speaker==='me'?p.accent:p.scarf[2]);
    const later = event.at.slice(0,10) !== diary.date;
    if (later) line(event.at.slice(5,10),142,y-18,25,p.accent,500);
    line(event.at.slice(11,16),142,later?y+16:y,32,p.accent,600);
    line(event.label,312,y,36,p.ink,700);
    line(event.detail,581,y,38,p.ink,500);
    if(i<events.length-1) {
      ctx.setLineDash([6,8]);
      shape('M141 '+(y+space/2)+' H1110',null,'#a0bec380',2);
      ctx.setLineDash([]);
    }
  });
  if(events.length<5) {
    const y=(last+1470)/2;
    local(964,y+6,events.length===4?.72:.93,()=>{
      shape('M-760 19 C-601 -67 -514 120 -409 5 C-355 -77 -465 -71 -434 -10 C-385 58 -223 1 -137 -19',
        null,p.hills[1],3.5);
      shape('M-142 -20 L33 -73 L-19 47 L-66 -6 L-99 16 L-93 -7Z',p.scarf[1],p.scarf[3],3);
      shape('M-140 -20 L33 -73 L-93 -7 L-99 16 L-66 -6 L33 -73',p.scarf[0],p.scarf[3],2);
      Painting.spark(ctx,58,-13,14,p.scarf[2]);
      Painting.spark(ctx,39,28,8,p.accent);
    });
  }
  pill(74,1476,1052,103,p.hills[0]+'52');
  line(diary.ending,600,1529,39,p.ink,800,brush,'center');
  line('虚拟校园 · 虚拟积分',82,1629,27,p.ink);
  line('纸船与江景 · AI 辅助绘制',1118,1629,27,p.ink,500,sans,'right');
}

function pngWithMark(buffer, id) {
  // 在 IHDR 后写入带 CRC 的本地生成标记，与图内可见说明同时保留。
  const mark = {Label:'1',ContentProducer:'SAIG-16',ProduceID:'diary-'+id,
    ReservedCode1:'',ContentPropagator:'SAIG-16',PropagateID:'diary-'+id,ReservedCode2:''};
  const payload = new TextEncoder().encode('tEXtAIGC\0'+JSON.stringify(mark));
  const chunk = new Uint8Array(8+payload.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0,payload.length-4);
  chunk.set(payload,4);
  let crc = 0xffffffff;
  for (const byte of payload) {
    crc ^= byte;
    for (let k=0;k<8;k++) crc = (crc>>>1) ^ (crc&1 ? 0xedb88320 : 0);
  }
  view.setUint32(4+payload.length,crc^0xffffffff);
  return new Blob([buffer.slice(0,33),chunk,buffer.slice(33)],{type:'image/png'});
}

async function downloadPoster(canvas, diary) {
  const blob = await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
  if (!blob) throw new Error('图片生成失败，请重试。');
  const url=URL.createObjectURL(pngWithMark(await blob.arrayBuffer(),diary.id));
  const link=document.createElement('a');
  link.download='豚豚日记-'+diary.moodName+'-'+diary.job+'-'+diary.id+'.png';
  link.href=url;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}
