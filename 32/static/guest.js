const el = id => document.getElementById(id);
const groups = [
  ['入住','Stay','checkin checkout luggage early late extend documents rooms'],
  ['早餐','Breakfast','breakfast dining included takeaway'],
  ['设施','Facilities','wifi lift towels repair laundry gym'],
  ['周边','Nearby','walk road xian river'],
  ['交通','Travel','metro taxi rail airport'],
  ['历史','History','use year owner brick tea hotel']
];
const categories = groups.map(group => group[2].split(' '));
const matchers = {
  documents:/证件|护照|身份证|passport|identity card|\bdocuments?\b|\bid\b/,
  rooms:/空房|有房|还有.*房|房态|房源|有空余|房间.{0,5}(?:准备|收拾|打扫|备)好|rooms? (?:left|available|tonight|for (?:tonight|tomorrow))|available rooms?|availability|vacanc|fully booked/,
  luggage:/行[李囊]|寄存|存包|箱子|放包|把包|存.*箱|保管.*包|luggage|suitcase|backpack|baggage|\bbags?\b/,
  extend:/延迟退|延时|晚点退|晚退|推迟退|多住|晚.{0,5}(?:退房|交卡|走|还房卡)|退房.{0,6}(?:晚|延|推迟)|晚些退|late.*check ?out|check ?out.*late|extend my stay|stay (?:a little longer|past|until|beyond)|keep (?:my|the) room/,
  checkout:/退房|退店|离店|几点走|交还.*房卡|check ?out|leave (?:my|the) room|return.*key card|vacate/,
  late:/深夜|半夜|凌晨|晚到|晚入住|夜里|午夜|前台.*(?:晚上|夜间|有人|值班|几点下班|24小时)|late.*(check ?in|arrival|front desk)|arriv.*late|midnight|check ?in.*late|(?:front desk|reception).*(?:late|tonight|24 hours|open all night)|(?:land|arriv|reach|get in).*(?:1[01](?::\d\d)? ?p\.?m|2[1-3]:\d\d)/,
  early:/早到|来早|提前(?:到|入住|.*办|.*进房|.*拿房卡)|早入住|早[些点].{0,4}入住|early|before.*check ?in/,
  checkin:/入住|办房|住店|进房|拿房卡|check ?in|room ready|get.*key card/,
  breakfast:/早餐|早饭|早膳|早[上晨].*吃|过早|breakfast|morning meal/,
  dining:/餐厅|用餐地点|restaurant|dining|where.*eat.*morning/,
  included:/含早|包早|含不含早|早.*包[含括]|房费.*早|breakfast.*(includ|free|complimentary|rate)|(?:includ|free|complimentary).*breakfast/,
  takeaway:/打包|外带|带着走|带走吃|早餐.*带走|to go$|take ?away|take ?out|grab.{0,25}(?:and go|to go)|packed|pack.*breakfast|breakfast.*(box|take|to go)|take.*breakfast.*with/,
  wifi:/wi ?fi|无线|上网|网络|网名|联网|密码|internet|password/,
  lift:/电梯|客梯|elevator|\blifts?\b/,
  laundry:/洗衣|洗烘|烘干|洗.*衣服|(?:衣服|裤子|衬衣|外套).{0,14}洗|laundry|wash.*(?:clothes|shirt|machine)|washer|dryer/,
  gym:/健身|锻炼|跑步机|gym|work ?out|fitness/,
  towels:/毛巾|浴巾|towels?/,
  repair:/空调|暖气|太[冷热]|坏了|故障|报修|维修|水不热|没热水|太吵|噪音|漏水|冷气|air ?con|heating|a\/c|\bac\b|broken|noise|noisy|too (hot|cold)|not working|doesn.t work|no hot water|leak/,
  airport:/机场|天河|航站楼|飞机|航班|airport|flight|terminal/,
  rail:/火车|高铁|武汉站|汉口站|武昌站|动车|railway|\brail\b|\btrains?\b|(?:wuhan|hankou|wuchang) station/,
  metro:/地铁|几号线|江汉路站|轨道交通|metro|subway|underground/,
  taxi:/司机|打车|叫车|出租车|怎么定位|地址|定位|driver|taxi|cab\b|address|didi/,
  road:/黎黄[陂坡皮]|li ?huang ?pi/,
  xian:/咸安坊|石库门|石门老宅|红砖.{0,4}(?:小巷|里弄|巷子)|xi.?an.?fang|stone (?:gate|entrance|archway)|shikumen|red brick (?:lanes?|alleys?|streets?)/,
  river:/江滩|江边|长江|看江|river|yangtze|waterfront/,
  walk:/周边|逛|散步|附近|溜达|走走|转转|好玩|walk|stroll|nearby|around here|neighbou?rhood|what to see|explore/,
  use:/最初|原来|用途|公寓|一直.*酒店|(?:以前|当初|最早|过去|当时|原先|民国).{0,8}(?:做|干|用|是什么|是干|住|酒店|旅馆|宾馆)|前身|original|apartments?|always.*hotel|used to|before.*hotel|used for|who.*lived|what was (?:it|this|the building) (?:first|before)/,
  owner:/谁.*(建|造|投资|出资|盖)|谁的|出资|投资人|哪国|巴诺夫|为什么叫|得名|谁出的钱|名字.*来|巴公是谁|who.*(built|build|paid|fund|own|commission|financ|banov)|brothers|banov|name come|named after|why.*called/,
  year:/建于|建成|建造|建的|哪年|哪一年|多少年|多老|多久了|几岁|历史|来历|年代|始建|动工|故事|how old|how long.*been (?:around|here)|built|construct|when.*(made|finish|complet)|history|\bstory\b/,
  tea:/茶道|茶叶|茶路|茶商|茶贸|茶文化|茶展|(?:为什么|为何).*俄(?:国|罗斯).*汉口|俄(?:国|罗斯).*汉口.*(?:盖|建|经商)|tea (road|trade|trading|route|merchants?|traders?|museum)|tea.*exhibit|why.*russian.*(?:hankou|build)/,
  hotel:/修缮|改造|修复|开业|转型|变成酒店|酒店.*(?:开张|开的)|restor|renovat|open.*hotel|hotel.*open|bec[oa]me.*hotel|turned into.*hotel/,
  brick:/砖|拱|立柱|风格|建筑特色|外墙|外观|三角形|brick|\barch(?:es|ways?|itecture|itectural)?\b|façade|facade|column|style|triang(?:le|ular)/
};
let guide;
let lang = 0;
let category = 0;
let current = [];
let warning = '';
const requests = new Map();
const choose = (zh,en) => lang ? en : zh;
const normalize = text => text.normalize('NFKC').toLowerCase().replace(/[-‐‑–]/g,' ').replace(/[’']/g,"'").replace(/\s+/g,' ').trim();
const aliasKey = text => normalize(text).replace(/[?.!。]+$/,'').trim();
const aliases = new Map();

function sensitive(text) {
  const compact = text.replace(/[\s.·_-]/g,'');
  if (/[0-9零〇一二三四五六七八九]{6}|[a-z]{1,3}\d{5,}|[a-z0-9]{7,}\d{3}/i.test(compact)) return true;
  return /护照|证件|身份证|passport|\bid\b/.test(text) &&
    /[0-9]{2}|[零〇一二三四五六七八九]{3}|占位|号码是|证件号为|[：:<【#*]|xxx|mock|dummy|fake|test/.test(text);
}

function resolve(text) {
  const last = current[0];
  const found = new Set(Object.keys(matchers).filter(k => matchers[k].test(text)));
  const exact = aliases.get(aliasKey(text));
  if (exact) return [exact];
  if (found.has('takeaway') && !found.has('breakfast') && !categories[1].includes(last)
      && !/打包|早饭|早餐|外带|morning|grab.*(?:and go|to go)/.test(text)) found.delete('takeaway');
  if (/航班.*延误|flight.*delayed/.test(text) && /留房|预订|room|reservation|booking/.test(text)) found.add('late');
  if (!found.size && ['checkin','early','late'].includes(last) && /到|来|arriv|at \d/.test(text)) {
    if (/晚上|深夜|凌晨|(?:2[1-3]|0?[0-5])[:：]\d\d|midnight/.test(text)) found.add('late');
    else if (!/下午|晚上|pm/.test(text) && /上午|早上|中午|(?:^|[^\d])(?:0?[6-9]|1[0-3]|[六七八九]|十[一二]?)\s*(?:点|:\d\d|am)/.test(text)) found.add('early');
    else found.add('checkin');
  }
  if (found.has('breakfast') || (!found.size && categories[1].includes(last))) {
    if (/含|收费|免费|加钱|付钱|另付|includ|free|complimentary|extra charge/.test(text)) found.add('included');
    if (/带走|打包|pack|to go|take it/.test(text)) found.add('takeaway');
    if (/哪里|哪[儿层里]|几楼|地点|where|location|floor/.test(text)) found.add('dining');
    if (/几点|什么时候|开始|结束|时段|what time|when|end|finish|start|open|close/.test(text)) found.add('breakfast');
  }
  if (found.has('luggage')) {
    if (['lift','rail','airport','metro','taxi'].some(key => found.has(key)) &&
        !/寄存|存包|存放|保管|store|leave|storage|keep/.test(text)) found.delete('luggage');
    if (!/房间|房卡|提前入住|room|arrive late|check ?in early|early check ?in|晚到|半夜/.test(text)) {
      found.delete('early');
      found.delete('late');
    }
    if (!/几点|what time|什么时候退房/.test(text)) {
      found.delete('checkin');
      found.delete('checkout');
    }
    if (/寄存|存包|保管|leave.*bags?|store.*bag|storage/.test(text) &&
        !/去哪|去哪里|怎么去|怎么走|附近|推荐|walk nearby|how (?:do|can)|get to|directions|station/.test(text)) {
      found.delete('walk');
      found.delete('rail');
    }
  }
  if (found.has('extend')) found.delete('checkout');
  if (found.has('checkout')) found.delete('early');
  if (['late','early','documents'].some(key => found.has(key))) found.delete('checkin');
  if (['rooms','breakfast','airport','rail'].some(key => found.has(key)) &&
      !/提前入住|early check ?in|check ?in early/.test(text)) found.delete('early');
  if (found.has('dining') || ((found.has('takeaway') || found.has('included')) &&
      !/几点开|几点结束|早餐时间|时段|when.*served|opening hours/.test(text))) found.delete('breakfast');
  if ((found.has('takeaway') || found.has('late') || found.has('checkout')) &&
      !/怎么去|路线|地铁|打车|怎么走|交通|get to|route|taxi|metro|reach the airport/.test(text)) {
    found.delete('airport');
    found.delete('rail');
  }
  if (['airport','rail'].some(key => found.has(key))) {
    found.delete('metro');
    found.delete('taxi');
  }
  if (['road','metro','xian','river','taxi','rail','airport'].some(key => found.has(key))) found.delete('walk');
  if (['owner','use','hotel','brick','tea'].some(key => found.has(key)) &&
      !/哪年动工|何时建|什么时候建|哪一年|哪年建|when.*built|built.*when/.test(text)) found.delete('year');
  if (found.has('hotel') && /before.*(?:became|turned into)|原来.*什么|之前.*什么/.test(text)) found.delete('hotel');
  if (found.has('hotel')) found.delete('use');
  if (found.has('owner') && !/茶道|茶贸|tea (?:road|route|trade)/.test(text)) found.delete('tea');
  if (found.size > 1 && !/建于|建成|建造|这栋|巴公房子|建的|这座|how old|built|history of (?:the |this )?(?:building|bagong)/.test(text)) found.delete('year');
  if (found.has('early') && found.has('late')) found.delete('early');
  if (found.has('documents') && found.has('rooms')) found.delete('rooms');
  if (found.has('xian')) found.delete('brick');
  if (found.has('rooms')) found.delete('checkin');
  if (categories[5].includes(last) && !found.size && /when|哪年|何时/.test(text)) found.add('year');
  if (!found.size && categories[5].includes(last) && /who|谁/.test(text)) found.add('owner');
  if (!found.size && last && /^(?:那|它|这里|这个|那里|and |what about )?(?:几点|在哪|何时|什么时候|到几点|where is it|when does it|what time|how late|does it close)/.test(text)) found.add(last);
  return [...found].slice(0,3);
}

function node(tag, text) {
  const item = document.createElement(tag);
  item.textContent = text;
  return item;
}
function button(text, action, selected) {
  const item = node('button', text);
  item.onclick = action;
  if (selected !== undefined) item.setAttribute('aria-pressed',selected);
  return item;
}
function renderOptions() {
  el('topics').replaceChildren(...groups.map((group,i) => button(group[lang], () => {
    category = i;
    current = [];
    warning = '';
    render();
  }, category === i)));
  el('options').replaceChildren(...categories[category].map(key =>
    button(guide.entries[key].title[lang], () => show([key]), current.includes(key))));
}
function show(keys) {
  current = keys;
  warning = keys.length ? '' : 'unknown';
  if (keys.length) category = categories.findIndex(items => items.includes(keys[0]));
  render();
  el('result').scrollIntoView({block:'nearest'});
}

function renderAnswer() {
  const result = el('result');
  result.replaceChildren();
  result.hidden = !warning && !current.length;
  if (warning === 'private') {
    result.textContent = choose('输入已清除。请到大堂前台当面出示证件。','Your input was cleared. Please show your ID in person at the front desk.');
    return;
  }
  if (warning) {
    result.textContent = choose('这件事需要前台核实。您也可以从下方选择一个相关主题。','The front desk can check that for you. You can also choose a topic below.');
  }
  for (const key of current) {
    const {answer,title,refs} = guide.entries[key];
    const article = document.createElement('article');
    article.append(node('h2',title[lang]),node('p',answer[lang]));
    if (!refs.length) article.append(node('small',choose('赛事演示须知','Sample guest policy')));
    for (const ref of refs) {
      const english = ref.publisher === 'China Daily';
      const citation = choose(ref.publisher + ' · ' + ref.title, english ? 'China Daily · ' + ref.title : 'Source in Chinese');
      const link = node('a', citation + ' · ' + ref.date + ' ↗');
      link.title = choose(ref.summary_zh,ref.summary_en);
      link.href = ref.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      if (lang && !english) link.prepend(ref.summary_en + ' ');
      article.append(link);
    }
    result.append(article);
  }
  const topic = current.find(key => guide.entries[key].desk);
  if (topic || warning) {
    const action = button(choose('联系前台确认','Contact the front desk'), contact);
    action.className = 'primary';
    action.disabled = busy();
    result.append(document.createElement('br'),action);
  }
}

function render() {
  document.documentElement.lang = lang ? 'en' : 'zh-CN';
  el('zh').setAttribute('aria-pressed',!lang);
  el('en').setAttribute('aria-pressed',!!lang);
  el('name').textContent = choose('巴公有礼','Bagong Concierge');
  el('contact').textContent = choose('联系前台','Front desk');
  el('contact').disabled = busy();
  el('welcome').replaceChildren(choose('欢迎来到','Welcome to'),document.createElement('br'),choose('巴公房子','Bagong House'));
  el('sub').textContent = choose('想问入住安排，还是听听老汉口的故事？','Ask about your stay or explore old Hankou.');
  el('art').textContent = choose('AI 生成插画','AI illustration');
  el('question').placeholder = current.length ? choose('继续提问…','Ask a follow-up…') : choose('试试问「早餐几点结束？」','When is breakfast?');
  el('question').setAttribute('aria-label',choose('住客提问','Ask a question'));
  el('send').textContent = choose('提问 ↑','Ask ↑');
  el('hint').textContent = choose('赛事演示须知 · 请勿输入任何证件信息','Sample guest policy · Please keep ID details private');
  el('topics').setAttribute('aria-label',choose('服务主题','Topics'));
  renderOptions();
  renderAnswer();
  renderTicket();
}

function busy() {
  const ticket = requests.get(activeTopic());
  return ticket && ['sending','new','accepted'].includes(ticket.state);
}

function activeTopic() {
  return current.find(key => guide.entries[key].desk) || current[0] || 'help';
}

function renderTicket() {
  const box = el('ticket');
  const previous = el('earlier');
  const requestState = requests.get(activeTopic());
  previous.replaceChildren();
  for (const ticket of requests.values()) {
    if (ticket === requestState || ['expired','offline'].includes(ticket.state)) continue;
    const subject = guide.entries[ticket.topic]?.title[lang] || choose('人工协助','Assistance');
    const label = ticket.reply ? choose('查看前台答复','View reply') : choose('查看请求','View request');
    previous.append(button(label + ' · ' + subject, () => show(ticket.topic === 'help' ? [] : [ticket.topic])));
  }
  previous.hidden = !previous.children.length;
  box.hidden = !requestState;
  box.replaceChildren();
  if (!requestState) return;
  const {topic,state,reply,id,online} = requestState;
  const status = {
    sending:['正在联系演示前台…','Contacting the demo desk…'],
    new:['已送达演示前台，等待接单。','Sent to the demo front desk. Waiting for a team member.'],
    accepted:['前台已接单，正在核实。','The front desk has picked up your request and is checking.'],
    offline:['演示前台离线，请求未送达。请到一楼大堂前台。','The demo desk is offline. Your request wasn’t sent. Please visit the lobby.'],
    retry:['暂时无法确认状态，请重试或到大堂前台。','We couldn’t confirm the status. Please retry or visit the lobby.'],
    expired:['请求已失效，请到一楼前台核实。','This request has expired. Please check at the front desk.']
  };
  const title = guide.entries[topic]?.title[lang] || choose('人工协助','Assistance');
  box.replaceChildren(node('strong', title + (id ? ' · #'+id : '')), node('p',(reply || status[state])[lang]));
  if (online === false && !reply && busy()) {
    box.append(node('p',choose('前台已离线，正在自动重连。急事请到大堂。','The desk is offline. Reconnecting automatically. For urgent help, please visit the lobby.')));
    box.append(button(choose('立即重连','Reconnect now'),() => poll(requestState)));
  }
  if (['offline','retry'].includes(state)) box.append(button(choose('重试','Retry'),() => sendRequest(requestState)));
}

async function post(path, body) {
  return fetch('/'+path,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify(body),signal:AbortSignal.timeout(5000)});
}
function contact() {
  if (busy()) return;
  const topic = activeTopic();
  const previous = requests.get(topic);
  const retry = ['retry','offline'].includes(previous?.state);
  sendRequest(retry ? previous : {key:crypto.randomUUID().replaceAll('-',''),topic,lang:choose('zh','en')});
}
async function sendRequest(ticket) {
  if (ticket.state === 'sending') return;
  requests.set(ticket.topic,ticket);
  ticket.state = 'sending';
  render();
  el('ticket').scrollIntoView({block:'nearest'});
  try {
    const {key,topic,lang} = ticket;
    const res = await post('request',{key,topic,lang});
    if (res.status === 503) ticket.state = 'offline';
    else if (res.ok) Object.assign(ticket,await res.json());
    else ticket.state = 'retry';
  } catch {
    ticket.state = 'retry';
  }
  updateTicket(ticket);
}
function updateTicket(ticket) {
  if (requests.get(ticket.topic) !== ticket) return;
  if (activeTopic() === ticket.topic) render();
  else renderTicket();
  if (['new','accepted'].includes(ticket.state)) {
    ticket.timer = setTimeout(() => poll(ticket),1500);
  }
}
async function poll(ticket) {
  if (ticket.checking || requests.get(ticket.topic) !== ticket) return;
  clearTimeout(ticket.timer);
  ticket.checking = true;
  const oldState = ticket.state;
  const wasOnline = ticket.online;
  try {
    const res = await post('status',{key:ticket.key});
    if (res.status === 404) ticket.state = 'expired';
    else if (res.ok) Object.assign(ticket,await res.json());
    else ticket.state = 'retry';
  } catch {
    ticket.state = 'retry';
  } finally {
    ticket.checking = false;
  }
  if (oldState !== ticket.state || wasOnline !== ticket.online) updateTicket(ticket);
  else ticket.timer = setTimeout(() => poll(ticket),1500);
}

el('ask').onsubmit = event => {
  event.preventDefault();
  const text = normalize(el('question').value);
  el('question').value = '';
  if (!text || !guide) return;
  if (/[\u3400-\u9fff]/.test(text)) lang = 0;
  else if (/[a-z]/.test(text)) lang = 1;
  if (sensitive(text)) {
    warning = 'private';
    current = [];
    render();
    return;
  }
  show(resolve(text));
};
fetch('/guide').then(res => res.json()).then(data => {
  guide = data;
  for (const [key, entry] of Object.entries(guide.entries)) {
    for (const alias of entry.aliases) aliases.set(aliasKey(alias),key);
  }
  el('zh').onclick = () => { lang = 0; render(); };
  el('en').onclick = () => { lang = 1; render(); };
  el('contact').onclick = contact;
  el('send').disabled = false;
  render();
}).catch(() => {
  el('hint').textContent = '请重启助手后刷新页面 / Please restart the demo and refresh.';
});
