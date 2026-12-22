const key = location.hash.slice(1);
const orders = document.querySelector('#orders');
const connection = document.querySelector('#connection');
let previous = '';
let timer;
let updating = false;

function display({items, replies}) {
  const waiting = items.filter(item => item.state === 'new').length;
  connection.textContent = waiting ? '待接单 · ' + waiting : '在线';
  document.title = (waiting ? '【新请求】' : '') + '巴公有礼 · 前台';
  const version = items.map(item => item.id + item.state).join(',');
  if (previous !== version || !items.length) {
    orders.textContent = items.length ? '' : '暂无住客请求';
    previous = version;
    for (const item of items) {
      const row = document.createElement('article');
      row.className = 'order ' + item.state;
      const title = document.createElement('h2');
      title.textContent = item.title + (item.language === 'en' ? ' · EN' : ' · 中文');
      const meta = document.createElement('small');
      row.append(title, meta);
      if (item.reply) {
        const message = document.createElement('p');
        message.textContent = '已答复 · ' + item.reply[0];
        row.append(message);
      } else {
        const choices = item.state === 'new' ? ['accepted'] : item.options;
        for (const action of choices) {
          const button = document.createElement('button');
          button.textContent = action === 'accepted' ? '接单' : replies[action][0];
          if (action === 'accepted') button.className = 'primary';
          button.onclick = () => sync({id:item.id, action});
          row.append(button);
        }
      }
      orders.append(row);
    }
  }
  items.forEach((item, i) => {
    const status = item.state === 'new' ? '待接单' : '已接单';
    orders.children[i].querySelector('small').textContent =
      '#' + item.id + (item.reply ? '' : ' · ' + status + ' · 已等 ' + item.seconds + ' 秒');
  });
}

async function sync(command) {
  if (updating) {
    if (command) setTimeout(() => sync(command), 150);
    return;
  }
  clearTimeout(timer);
  updating = true;
  try {
    const res = await fetch('/queue', {
      method:'POST', headers:{'X-Desk':key,'Content-Type':'application/json'},
      body:JSON.stringify(command), signal:AbortSignal.timeout(4500)
    });
    if (res.status === 403) {
      connection.textContent = '请从启动窗口重新打开前台';
      return;
    }
    if (!res.ok) throw Error();
    display(await res.json());
  } catch {
    connection.textContent = '连接异常，请核对接单状态';
  } finally {
    updating = false;
    timer = setTimeout(() => sync(), 1800);
  }
}
sync();
