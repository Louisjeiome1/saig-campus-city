/* 原创的长江画卷。所有路径都在本机用 Canvas 绘制，单位为画稿坐标。 */
const Painting = (() => {
  const palettes = {
    sun: {
      sky: ['#74cefb','#b9ecff','#fff9df'], light: '#fff2b9', cloud: '#fffef6', cloudShade: '#d9f2fd',
      hills: ['#a8dbed','#79c3d9','#439fb3'], metal: '#568dae', sea: ['#90e4f0','#54cbea','#149ed6'],
      bushes: ['#97d787','#52bf9c','#228e94'], flower: '#ffcb48',
      scarf: ['#fff390','#ffd43b','#ffa631','#e97a2c'], trim: '#fff1a7',
      ink: '#145076', accent: '#107bc1', paper: '#f5fbff'
    },
    rose: {
      sky: ['#a4c8f6','#ffdccf','#fff2cf'], light: '#ffebb4', cloud: '#fff7eb', cloudShade: '#ffe3db',
      hills: ['#e5bdd3','#bdabd0','#897fac'], metal: '#8e78a2', sea: ['#ffdacf','#fcb9bd','#b891c5'],
      bushes: ['#c0c98c','#8caa99','#5e8890'], flower: '#ff98b0',
      scarf: ['#ffe0e1','#ff9bb5','#f1648a','#b64e7a'], trim: '#fff1eb',
      ink: '#734058', accent: '#b74968', paper: '#fff9f5'
    },
    jade: {
      sky: ['#63c6cd','#c3f0e5','#fff9dc'], light: '#fff7c0', cloud: '#fffff7', cloudShade: '#dbf6e9',
      hills: ['#a4d9cb','#6fbaad','#408f89'], metal: '#497e87', sea: ['#a2e7d5','#68cec7','#328eab'],
      bushes: ['#b6d784','#63ba81','#238482'], flower: '#ffe071',
      scarf: ['#cdffda','#6be3ac','#19b798','#16867d'], trim: '#e6ffe9',
      ink: '#20565e', accent: '#16776c', paper: '#f6fcf6'
    }
  };
  const cache = new Map();
  function paper(width, height, scale) {
    const canvas = document.createElement('canvas');
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext('2d');
    ctx.scale(scale, scale);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    return ctx;
  }
  function randomGenerator(seed) {
    return () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }
  function colors(gradient, stops) {
    stops.forEach((color, i) => gradient.addColorStop(i / (stops.length - 1), color));
    return gradient;
  }
  function pen(ctx) {
    const gradient = (x,y,x2,y2,...stops) => colors(ctx.createLinearGradient(x,y,x2,y2), stops);
    const glow = (x,y,r,...stops) => colors(ctx.createRadialGradient(x,y,0,x,y,r), stops);
    function shape(d, fill, outline, size=1) {
      const path = new Path2D(d);
      if (fill) {
        ctx.fillStyle = fill;
        ctx.fill(path);
      }
      if (outline) {
        ctx.strokeStyle = outline;
        ctx.lineWidth = size;
        ctx.stroke(path);
      }
    }
    function ellipse(x, y, rx, ry, fill, angle=0) {
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, angle, 0, 2 * Math.PI);
      ctx.fillStyle = fill;
      ctx.fill();
    }
    function box(x, y, w, h, fill) {
      ctx.fillStyle = fill;
      ctx.fillRect(x,y,w,h);
    }
    function local(x, y, scale, draw, angle=0) {
      ctx.save();
      ctx.translate(x,y);
      ctx.rotate(angle);
      ctx.scale(scale,scale);
      draw();
      ctx.restore();
    }
    return {gradient, glow, shape, ellipse, box, local};
  }

  function paperBoat(mood) {
    if (cache.has(mood)) return cache.get(mood);
    const ctx = paper(550, 360, 2.5);
    const {gradient, shape, ellipse} = pen(ctx);
    const p = palettes[mood];
    const [light, bright, shade, edge] = p.scarf;
    const fold = '#fffdf5';
    const outline = p.ink;

    // Triangular folds meet along the keel. The three themes share the same silhouette.
    shape('M18 139 L254 108 L528 124 L409 304 L123 318 Z',
      gradient(0, 115, 0, 252, edge, p.ink), outline, 6);
    shape('M114 193 L271 25 L433 190 L277 272 Z',
      gradient(250, 31, 257, 212, fold, light), outline, 5);
    shape('M271 25 L433 190 L277 272 Z',
      gradient(293, 45, 348, 228, light, shade), outline, 5);
    shape('M18 139 L280 210 L409 304 L123 318 Z',
      gradient(157, 155, 171, 320, light, bright, shade), outline, 6);
    shape('M528 124 L409 304 L123 318 Z',
      gradient(427, 131, 485, 306, fold, light, bright), outline, 6);
    shape('M123 318 L528 124 L283 266 Z', shade + '66');
    shape('M42 153 L257 211 M304 245 L492 153', null, '#ffffffbc', 5);
    shape('M126 295 L212 252', null, edge, 4);

    // A small round seal makes each avatar legible even in a narrow navigation bar.
    ellipse(362, 250, 31, 31, fold);
    ellipse(362, 250, 25, 25, p.accent);
    spark(ctx, 362, 250, 17, fold);
    cache.set(mood, ctx.canvas);
    return ctx.canvas;
  }

  function spark(ctx, x, y, r, color='white') {
    pen(ctx).local(x,y,r,()=>{
      pen(ctx).shape('M0 -1 Q.06 -.14 .76 0 Q.09 .07 0 1 Q-.11 .12 -.76 0 Q-.08 -.13 0 -1',color);
    });
  }

  function landscape(mood) {
    const key = 'river' + mood;
    if (cache.has(key)) return cache.get(key);
    const ctx=paper(1440,500,2);
    const {gradient,glow,shape,box,ellipse,local}=pen(ctx);
    const p=palettes[mood];
    const rand=randomGenerator(1616);
    box(0,0,1440,360,gradient(0,-30,0,345,...p.sky));
    box(0,0,1440,370,gradient(0,0,1160,0,'#f5fdff87','#ffffff40','#ffffff00'));
    const sunX=mood==='rose'?1150:1190, sunY=mood==='rose'?212:141;
    ellipse(sunX,sunY,174,174,glow(sunX,sunY,174,p.light,p.light+'84',p.light+'00'));
    ellipse(sunX,sunY,48,48,gradient(0,sunY-48,0,sunY+42,'#fffef5',p.light));
    function cloud(x,y,s) {
      local(x,y,s,()=>{
        shape('M-199 10 Q-176 -9 -136 -6 Q-131 -28 -106 -22 C-113 -72 -66 -77 -53 -72 C-42 -124 49 -132 59 -69 Q98 -86 112 -42 Q146 -56 149 -13 Q176 -13 194 7 Q98 17 9 15 L-132 14Z',
          gradient(0,-107,0,12,p.cloud,p.cloud,p.cloudShade));
        shape('M-109 -22 Q-69 -37 -60 -16 Q-21 -60 22 -33 Q55 -56 73 -14 Q117 -32 138 -4 L165 4 Q34 11 -48 1 L-156 6Z',p.cloud+'b7');
        ellipse(-161,20,65,4,p.cloud+'be');
        ellipse(133,22,79,3,p.cloud+'db');
        ellipse(212,4,38,3,p.cloud+'9a');
      });
    }
    cloud(-18,240,1.16);
    cloud(1326,221,1.18);
    cloud(602,198,.49);
    cloud(809,253,.62);
    cloud(378,283,.4);
    cloud(1042,278,.75);
    cloud(1460,119,.52);
    shape('M401 136 Q512 122 615 125 Q562 128 538 135Z M1075 170 Q1175 161 1280 165 Q1184 166 1130 174Z','#ffffff8f');
    function gull(x,y,s) {
      local(x,y,s,()=>{
        shape('M-27 -5 Q-11 -9 0 2 Q8 -12 26 -14 Q7 -6 0 10 Q-9 -1 -27 -5',p.metal);
      });
    }
    gull(554,119,.69);
    gull(588,96,.4);
    gull(1266,130,.48);
    gull(1090,96,.52);
    // 东西两岸、城市天际线与山上的黄鹤楼
    shape('M0 301 Q54 271 175 319 Q344 306 423 319 Q523 318 660 296 Q781 272 865 320 Q990 277 1121 299 Q1366 262 1440 266 L1440 362 L0 363Z',p.hills[0]);
    for(let i=0;i<91;i++) {
      const x=rand()*1440, w=9+rand()*25;
      const h=16+rand()*rand()*75;
      const top=350-h;
      const color=p.hills[i%3===1?1:0];
      box(x,top,w,h,color);
      box(x,top,w*.3,h,'#ffffff3e');
      if(i%2===1) box(x+w*.4,top-6,w*.45,6,color);
      for(let level=top+4;level<346;level+=6) box(x+2,level,w*.28,1,'#ffffff55');
    }
    local(676,319,.89,()=>{
      const roof=p.metal;
      box(-25,-76,50,76,'#d69b72');
      for(let n=0;n<5;n++) {
        const y=-n*17;
        const w=43-n*3;
        for(let x=-21;x<=21;x+=7) box(x,y-13,4,12,'#975f5a');
        box(-w+6,y-4,w*2-12,4,'#fdcc89');
        local(0,y-14,w/40,()=>{
          shape('M-43 -7 Q-28 3 -9 -8 L0 -17 L10 -8 Q32 4 43 -7 Q36 4 23 6 L-26 6 Q-38 3 -43 -7',roof);
          shape('M-42 -7 Q-32 0 -12 -6 L0 -18 L13 -6 Q32 0 42 -7',null,'#fbc986',1.8);
        });
      }
      shape('M0 -90 L0 -107',null,roof,2);
      ellipse(0,-102,2.6,3,'#efaa56');
    });
    shape('M0 331 Q121 309 178 333 Q268 354 392 338 Q505 331 572 317 Q679 286 755 317 Q856 335 965 331 Q1170 302 1266 324 Q1364 305 1440 314 L1440 361 H0Z',p.hills[1]);
    for(let i=0;i<90;i++) {
      const x=rand()*1440, y=342-Math.exp(-(((x-672)/134)**2))*29;
      ellipse(x,y,rand()*36+8,rand()*13+6,p.hills[1]);
    }
    box(0,346,1440,154,gradient(0,346,0,498,...p.sea));
    box(0,346,1440,2,p.cloud);
    // 江面反光与桥墩的倒影
    for(let i=0;i<400;i++) {
      const x=rand()*1440,y=348+rand()*154,w=(rand()**3)*98+4;
      ellipse(x,y,w,.5+rand()*1.65,i%4===1?p.hills[2]+'36':'#ffffff65',-.009);
    }
    for(let i=0;i<88;i++) {
      const y=347+rand()*132;
      ellipse(sunX+(rand()-.5)*(y-169),y,rand()*31+5,rand()*2,p.light+'bc');
    }
    // 长江大桥的钢桁架、桥头堡、路灯
    local(930,316,1,()=>{
      const steel=p.metal;
      for(let i=0;i<4;i++) {
        const x=[50,148,282,463][i], h=x*.14;
        box(x-6,0-h,17+i*3,34+h+i*5,steel);
        box(x,0-h,5+i,35+h+i*5,'#e6f2ee6d');
        box(x-10,29+i*5,26+i*3,9,steel);
        ellipse(x,40+i*5,44,2,'#ffffffa9');
      }
      shape('M0 4 L540 -91 L540 -81 L0 9Z',steel);
      shape('M0 18 L540 -52 M0 1 L540 -96',null,steel,3.5);
      for(let x=0;x<536;){
        const w=15+x*.058;
        shape('M'+x+' '+(18-.13*x)+' l'+(w/2)+' '+(-12-x*.046)+' L'+(x+w)+' '+(18-.13*(x+w)),
          null,steel,1.6+x*.005);
        x+=w;
      }
      for(let x=58;x<540;x+=52) {
        const y=-x*.178-4;
        box(x,y-14,1.65,17,steel);
        ellipse(x+1,y-14,4,1.7,p.cloud);
      }
      box(272,-117,29,71,steel);
      box(278,-111,8,58,'#e4f2fd84');
      box(267,-121,39,9,steel);
      box(275,-130,22,10,steel);
      box(284,-143,2,17,steel);
      shape('M286 -142 l17 4 l-17 5Z','#fa996d');
    });
    function ferry(x,y,scale) {
      local(x,y,scale,()=>{
        shape('M-61 -11 L57 -11 L45 2 L-48 2Z',p.metal);
        box(-38,-26,72,15,'#fff8e9');
        box(-26,-36,42,9,'#fff8e9');
        box(-43,-28,83,3,'#f38b58');
        box(-30,-38,52,3,'#ee895c');
        for(let i=0;i<9;i++) box(-32+i*7.5,-23,5,8,p.metal);
        box(-4,-49,3,13,p.metal);
        shape('M-1 -49 L13 -45 L-1 -41Z','#eb8051');
        ellipse(-8,5,84,2,'#ffffffdd');
        ellipse(68,11,59,1,'#ffffff95');
      });
    }
    ferry(515,377,.74);
    ferry(1283,405,.54);
    function bank(side) {
      ctx.save();
      if (side) {ctx.translate(1440,0);ctx.scale(-1,1);}
      for(let i=0;i<46;i++) {
        const x=rand()*188, y=445+x*.3;
        const len=rand()*99+16+(122-x)*.5;
        local(x,y,len/78,()=>{
          shape('M0 2 Q-30 -46 1 -80 Q23 -30 0 2',p.bushes[i%3]);
          shape('M0 2 Q-4 -48 1 -73',null,'#e9ffd068',1.25);
        },(rand()-.54)*2);
      }
      for(let i=0;i<16;i++) {
        const x=rand()*136,y=390+x*.45+rand()*55;
        local(x,y,rand()*.85+.5,()=>{
          for(let k=0;k<5;k++) local(0,0,1,()=>ellipse(0,-8,5,8,i%3===0?p.flower:'#fffcec'),k*1.256);
          ellipse(0,0,4.2,4.2,'#ffac30');
        });
      }
      ctx.restore();
    }
    bank(false);
    bank(true);
    cache.set(key,ctx.canvas);
    return ctx.canvas;
  }

  function splash(ctx, mood) {
    const {shape,ellipse,local,gradient} = pen(ctx);
    const p=palettes[mood];
    const random = randomGenerator(51);
    ellipse(0,0,230,13,p.hills[2]+'66');
    ellipse(0,4,243,5,'#e5ffffa2');
    ellipse(0,4,199,4,p.sea[1]);
    for(const side of [-1,1]) {
      ctx.save();
      ctx.scale(side,1);
      shape('M29 -2 Q114 -9 145 -57 C186 -126 194 -91 168 -58 Q200 -89 237 -74 Q211 -69 186 -33 Q273 -62 233 -34 Q199 -20 202 -15 L274 -4 Q143 19 29 -2',
        gradient(0,-75,0,-3,'white','#ddfcff','#a5e7f6'));
      shape('M39 0 Q139 -4 163 -38 Q153 -21 151 -16 Q209 -47 244 -41 Q224 -36 193 -16 Q232 -18 253 -6 Q140 15 39 0','white');
      for(let j=0;j<21;j++) {
        const x=126+random()*143,y=-random()*104;
        local(x,y,random()*.98+.25,()=>{
          ellipse(0,0,5,11,'#ffffffed',.84);
          ellipse(0,2,3,8,'#bcecfacf',.84);
        });
      }
      ctx.restore();
    }
  }
  function bubble(ctx,x,y,r) {
    const {glow,ellipse}=pen(ctx);
    ellipse(x,y,r,r,glow(x,y,r,'#ffffff16','#ffffff30','#b0e2ff62','#ffffffdd'));
    ellipse(x-r*.36,y-r*.52,r*.28,r*.12,'white',-.54);
  }
  // 画幅可分别裁切，用于首页横幅、每篇日记及分享图片。
  function compose(ctx, mood, width, height, compact=false) {
    const heroWidth = compact ? Math.max(630,width*1.5) : Math.max(width,height*2.64);
    const left = compact ? width*.53-heroWidth*.66 : (width-heroWidth)/2;
    const top = compact ? Math.max(height*.40,238) : 0;
    const artHeight=height-top;
    if (compact) {
      const {gradient,box} = pen(ctx);
      const sky=palettes[mood].sky;
      box(0,0,width,top+1,gradient(0,0,0,top,sky[1],sky[0]));
      ctx.drawImage(landscape(mood),left,top,heroWidth,artHeight);
      box(0,top-1,width,64,gradient(0,top,0,top+63,sky[0],sky[0]+'00'));
    } else {
      ctx.drawImage(landscape(mood),left,top,heroWidth,artHeight);
    }
    const unit=compact ? Math.min(width/580,artHeight/412) : Math.min(width/1300, height/480);
    const x=compact ? width*.51 : width*.5+Math.min(width*.18,290);
    ctx.save();
    ctx.translate(x,top+artHeight*.858);
    ctx.scale(unit,unit);
    splash(ctx,mood);
    for (const [bx,by,r] of [[-274,-170,17],[-248,-219,7],[254,-186,12],[274,-229,21],[180,-342,10],[-306,-81,7]]) {
      bubble(ctx,bx,by,r);
    }
    spark(ctx,-212,-278,18,'#ffca3e');
    spark(ctx,-190,-294,9);
    spark(ctx,174,-181,14);
    spark(ctx,210,-165,7,'#fff2a0');
    ctx.rotate(-.083);
    ctx.drawImage(paperBoat(mood),-268,-355,533,349);
    ctx.restore();
  }
  return {paperBoat,landscape,compose,bubble,splash,spark,palettes,pen,paper};
})();
