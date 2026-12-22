"use strict";

// The same original porpoise shape is used for the mark and the river scene.
function paintRiver(canvas, logo) {
  const c = canvas.getContext("2d");
  c.scale(2,2);
  function fill(path, color) {
    c.fillStyle = color;
    c.fill(new Path2D(path));
  }
  function ellipse(x,y,rx,ry,color,rotation=0) {
    c.fillStyle = color;
    c.beginPath();
    c.ellipse(x,y,rx,ry,rotation,0,Math.PI*2);
    c.fill();
  }
  function line(path, color, width=1) {
    c.lineWidth = width;
    c.strokeStyle = color;
    c.stroke(new Path2D(path));
  }
  function gradient(x,y,xx,yy,first,last) {
    const color = c.createLinearGradient(x,y,xx,yy);
    color.addColorStop(0,first);
    color.addColorStop(1,last);
    return color;
  }
  function star(x,y,scale,color) {
    c.save();
    c.translate(x,y);
    c.scale(scale,scale);
    fill("M0 -12 Q2 -2 10 0 Q2 2 0 12 Q-2 2 -10 0 Q-2 -2 0 -12",color);
    c.restore();
  }
  function coin(x,y,scale,angle) {
    c.save();
    c.translate(x,y);
    c.scale(scale,scale);
    c.rotate(angle);
    ellipse(0,4,21,22,"#d87d25");
    ellipse(0,0,21,22,gradient(0,-21,0,21,"#ffef9c","#ffb52c"));
    ellipse(0,0,16,17,"#ffac25");
    ellipse(0,1.5,15.5,16,"#ffcf51");
    fill("M0 -11 L3 -4 L11 -3 L5 2 L7 10 L0 6 L-7 10 L-5 2 L-11 -3 L-3 -4Z","#fff5b9");
    line("M-16 -9 Q-10 -20 1 -19","#fffada",2);
    c.restore();
  }
  function porpoise() {
    fill("M45 73 Q-6 92 11 107 Q40 110 56 87","#348eae");
    fill("M126 115 C150 126 154 144 168 135 Q184 125 178 111 Q199 111 203 131 Q220 127 231 147 Q210 160 191 149 C171 174 136 170 108 147Z",
      gradient(180,115,170,156,"#7fe4f0","#269ec4"));
    fill("M4 52 C12 9 52 -10 94 7 C137 23 143 65 140 97 Q141 132 162 148 C126 169 53 137 28 97 C-1 86 -7 70 4 52Z",
      gradient(28,9,117,137,"#9eecfa","#239ecb"));
    fill("M1 64 Q14 58 31 68 C50 75 63 63 78 81 C104 104 95 137 145 153 Q88 156 47 118 Q31 105 25 94 Q-5 80 1 64Z",
      gradient(0,61,45,137,"#ffffff","#cef4f1"));
    fill("M20 29 Q40 -1 79 9 Q47 9 27 32Z","#d5faff");
    ellipse(54,49,8,10,"#093e59",-.21);
    ellipse(51,45,2.9,3.2,"white");
    ellipse(66,63,9,4.5,"#ffac99",.2);
    ellipse(10,56,2,1.3,"#206c86");
    c.lineCap="round";
    line("M5 69 Q22 85 40 69","#17485b",2.7);
    fill("M52 103 C83 105 121 76 132 52 L141 64 C125 96 84 116 56 113Z","#ffbc3d");
    fill("M135 68 Q158 51 185 65 L173 70 L177 83 Q152 75 137 84Z","#ffca4c");
    fill("M102 87 C133 90 166 84 172 98 Q154 121 118 113 Q102 110 102 87Z",
      gradient(110,90,111,120,"#7fdbf1","#1c91bd"));
    line("M110 89 Q150 89 161 94","#aff3ff",2);
  }
  if (logo) {
    ellipse(25,25,24,24,"#007669");
    c.translate(3,7);
    c.scale(.195,.195);
    porpoise();
    return;
  }
  c.fillStyle = gradient(0,160,580,72,"#07564f","#0ba293");
  c.fillRect(0,0,580,210);
  ellipse(326,145,125,125,"#64dec256");
  ellipse(326,145,103,103,"#85ebce6b");
  for (let i=0;i<17;i++) {
    const h = 18 + ((i*17)%41);
    c.fillStyle="#096f6c66";
    c.fillRect(88+i*32,169-h,28,h);
  }
  const bridge="#99f5df88";
  for (const x of [170,477]) {
    line("M"+x+" 166 v-98 l6 -12 l6 12 v98",bridge,4);
    for (let i=1;i<7;i++) {
      for (const side of [-1,1]) {
        c.beginPath();
        c.moveTo(x+6,105-i*7);
        c.lineTo(x+6+i*22*side,143);
        c.strokeStyle=bridge;
        c.lineWidth=1;
        c.stroke();
      }
    }
  }
  line("M15 146 H580",bridge,5);
  fill("M0 160 Q98 137 172 162 T372 162 T580 155 V210 H0Z","#0a7770");
  c.save();
  c.translate(233,28);
  c.rotate(-.13);
  c.scale(1.04,1.04);
  porpoise();
  c.restore();
  coin(197,94,.91,-.3);
  coin(423,51,.69,.32);
  star(215,36,.8,"#ffed9d");
  star(399,89,.65,"white");
  star(109,116,.48,"white");
  star(546,43,.6,"#ffefa5");
  star(323,178,.63,"white");
  fill("M0 178 Q93 158 180 176 T372 179 Q400 172 369 153 Q412 159 425 175 Q498 145 580 168 V210 H0Z","#20b8a4");
  fill("M0 187 Q73 174 138 192 Q231 213 315 190 T482 187 Q528 200 580 185 V210 H0Z","#08675e");
  line("M138 176 Q187 183 212 187 M337 187 Q356 182 379 184 M474 171 L510 168","#b4fff2",2.2);
  ellipse(434,156,4,8,"#b4fff2",.8);
  ellipse(409,143,3,5,"#b4fff2",-.5);
  c.fillStyle=gradient(0,0,210,0,"#07564f","#07564f00");
  c.fillRect(0,0,210,210);
}
paintRiver(document.querySelector("#river"),false);
paintRiver(document.querySelector("#mark"),true);
