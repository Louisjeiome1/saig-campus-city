"use strict";

const Drawing = (() => {
  const font='"Inter","Microsoft YaHei","PingFang SC",sans-serif';
  const {kinds,route}=Planner;
  function surface(width,height) {
    const canvas=document.createElement("canvas");
    canvas.width=Math.round(width);
    canvas.height=Math.round(height);
    return canvas;
  }
  function line(ctx,pts,color,width=1,dash=[]) {
    ctx.beginPath();
    ctx.moveTo(...pts[0]);
    for (const point of pts.slice(1)) ctx.lineTo(...point);
    ctx.strokeStyle=color;
    ctx.lineWidth=width;
    ctx.setLineDash(dash);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  function polygon(ctx,pts,color) {
    ctx.fillStyle=color;
    ctx.beginPath();
    ctx.moveTo(...pts[0]);
    for (const point of pts.slice(1)) ctx.lineTo(...point);
    ctx.closePath();
    ctx.fill();
  }
  function rect(ctx,x,y,w,h,r,fill,stroke,width=1) {
    ctx.beginPath();
    ctx.roundRect(x,y,w,h,Math.max(0,r));
    if (fill) {ctx.fillStyle=fill;ctx.fill();}
    if (stroke) {ctx.lineWidth=width;ctx.strokeStyle=stroke;ctx.stroke();}
  }
  function label(ctx,text,x,y,size,color="#17263f",weight=600,align="center",limit=3000) {
    ctx.font=`${weight} ${size}px ${font}`;
    ctx.fillStyle=color;
    ctx.textAlign=align;
    ctx.textBaseline="middle";
    ctx.fillText(text,x,y,limit);
  }
  function chairs(p) {
    const result=[];
    const columns=Math.max(1,Math.floor((p.w+0.0001)/0.6));
    const rows=Math.ceil(p.qty/columns);
    for (let i=0;i<p.qty;i++) {
      const count=Math.min(columns,p.qty-Math.floor(i/columns)*columns);
      result.push([p.x+(p.w-count*0.6)/2+(i%columns)*0.6+0.07,p.y+(p.d-rows*0.9)/2+Math.floor(i/columns)*0.9+0.2]);
    }
    return result;
  }
  function gridBox(width,height,s) {
    const margin=Math.max(23,Math.min(54,width*0.066,height*0.095));
    const unit=Math.min((width-margin*2)/s.width,(height-margin*2)/s.depth);
    return {ox:(width-unit*s.width)/2,oy:(height-unit*s.depth)/2,unit,margin};
  }
  function drawPlan(ctx,s,image,width,height,{focus="",bad=[],grid=true,underlay=true}={}) {
    const view=gridBox(width,height,s);
    const {ox,oy,unit:u,margin}=view, w=s.width*u,h=s.depth*u;
    const ink="#314565", blue="#3159d4", green="#107967", small=Math.max(9,Math.min(14,margin*0.29));
    const edge=s.edge*u;
    ctx.save();
    ctx.clearRect(0,0,width,height);
    ctx.translate(ox,oy);
    ctx.save();
    ctx.shadowColor="#1d345321";ctx.shadowBlur=18;ctx.shadowOffsetY=6;
    ctx.fillStyle="#fff";ctx.fillRect(0,0,w,h);ctx.restore();
    const [a,b]=s.plan.crop;
    if (underlay && image) {
      ctx.drawImage(image,a[0]*image.width,a[1]*image.height,(b[0]-a[0])*image.width,(b[1]-a[1])*image.height,0,0,w,h);
    } else {
      rect(ctx,0,0,w,h,0,"#fff","#79869b",1.5);
    }
    if (grid) {
      for (let i=1;i<s.width;i++) line(ctx,[[u*i,0],[u*i,h]],i%5?"#73839b28":"#73839b46",0.8);
      for (let i=1;i<s.depth;i++) line(ctx,[[0,u*i],[w,u*i]],i%5?"#73839b28":"#73839b46",0.8);
    }
    function dimension(length,offset,text) {
      line(ctx,[[0,offset],[length,offset]],"#8999ad",0.9);
      for (const x of [0,length]) {
        line(ctx,[[x,offset-5],[x,offset+5]],ink,1.2);
        line(ctx,[[x,offset+4],[x,-3]],"#a4b2c4",0.8);
      }
      const tag=small*5.5;
      rect(ctx,(length-tag)/2,offset-small*0.9,tag,small*1.8,4,"#f0f4f9");
      label(ctx,text,length/2,offset+0.5,small,ink);
    }
    dimension(w,-margin*0.49,s.width+" m");
    ctx.save();ctx.translate(0,h);ctx.rotate(-Math.PI/2);dimension(h,-margin*0.49,s.depth+" m");ctx.restore();
    ctx.fillStyle="#7389ac14";
    ctx.beginPath();ctx.rect(0,0,w,h);ctx.rect(edge,edge,w-2*edge,h-2*edge);ctx.fill("evenodd");
    ctx.strokeStyle="#8596ae";ctx.setLineDash([4,4]);ctx.lineWidth=1;
    ctx.strokeRect(edge,edge,w-edge*2,h-edge*2);ctx.setLineDash([]);
    const lane=route(s),lx=lane.x*u, ly=lane.y*u, lw=lane.w*u;
    rect(ctx,lx,ly,lw,h-ly,2,"#cbefe1a8");
    for (const x of [lx,lx+lw]) line(ctx,[[x,ly],[x,h]],"#50a18e",1.2,[5,4]);
    for (const t of [0.12,0.84]) {
      const y=ly+(h-ly)*t,m=Math.min(7,lw*0.22);
      line(ctx,[[w/2-m,y+m/2],[w/2,y-m/2],[w/2+m,y+m/2]],green,1.7);
    }
    ctx.save();ctx.translate(w/2,ly+(h-ly)*0.48);ctx.rotate(-Math.PI/2);
    label(ctx,`主通道   ${s.aisle} m`,0,0,Math.min(lw*0.6,small),green,600,"center",(h-ly)*0.56);ctx.restore();
    label(ctx,"↑  入口",w/2,h+margin*0.46,small,green,700);
    const step=u*([1,2,5,10].find(m=>m*u>36)||10);
    if (step<w*0.34) {
      const y=h+margin*0.48;
      line(ctx,[[0,y-4],[0,y],[step,y],[step,y-4]],ink,1.5);
      label(ctx,Math.round(step/u)+" m",step+5,y-2,small*0.9,ink,500,"left");
    }
    for (const p of [...s.points].sort((a,b)=>Number(a.code===focus)-Number(b.code===focus))) {
      const x=p.x*u,y=p.y*u,pw=p.w*u,ph=p.d*u;
      const selected=focus===p.code, warn=bad.includes(p.code);
      const color=warn?"#c43a39":kinds[p.kind].fill;
      const size=Math.max(8,Math.min(14,small,Math.max(10,ph*0.62)));
      ctx.save();
      ctx.translate(x,y);
      rect(ctx,0,0,pw,ph,Math.min(3,u*0.07),color+(p.kind==="wall"||p.kind==="audio"?"ff":"20"),color,1.25);
      if (p.kind==="chair") {
        for (const [cx,cy] of chairs(p)) {
          const xx=(cx-p.x)*u,yy=(cy-p.y)*u;
          rect(ctx,xx,yy,u*0.46,u*0.5,0.09*u,color+"b0",color,0.7);
          rect(ctx,xx,yy+u*0.39,u*0.46,u*0.11,0.05*u,color);
        }
      }
      if (p.kind==="stall" || p.kind==="block") {
        line(ctx,[[0,0],[pw,ph]],color+"80");
        line(ctx,[[pw,0],[0,ph]],color+"80");
      }
      if (p.kind==="stage") {
        for (let t=u;t<pw;t+=u) line(ctx,[[t,0],[t,ph]],color+"28");
        line(ctx,[[0,ph-2],[pw,ph-2]],color,2);
      }
      const title=`${p.code}  ${p.name}${p.kind==="chair"?" · "+p.qty+" 席":""}`;
      if (["wall","desk","stage","stall","chair","block"].includes(p.kind) && pw>size*3.6 && ph>=size*1.1) {
        const short=pw<size*7?p.code:title;
        if (p.kind==="chair" || p.kind==="stall") {
          const tw=Math.min(pw-4,size*(short.length*0.86+1.5));
          rect(ctx,(pw-tw)/2,ph/2-size*0.97,tw,size*1.94,4,color);
        }
        const details=p.kind==="stage" && ph>size*3;
        label(ctx,short,pw/2,ph/2-(details?size*0.72:0),size,["stage","desk","block"].includes(p.kind)?color:"#fff",700,"center",pw-4);
        if (details) label(ctx,`${p.w} × ${p.d} m`,pw/2,ph/2+size*0.78,size*0.89,color,500,"center",pw-4);
      } else {
        if (p.kind==="audio") {
          for (const ratio of [0.28,0.68]) {
            ctx.beginPath();ctx.arc(pw/2,ph*ratio,Math.min(pw,ph)*0.15,0,Math.PI*2);ctx.strokeStyle="#fff";ctx.stroke();
          }
        } else if (p.kind==="sign") label(ctx,p.x<s.width/2?"→":"←",pw/2,ph/2,Math.min(ph,16),color,700,"center",pw);
        if (pw>5 || selected) {
          const below=y<h/2;
          const tagY=below?ph+size*0.85:-size*0.85;
          rect(ctx,pw/2-size*1.45,tagY-size*0.62,size*2.9,size*1.24,3,"#fffffff0");
          label(ctx,p.code,pw/2,tagY,size*0.88,color);
        }
      }
      if (selected || warn) {
        const tint=warn?"#d33232":blue;
        rect(ctx,-3,-3,pw+6,ph+6,3,null,tint,1.7);
        for (const dx of [-3,pw+3]) for (const dy of [-3,ph+3]) rect(ctx,dx-2.5,dy-2.5,5,5,1,"white",tint,1.4);
      }
      ctx.restore();
    }
    ctx.restore();
    return view;
  }

  // Map the ground rectangle to a photographed quadrilateral using a planar homography.
  // Approximate the vertical vanishing point at infinity. The user sets a height factor.
  function projection(s,width,height) {
    const [[ax,ay],[bx,by],[cx,cy],[dx,dy]]=s.photo.quad.map(([x,y])=>[x*width,y*height]);
    const sx=ax-bx+cx-dx, sy=ay-by+cy-dy;
    const det=(bx-cx)*(dy-cy)-(dx-cx)*(by-cy);
    const g=(sx*(dy-cy)-(dx-cx)*sy)/det;
    const h=((bx-cx)*sy-sx*(by-cy))/det;
    const vertical=Math.hypot(bx-ax,by-ay)/s.width*s.photo.vertical;
    return (x,y,z=0)=>{
      const u=x/s.width,v=y/s.depth,k=1+g*u+h*v;
      return [((bx-ax+g*bx)*u+(dx-ax+h*dx)*v+ax)/k,
        ((by-ay+g*by)*u+(dy-ay+h*dy)*v+ay-vertical*z)/k];
    };
  }
  function banner(s,p) {
    const canvas=surface(1200,Math.min(1600,Math.max(240,1200*p.h/p.w)));
    const c=canvas.getContext("2d"),w=canvas.width,h=canvas.height;
    const gradient=c.createLinearGradient(0,0,w,h);
    gradient.addColorStop(0,"#10233f"); gradient.addColorStop(0.64,s.color);gradient.addColorStop(1,"#9ddae6");
    c.fillStyle=gradient;c.fillRect(0,0,w,h);
    for (let i=0;i<42;i++) {
      c.beginPath();
      c.moveTo(0,h*(0.68+i*0.011));c.bezierCurveTo(w*0.54,h*1.5,w*0.75,h*(0.38-i*0.012),w,h*(0.46+i*0.009));
      c.strokeStyle="rgba(193,246,255,0.54)";c.lineWidth=2;c.stroke();
    }
    c.fillStyle="#ffe08e";c.beginPath();c.arc(w*0.81,h*0.28,Math.min(h*0.135,112),0,2*Math.PI);c.fill();
    label(c,s.title,70,h*0.42,Math.min(126,h*0.23),"white",700,"left",812);
    label(c,Planner.modes[s.mode]+"   /   "+s.venue,76,h*0.62,Math.min(42,h*0.09),"#ebf7ff",500,"left",730);
    return canvas;
  }
  function paintObject(ctx,project,s,p) {
    const {x,y,w,d,h,kind}=p;
    const at=(dx,dy,z=0)=>project(x+dx,y+dy,z);
    const poly=(color,...pts)=>polygon(ctx,pts.map(v=>at(...v)),color);
    const scale=Math.max(0.4,Math.abs(at(1,0)[0]-at(0,0)[0]));
    const rod=(a,b,width,color)=>line(ctx,[at(...a),at(...b)],color,Math.max(0.45,width*scale));
    function box(x0,y0,z0,dx,dy,dz,top,face,side) {
      const x1=x0+dx, y1=y0+dy, z1=z0+dz;
      const sideX=at(x0,y1)[0]<at(x0,y0)[0]?x1:x0;
      poly(side,[sideX,y0,z0],[sideX,y1,z0],[sideX,y1,z1],[sideX,y0,z1]);
      poly(face,[x0,y1,z0],[x1,y1,z0],[x1,y1,z1],[x0,y1,z1]);
      poly(top,[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]);
    }
    function textOnFace(text,left,right,y0,mid,size,color) {
      const [a,b]=at(left,y0,mid),[c,e]=at(right,y0,mid);
      ctx.save();ctx.translate(a,b);ctx.rotate(Math.atan2(e-b,c-a));
      label(ctx,text,(c-a)/2,0,size*scale,color,700,"center",Math.max(1,c-a));ctx.restore();
    }
    function table(tx,ty,tw,td,th) {
      box(tx,ty,0,tw,td,th,"#fdf9ec",s.color,"#273245");
      for (let k=0;k<24;k++) {
        const xx=tx+tw*(k/24);
        rod([xx,ty+td,0],[xx,ty+td,th],tw/52,k%2?"#00000012":"#ffffff09");
      }
      rod([tx,ty+td,th],[tx+tw,ty+td,th],0.028,"#ebebee");
    }
    ctx.save();
    ctx.shadowColor="#0a12272b";ctx.shadowBlur=scale*0.07;ctx.shadowOffsetY=1;
    poly("#10182140",[0,0],[w,0],[w+h*0.2,d+h*0.08],[0,d]);
    ctx.restore();
    if (kind==="wall") {
      box(0,0,0,w,d,h,"#465061","#1d3151","#101b30");
      const art=banner(s,p);
      // Short strips follow perspective even when the wall is oblique.
      const pieces=40;
      for (let i=0;i<pieces;i++) {
        const [a,b]=at(w*i/pieces,d,h),[c,e]=at(w*(i+1)/pieces,d,h),[,bottom]=at(w*i/pieces,d);
        ctx.save();ctx.transform(c-a,e-b,0,bottom-b,a,b);
        ctx.drawImage(art,i*art.width/pieces,0,art.width/pieces,art.height,0,0,1.1,1);ctx.restore();
      }
      rod([0,d,h],[w,d,h],0.014,"#e7edf4");
    } else if (kind==="stage") {
      box(0,0,0,w,d,h,"#667187","#242837","#191d2c");
      for (let i=1;i<w;i++) rod([i,d,0],[i,d,h],0.016,"#111623");
      rod([0,d,h],[w,d,h],0.028,"#c3c8ce");
    } else if (kind==="seat") {
      const steel="#3b444e";
      for (const xx of [0.04,w-0.04]) {
        rod([xx,0,0],[xx,d,h*0.65],0.029,steel);
        rod([xx,d,0],[xx,0,h*0.54],0.026,steel);
        rod([xx,d,0.42],[xx,d,h-0.01],0.026,"#a1a6ad");
      }
      box(0,0,h*0.49,w,d,0.06,"#d5dfed","#53627c","#445062");
      box(0,d-0.06,h*0.63,w,0.065,h*0.36,"#e0e8f4","#485876","#293953");
      rod([0,d,h],[w,d,h],0.024,"#c4d0db");
    } else if (kind==="desk") {
      table(0,0,w,d,h);
      textOnFace("签  到  处",w*0.15,w*0.85,d,h*0.57,h*0.29,"#fff");
    } else if (kind==="sign") {
      box(0,0,0,w,d,h*0.045,"#a5adb3","#323741","#222");
      box(0,d*0.45,0,w,d*0.11,h,"#fff",s.color,"#172438");
      textOnFace(p.x<s.width/2?"→":"←",w*0.08,w*0.92,d*0.56,h*0.74,h*0.28,"#fff");
      textOnFace(p.name,0.06*w,0.94*w,d*0.56,h*0.45,h*0.1,"#fff");
      for (let i=0;i<3;i++) rod([0.18*w,d*0.56,h*(0.15+0.04*i)],[0.82*w,d*0.56,h*(0.15+0.04*i)],0.012,"#ffe2a2");
    } else if (kind==="audio") {
      for (const foot of [[0,d,0],[w,d,0],[w/2,0,0],[w/2,d/2,h*0.55]]) rod([w/2,d/2,h*0.28],foot,0.04,"#181d21");
      box(0,0,h*0.48,w,d,h*0.52,"#414455","#15171b","#2d3341");
      for (const mid of [0.63,0.86]) {
        ctx.beginPath();ctx.arc(...at(w/2,d,h*mid),scale*Math.min(w*0.27,h*0.092),0,2*Math.PI);ctx.strokeStyle="#54575b";ctx.stroke();
      }
    } else if (kind==="stall") {
      const roof=h*0.77,paint=Number(p.code.slice(1))%3===0?"#127d74":s.color;
      for (const xx of [0,w]) for (const yy of [0,d]) {
        rod([xx,yy,0],[xx,yy,roof],0.064,"#45464a");
        rod([xx,yy,0],[xx,yy,roof],0.027,"#f8ebd6");
      }
      table(w*0.16,d*0.62,w*0.68,d*0.25,h*0.28);
      const peak=[w/2,d/2,h];
      poly("#c8bdaf",[0,0,roof],[w,0,roof],peak);
      for (const xx of [0,w]) poly("#e3d6c2",[xx,0,roof],[xx,d,roof],peak);
      for (let i=0;i<8;i++) {
        const a=w*i/8,b=w*(i+1)/8;
        poly(i%2?"#f9ebda":paint,[a,d,roof],[b,d,roof],peak);
        poly(i%2?"#e9d8bc":paint,[a,d,roof],[b,d,roof],[b,d,roof-h*0.095],[a,d,roof-h*0.095]);
      }
      poly("#fff8e9",[w*0.22,d,roof],[w*0.78,d,roof],[w*0.78,d,roof-h*0.115],[w*0.22,d,roof-h*0.115]);
      textOnFace(p.name,w*0.26,w*0.74,d,roof-0.057*h,h*0.068,"#412c27");
    }
  }
  function effect(s,photo) {
    const width=1800, height=photo?Math.round(width*photo.height/photo.width):1120;
    const canvas=surface(width,height);
    const ctx=canvas.getContext("2d");
    if (photo) ctx.drawImage(photo,0,0,width,height);
    else {
      const sky=ctx.createLinearGradient(0,0,0,height);
      sky.addColorStop(0,"#bcd0ec");sky.addColorStop(0.48,"#f8fbff");sky.addColorStop(0.481,"#a3abb6");sky.addColorStop(1,"#d9e0ea");
      ctx.fillStyle=sky;ctx.fillRect(0,0,width,height);
    }
    const project=projection(s,width,height);
    if (!photo) polygon(ctx,[project(0,0),project(s.width,0),project(s.width,s.depth),project(0,s.depth)],"#edf1f6");
    const objects=s.points.filter(p=>p.kind!=="block").flatMap(p=>p.kind==="chair"?
      chairs(p).map(([x,y])=>({kind:"seat",x,y,w:0.46,d:0.5,h:0.82})):[p]);
    objects.sort((p,q)=>(p.y+p.d)-(q.y+q.d) || Math.abs(q.x-s.width/2)-Math.abs(p.x-s.width/2));
    ctx.lineJoin="round";
    for (const object of objects) paintObject(ctx,project,s,object);
    const badge=Math.min(44,height*0.045);
    rect(ctx,40,38,badge*7.2,badge*1.75,12,"#10203fea");
    label(ctx,"效果图 · 示意",40+badge*3.6,38+badge*0.87,badge,"#fff",700);
    rect(ctx,0,height-62,width,62,0,"#0c192ccc");
    label(ctx,s.photo.source,32,height-31,25,"#f9fbff",500,"left",width-64);
    return canvas;
  }
  function planFile(s,base,bad=[]) {
    const ratio=s.depth/s.width;
    const width=Math.min(2280,Math.round(2150/ratio))+180;
    const height=Math.min(2150,Math.round(2280*ratio))+195;
    const canvas=surface(Math.max(1060,width),Math.max(850,height));
    const ctx=canvas.getContext("2d");
    ctx.fillStyle="#f0f4f9";ctx.fillRect(0,0,canvas.width,canvas.height);
    const factor=Math.min(2.6,canvas.width/610);
    const layer=surface(canvas.width,canvas.height-146);
    const l=layer.getContext("2d");
    l.scale(factor,factor);
    drawPlan(l,s,base,layer.width/factor,layer.height/factor,{bad});
    ctx.drawImage(layer,0,72);
    label(ctx,s.title+"  /  点位图"+(bad.length?"  ·  待调整":""),42,50,32,"#182844",700,"left",canvas.width-84);
    label(ctx,"图上方为前场，左上角为原点   |   "+s.plan.source,42,canvas.height-43,24,"#47617e",500,"left",canvas.width-84);
    return canvas;
  }
  return {surface,drawPlan,projection,planFile,effect,gridBox};
})();
