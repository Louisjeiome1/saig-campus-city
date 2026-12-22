'use strict';

// Read the published version, including the server-normalized prices and the shop's own QR.
function drawPoster(canvas, shop, lan, artwork, qr) {
  const ctx = canvas.getContext('2d');
  const style = getComputedStyle(document.getElementById('main'));
  const theme = style.getPropertyValue('--theme').trim();
  const tint = style.getPropertyValue('--tint').trim();
  const ink = '#17254c';
  const font = (size, weight = 600) => weight + ' ' + size + 'px "Microsoft YaHei", sans-serif';
  const width = 1080;
  const inset = 68;
  const right = width - inset;

  function lines(text, face, available) {
    ctx.font = face;
    const rows = [];
    let line = '';
    for (const letter of text) {
      if (line && ctx.measureText(line + letter).width > available) {
        rows.push(line);
        line = '';
      }
      line += letter;
    }
    rows.push(line);
    return rows;
  }

  const titleFace = font(shop.name.length > 10 ? 62 : 82, 900);
  const title = lines(shop.name, titleFace, right - inset);
  const facts = [shop.location, shop.hours].flatMap(text => lines(text, font(36), right - inset));
  const products = shop.products.map(item => {
    const price = '￥' + item.price + (item.unit ? '/' + item.unit : '');
    ctx.font = font(42, 800);
    const room = right - inset - ctx.measureText(price).width - 48;
    const name = lines(item.name, font(40), room);
    return {price, name, height: 46 + name.length * 54};
  });
  const menuStart = 550 + title.length * 94 + facts.length * 52;
  const footer = menuStart + products.reduce((total, item) => total + item.height, 0) + 44;
  canvas.width = width;
  canvas.height = footer + 362;
  ctx.textBaseline = 'top';

  function text(value, x, y, face, color) {
    ctx.font = face;
    ctx.fillStyle = color;
    ctx.fillText(value, x, y);
  }

  ctx.fillStyle = '#fffef9';
  ctx.fillRect(0, 0, width, canvas.height);
  const scale = Math.max(width / artwork.naturalWidth, 388 / artwork.naturalHeight);
  const w = artwork.naturalWidth * scale;
  const h = artwork.naturalHeight * scale;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, width, 388);
  ctx.clip();
  ctx.drawImage(artwork, (width - w) / 2, (388 - h) / 2, w, h);
  ctx.restore();
  ctx.fillStyle = theme;
  ctx.fillRect(0, 0, width, 64);
  text(shop.sample ? 'OPC 市集   /   虚构样例摊位' : 'OPC 市集', inset, 17, font(28), '#ffffff');
  ctx.textAlign = 'right';
  text('AI 辅助绘制插画', right, 19, font(24), '#ffffff');
  ctx.textAlign = 'left';
  let y = 426;
  for (const row of title) {
    text(row, inset, y, titleFace, theme);
    y += 94;
  }
  for (const fact of facts) {
    text(fact, inset, y + 10, font(36), ink);
    y += 52;
  }
  ctx.fillStyle = theme;
  ctx.fillRect(inset, y + 41, right - inset, 5);
  text('摊 上 商 品', inset, y + 68, font(30, 800), theme);
  y = menuStart;
  for (const item of products) {
    ctx.fillStyle = '#d9dfe7';
    ctx.fillRect(inset, y, right - inset, 2);
    item.name.forEach((row, i) => text(row, inset, y + 23 + i * 54, font(40), ink));
    ctx.textAlign = 'right';
    text(item.price, right, y + 22, font(42, 800), theme);
    ctx.textAlign = 'left';
    y += item.height;
  }
  ctx.fillStyle = tint;
  ctx.fillRect(0, footer, width, canvas.height - footer);
  ctx.fillStyle = theme;
  for (let x = 0; x < width; x += 32) ctx.fillRect(x, footer, 17, 3);
  text('扫码逛店', inset, footer + 91, font(62, 900), theme);
  text('查看商品详情，咨询店铺助手', inset, footer + 180, font(33), ink);
  text(lan ? '请连接摊主所在的 Wi-Fi' : '本机演示地址，仅限本机访问', inset, footer + 245, font(28), ink);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(qr, right - 288, footer + 37, 288, 288);
}

async function preparePoster() {
  const canvas = document.getElementById('poster');
  const button = document.getElementById('save-poster');
  const status = document.getElementById('poster-state');
  if (!canvas.hidden) return;
  const qr = document.getElementById('shop-qr');
  const artwork = document.querySelector('.shop-hero-art img');
  qr.loading = 'eager';
  try {
    const {shop, lan} = JSON.parse(document.getElementById('poster-data').textContent);
    await Promise.all([artwork.decode(), qr.decode(), document.fonts.ready]);
    drawPoster(canvas, shop, lan, artwork, qr);
    canvas.hidden = false;
    button.disabled = false;
    status.textContent = '';
    button.onclick = () => {
      canvas.toBlob(blob => {
        if (!blob) {
          status.textContent = '图片生成失败，请重试。';
          return;
        }
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = shop.name + '-摊位海报.png';
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 5000);
      });
    };
  } catch {
    status.textContent = '插画或二维码读取失败，请刷新店铺后重试。';
  }
}
