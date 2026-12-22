// 独立绘制的面碗和界面符号。固定种子使每次打开的配菜位置一致。
const symbols = {
  mic: 'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0z M5 11v1a7 7 0 0 0 14 0v-1 M12 19v3 M9 22h6',
  lock: 'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3 M12 14v3',
  pen: 'M4 20l1-5L17 3l4 4-12 12z M14 6l4 4 M12 20h9',
  chart: 'M4 3v17h17 M9 15V9 M14 15V5 M19 15v-4',
  basket: 'M2 9h20l-3 11H5z M7 9l4-6 M17 9l-4-6 M10 13v3 M14 13v3',
  prev: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7',
  close: 'M5 5l14 14 M5 19L19 5', plus: 'M12 4v16 M4 12h16',
}

export function icons() {
  for (const el of document.querySelectorAll('[data-icon]')) {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 72
    const ctx = canvas.getContext('2d')
    ctx.scale(3, 3)
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = 2
    ctx.lineCap = ctx.lineJoin = 'round'
    ctx.stroke(new Path2D(symbols[el.dataset.icon]))
    el.setAttribute('aria-hidden', 'true')
    el.style.maskImage = 'url(' + canvas.toDataURL() + ')'
  }
}

export function drawBowl(canvas) {
  const ctx = canvas.getContext('2d')
  let seed = 24
  function random() {
    seed = seed * 16807 % 2147483647
    return seed / 2147483647
  }
  function oval(x, y, rx, ry, color, angle = 0) {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2)
    ctx.fill()
  }
  function shape(path, color) {
    ctx.fillStyle = color
    ctx.fill(new Path2D(path))
  }
  function stroke(path, width, color) {
    ctx.lineWidth = width
    ctx.strokeStyle = color
    ctx.lineCap = 'round'
    ctx.stroke(new Path2D(path))
  }
  function speckle(x, y, width, height, colors, count, size) {
    for (let i = 0; i < count; i++) {
      const radius = Math.sqrt(random())
      const angle = random() * 2 * Math.PI
      const cx = x + Math.cos(angle) * radius * width
      const cy = y + Math.sin(angle) * radius * height
      const scale = size * (0.45 + random() * 0.55)
      oval(cx, cy, scale, scale * .8, colors[i % colors.length], angle)
    }
  }
  oval(498, 547, 326, 46, '#033e37')
  shape('M90 506L345 402L858 500L664 614Z', '#d95839')
  for (let x = 125; x < 365; x += 27) {
    stroke('M' + x + ' ' + (548 - x * .38) + 'l480 94', 4, '#f5bb81')
  }
  oval(464, 532, 158, 36, '#77b9ab')
  shape('M315 506L315 534Q468 594 614 534L614 506Z', '#f7f2dd')
  shape('M119 275C143 645 777 645 803 275Z', '#fffae7')
  shape('M119 275Q148 510 428 543Q278 493 242 357Z', '#a7d2c1')
  for (let i = 0; i < 14; i++) {
    const angle = .25 + i * .201
    const x = 461 + 302 * Math.cos(angle)
    const y = 295 + 168 * Math.sin(angle)
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(-Math.cos(angle) * .7)
    shape('M0 -21Q30 0 0 24Q-30 0 0 -21Z', '#117368')
    oval(0, 1, 4, 12, '#f7edcc')
    ctx.restore()
  }
  stroke('M125 292C195 482 719 482 796 292', 11, '#0c675e')
  oval(461, 261, 344, 149, '#fffbe4')
  oval(461, 257, 327, 132, '#117266')
  oval(461, 259, 316, 124, '#f9e6ac')
  oval(461, 265, 305, 115, '#ad5b26')
  ctx.save()
  ctx.clip()
  for (let i = 0; i < 88; i++) {
    const x = 160 + random() * 590
    const y = 174 + random() * 205
    const path = 'M' + (x - 96) + ' ' + y + 'q70 -60 114 -11t106 0'
    stroke(path, 18, '#bd6829')
    stroke(path, 13, '#f9b945')
    stroke(path, 5, '#ffe391')
  }
  for (let i = 0; i < 18; i++) {
    const x = 493 + random() * 100
    const y = 180 + random() * 57
    const path = 'M' + x + ' ' + y + 'l134 -66'
    stroke(path, 16, '#296b3b')
    stroke(path, 8, i % 3 ? '#9fce5d' : '#e0ec94')
  }
  ctx.restore()
  oval(311, 232, 104, 63, '#edce90', -.28)
  oval(308, 221, 101, 61, '#fff9df', -.28)
  oval(317, 221, 56, 39, '#ef8c1e', -.28)
  oval(330, 213, 39, 30, '#ffc63e', -.28)
  speckle(466, 257, 123, 61, ['#69341e', '#80331d', '#a64120', '#73321b'], 270, 18)
  speckle(479, 235, 98, 52, ['#dd5221', '#ed5918', '#ff8418', '#cd451c'], 230, 10)
  speckle(471, 224, 89, 44, ['#ffca49', '#ffd267', '#ff7818'], 90, 4)
  speckle(358, 308, 86, 27, ['#205935', '#629939', '#b0d353'], 90, 10)
  speckle(552, 296, 130, 40, ['#fff0bf', '#fff8d0'], 53, 4)
  shape('M555 282L968 11Q980 17 983 34L563 289Z', '#412418')
  shape('M588 299L1017 73Q1026 79 1025 98L592 306Z', '#412418')
  stroke('M565 281L971 23 M597 300L1017 84', 6, '#c47839')
  stroke('M898 70L963 28 M938 128L1009 90', 15, '#c84c2c')
  stroke('M886 73l6 10 M926 127l5 11', 7, '#f5c665')
  for (const x of [317, 406, 489]) {
    stroke('M' + x + ' 112q33 -27 2 -53q-19 -19 9 -42', 8, '#f5eed994')
  }
}
