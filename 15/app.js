import { icon, dolphin, campusMap } from './art.js';

const $ = selector => document.querySelector(selector);
const main = $('#main');
const dialog = $('#sheet');
const navigation = {desk: '派单台', people: '豚豚名册', rules: '匹配规则', stats: '验收统计'};
const factors = {distance: '距离', free: '空闲', will: '意愿', credit: '信用'};
const liveStates = ['询问中', '待扩围'];
let state, draft, preview, dialogOrder;
let view = 'desk';
let statsTab = 'test';
let busy = false;
let editSequence = 0;
let previewTimer, noticeTimer;
let selectedExample = 0;

function escape(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

function notify(message) {
  clearTimeout(noticeTimer);
  const node = $('#notice');
  node.textContent = message;
  node.hidden = false;
  noticeTimer = setTimeout(() => { node.hidden = true; }, 3200);
}

async function request(url, body) {
  const options = body ? {
    method: 'POST', headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({version: state.version, ...body})
  } : {};
  const response = await fetch(url, options);
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || '读取失败，请刷新页面');
  return result;
}

function values(form) {
  const data = Object.fromEntries(new FormData(form));
  form.querySelectorAll('input[type=number]').forEach(input => data[input.name] = input.valueAsNumber);
  return data;
}

function button(action, label, symbol, style = 'secondary', attrs = '') {
  return `<button type="button" class="${style}" data-act="${action}" ${attrs}>
    ${symbol ? icon(symbol) : ''}${label}</button>`;
}

function field(label, name, value, options = {}) {
  const {type = 'text', min, max, choices, suffix, attrs = '', wide = false} = options;
  let control;
  if (choices) {
    const list = choices.map(item => `<option ${value === item ? 'selected' : ''}>${escape(item)}</option>`).join('');
    control = `<select name="${name}" ${attrs}>${list}</select>${icon('down', 16)}`;
  } else {
    control = `<input type="${type}" name="${name}" value="${escape(value)}" required
      ${min !== undefined ? `min="${min}" max="${max}"` : ''} ${attrs}>`;
  }
  return `<label class="field ${wide ? 'wide' : ''}"><span>${label}</span>
    <span class="control ${suffix ? 'suffix' : ''}">${control}${suffix ? `<span>${suffix}</span>` : ''}</span></label>`;
}

function numberField(label, key, value, min, max, suffix = '') {
  return field(label, key, value, {type: 'number', min, max, suffix, attrs: 'inputmode="numeric"'});
}

function showDialog(title, html, wide = false) {
  dialog.className = wide ? 'large' : '';
  dialog.innerHTML = `<div class="sheet-title"><h2 id="sheet-title">${title}</h2>
    ${button('close', '', 'close', 'icon-button', 'aria-label="关闭"')}</div>
    <div class="sheet-body">${html}<p class="error" role="alert" hidden></p></div>`;
  if (!dialog.open) dialog.showModal();
  $('.sheet-body').scrollTop = 0;
  dialog.querySelector('button').focus({preventScroll: true});
}

function errorMessage(error) {
  const target = dialog.open ? dialog.querySelector('.error') : $('#error');
  const message = error instanceof TypeError ? '连接中断，请检查本地服务并刷新页面' : error.message;
  if (!target) return notify(message);
  target.textContent = message;
  target.hidden = false;
  if (target.getBoundingClientRect().bottom > innerHeight || dialog.open) {
    target.scrollIntoView({block: 'nearest'});
  }
}

function bar() {
  $('#bar').innerHTML = `<div class="bar-content">
    <a href="#desk" class="brand" aria-label="豚豚接力，返回派单台">${dolphin()}豚豚接力</a>
    <nav aria-label="主导航">${Object.entries(navigation).map(([key, name]) =>
      `<a href="#${key}" ${view === key ? 'aria-current="page"' : ''}>${icon(key, 19)}${name}</a>`
    ).join('')}</nav>
    <div class="bar-end"><span class="local">本机模拟</span>
      ${button('history', '派单记录', 'history', 'secondary compact')}</div></div>`;
}

function demandFields(d) {
  return `<div class="fields">
    ${field('求助内容', 'title', d.title, {wide: true, attrs: 'maxlength="40" minlength="2" placeholder="用一句话描述虚拟事项" autocomplete="off"'})}
    ${field('互助类型', 'kind', d.kind, {choices: state.types})}
    ${field('碰面地点', 'site', d.site, {choices: Object.keys(state.sites)})}
    ${field('开始时间', 'start', d.start, {type: 'time'})}
    ${numberField('预计用时', 'duration', d.duration, 1, 240, '分钟')}
    ${numberField('起始半径', 'radius', d.radius, 50, 2200, '米')}
    ${numberField('最低信用', 'minimum', d.minimum, 0, 100, '分')}
  </div>`;
}

function demandForm() {
  return `<form id="demand" class="panel left-panel">
    <div class="panel-head"><h1>新建求助</h1>${button('examples', '载入示例', 'sample', 'text-button')}</div>
    <p class="privacy">${icon('shield', 16)}仅用虚拟信息，请勿填写真实姓名或联系方式</p>
    ${demandFields(draft)}
    <a href="#rules" class="rule-line">
      ${icon('rules', 19)}<span>每轮最多 <strong>${state.rules.batch}</strong> 人，未接扩大 <strong>${state.rules.step}</strong> 米</span>${icon('right', 16)}
    </a>
    <p class="error" id="error" role="alert" hidden></p>
    <div class="form-actions">
      ${button('save', '存草稿', 'save')}
      <button class="primary" id="start" type="submit">${icon('send', 19)}发起首轮询问</button>
    </div>
  </form>`;
}

function currentTurn(order) {
  return order.status === '预览' ? order.next : order.rounds.at(-1);
}

function personById(order, id) {
  return order.ranking.find(p => p.id === id);
}

function breakdown(person) {
  return `<span class="score-strip" aria-hidden="true">${Object.keys(factors).map(k =>
    `<i class="${k}" style="width:${person.parts[k]}%"></i>`).join('')}</span>`;
}

function candidate(order, reply, index) {
  const p = personById(order, reply.id);
  const active = order.status === '询问中' && reply.status === '待应答';
  const isPreview = order.status === '预览';
  const selected = p.id === order.winner;
  let controls = '';
  if (active) {
    controls = `<div class="reply-controls">${['婉拒', '接单'].map(label =>
      button('reply', label, '', label === '接单' ? 'accept' : 'secondary compact',
        `data-id="${p.id}" data-status="${label}" aria-label="${p.name}${label}"`)).join('')}</div>`;
  } else if (!isPreview) {
    controls = `<span class="tag ${selected ? 'green' : ''}">${reply.status}</span>`;
  }
  return `<div class="candidate ${selected ? 'taken' : ''}">
    <button type="button" class="person-link" data-act="reason" data-id="${p.id}" aria-label="查看${p.name}的排序理由">
      <span class="rank">${index + 1}</span>${dolphin(p.id)}
      <span class="candidate-info">
        <span class="candidate-name">${p.name}${p.intent > p.will ? '<small>偏好吻合</small>' : ''}</span>
        <span class="facts">
          <span>${icon('pin', 15)}${p.meters} 米</span><span>${icon('clock', 15)}${p.start}–${p.end}</span>
          <span>意愿 ${p.intent}%</span><span>信用 ${p.credit}</span>
        </span>
      </span>
      <span class="score"><strong>${p.score.toFixed(2)}</strong> 分${breakdown(p)}</span>
      ${icon('right', 17)}
    </button>${controls}
  </div>`;
}

function renderMatches(order) {
  const turn = currentTurn(order);
  const isPreview = order.status === '预览';
  const title = isPreview ? '首轮推荐' : `第 ${turn?.number ?? 0} 轮询问`;
  const total = order.ranking.filter(p => !p.reasons.length).length;
  let intro = turn ? `范围内 ${turn.available} 人，${isPreview ? '推荐' : '已问'} ${turn.replies.length} 人` : '暂无可询问对象';
  if (isPreview && turn?.skips) intro = `近处无人，已扩至 ${turn.radius} 米`;
  const card = `<div class="panel result">
    <div class="panel-head"><div class="heading-line"><h2>${turn ? title : '匹配结果'}</h2>
      <span class="subtitle">${intro}</span></div>${button('ranking', '完整排序', 'list', 'text-button')}</div>
    ${turn ? turn.replies.map((reply, index) => candidate(order, reply, index)).join('') :
      `<div class="empty">${icon('aim', 30)}<h3>没有符合条件的豚豚</h3>
        <p>查看完整排序中的原因，或调整时间、最低信用与名册。</p></div>`}
    <div class="result-foot">${isPreview ? `<span>${total} / ${order.ranking.length} 人符合基本条件</span>` :
      `<span>累计已问 ${order.rounds.reduce((n, t) => n + t.replies.length, 0)} 人</span>`}
      <span>${icon('help', 15)}点击候选查看评分依据</span></div>
  </div>`;
  $('#matches').innerHTML = campusMap(state.sites, order, turn) + card;
  if (isPreview) {
    $('#start').disabled = !turn;
    $('#start').innerHTML = icon('send', 19) + (turn ? '发起首轮询问' : '暂无可询问对象');
  }
}

function schedulePreview() {
  const sequence = ++editSequence;
  const form = $('#demand');
  draft = values(form);
  clearTimeout(previewTimer);
  $('#error').hidden = true;
  $('#start').disabled = true;
  $('#matches').classList.add('updating');
  if (!form.checkValidity()) {
    $('#error').textContent = '请补全有效参数后查看匹配结果';
    $('#error').hidden = false;
    return;
  }
  previewTimer = setTimeout(async () => {
    try {
      const next = await request('/api/action', {action: 'preview', value: draft});
      if (sequence !== editSequence) return;
      preview = next;
      renderMatches(preview);
      $('#matches').classList.remove('updating');
    } catch (error) {
      if (sequence === editSequence) errorMessage(error);
    }
  }, 135);
}

function timeline(order) {
  return `<ol class="timeline">${order.rounds.map(turn => `<li>
    <div><b>第 ${turn.number} 轮</b><span>${turn.radius} 米 · 询问 ${turn.replies.length} 人</span></div>
    <p>${turn.replies.map(r => `<span class="${r.status === '接单' ? 'success' : ''}">${personById(order, r.id).name}${r.status}</span>`).join('')}</p>
    ${turn.skips ? `<small>已跳过 ${turn.skips} 个无人可问的范围</small>` : ''}
  </li>`).join('')}</ol>`;
}

function demandSummary(d) {
  return `<div class="demand-summary"><h2>${escape(d.title)}</h2>
    <p>${icon('pin', 16)}${d.site}<span>${d.kind}</span></p>
    <p>${icon('clock', 16)}${d.start} 开始 · ${d.duration} 分钟 · 信用 ≥ ${d.minimum}</p></div>`;
}

function livePanel(order) {
  const live = liveStates.includes(order.status);
  const next = order.next;
  const winner = order.winner && personById(order, order.winner);
  let actions, result;
  if (order.status === '询问中') {
    result = `<div class="info-box">${icon('wave', 21)}<span>可逐人模拟接单或婉拒，也可以按名册里的策略模拟本轮应答。</span></div>`;
    actions = button('simulate', '模拟本轮应答', 'run', 'primary') +
      `<div class="pair">${button('timeout', '待答者超时', 'clock')}${button('finish', '推演到结束', 'wave')}</div>`;
  } else if (order.status === '待扩围') {
    const names = next.replies.map(r => personById(order, r.id).name).join('、');
    result = `<div class="info-box expand-info">${icon('expand', 22)}<div><b>本轮无人接，准备扩围</b>
      <p>${currentTurn(order).radius} 米 → ${next.radius} 米，下一轮问${names}。已询问的豚豚会自动排除。</p></div></div>`;
    actions = button('ask', `扩至 ${next.radius} 米，发起第 ${next.number} 轮`,'send','primary') +
      button('finish', '推演到结束', 'wave');
  } else {
    result = winner ? `<div class="accepted">${dolphin(winner.id)}<div><h3>${winner.name}已接单</h3>
        <p>用时 ${order.rounds.length} 轮，已停止后续询问</p></div>${icon('check', 24)}</div>` :
      `<div class="info-box">${icon('aim', 22)}${order.status === '已取消' ? '求助已取消，所有待答询问已撤回。' :
        '已无可询问的候选。可查看筛选原因，调整条件再试。'}</div>`;
    actions = button('new','新建求助','add','primary') + button('record','查看本单复盘','history');
  }
  return `<section class="panel left-panel progress">
    <div class="panel-head"><h1>求助单 #${String(order.id).padStart(3, '0')}</h1>
      <span class="tag ${winner ? 'green' : 'blue'}">${order.status}</span></div>
    ${demandSummary(order.demand)}${result}
    <div class="timeline-wrap"><h3>询问轨迹</h3>${timeline(order)}</div>
    <p class="error" id="error" role="alert" hidden></p>
    <div class="progress-actions">${actions}${live ? button('cancel-confirm', '取消本单', '', 'text-button quiet') : ''}</div>
  </section>`;
}

function pageHead(title, hint, action = '') {
  return `<div class="page-head"><div><h1>${title}</h1><p>${hint}</p></div>${action}</div>
    <p id="error" class="error" role="alert" hidden></p>`;
}

function peoplePage() {
  const d = state.current?.demand ?? preview.demand;
  const badges = state.pool.map(p => `<button class="member" data-act="member" data-id="${p.id}" aria-label="编辑${p.name}">
    ${dolphin(p.id)}<strong>${p.name}</strong>
    <span>${Math.round(Math.hypot(p.x - state.sites[d.site][0], p.y - state.sites[d.site][1]))} 米</span>
    <span>${p.start}–${p.end}</span><span>${p.prefer}</span>
    <span>${p.will}%</span><span>${p.credit}</span>
    <span class="tag ${p.online ? 'blue' : ''}">${p.online ? p.mode : '已暂停'}</span>${icon('edit', 17)}</button>`).join('');
  return pageHead('豚豚名册', `${state.pool.filter(p => p.online).length} 位参与派单。点击任意一行编辑虚拟资料，已发出的求助沿用原名册。`,
    button('member', '新增豚豚', 'add', 'primary', 'data-id="0"')) +
    `<div class="panel table members"><div class="table-head member"><span>虚拟代号</span><span>距${d.site}</span>
      <span>空闲时段</span><span>偏好类型</span><span>基础意愿</span><span>信用</span><span>模拟应答</span><span>编辑</span></div>
      ${badges}</div>`;
}

function editMember(id) {
  const p = state.pool.find(p => p.id === id) ?? {
    id: 0, name: '', x: 900, y: 350, start: '09:00', end: '18:00', will: 80, credit: 90,
    prefer: state.types[0], mode: state.modes[0], online: true
  };
  showDialog(id ? `编辑豚豚 · ${p.name}` : '新增虚拟豚豚', `<form id="member-form" data-id="${p.id}">
    <div class="fields">
      ${field('虚拟代号', 'name', p.name, {attrs: 'maxlength="6" minlength="2" placeholder="仅用虚拟代号" autocomplete="off"'})}
      ${field('偏好类型', 'prefer', p.prefer, {choices: state.types})}
      ${field('空闲开始', 'start', p.start, {type: 'time'})}
      ${field('空闲结束', 'end', p.end, {type: 'time'})}
      ${numberField('基础意愿', 'will', p.will, 0, 100, '%')}
      ${numberField('信用分', 'credit', p.credit, 0, 100, '分')}
      ${numberField('向东坐标（0–2000）', 'x', p.x, 0, 2000, '米')}
      ${numberField('向南坐标（0–720）', 'y', p.y, 0, 720, '米')}
    </div>
    <div class="location-tools"><span>以校园左上角为原点</span>
      <select aria-label="将坐标移至地标" id="relocate"><option value="">移至校园地标</option>
        ${Object.keys(state.sites).map(s => `<option>${s}</option>`).join('')}</select></div>
    <div class="fields">
      ${field('模拟应答', 'mode', p.mode, {choices: state.modes})}
      <label class="toggle"><input type="checkbox" name="online" ${p.online ? 'checked' : ''}>参与派单</label>
    </div>
    <p class="muted">按条件应答时，意愿至少 80%、前后各空出 10 分钟、距离在 850 米内才接单。预设未应答会模拟超时。</p>
    <button class="primary full">${icon('save')}保存豚豚</button>
  </form>`);
}

function ruleChart(rules) {
  const sum = Object.keys(factors).reduce((n, k) => n + (rules[k] || 0), 0);
  return `<div class="rule-chart">${Object.keys(factors).map(k => {
    const pct = sum ? (rules[k] || 0) * 100 / sum : 0;
    return `<div><span class="dot ${k}"></span>${factors[k]}<b>${+pct.toFixed(1)}%</b></div>`;
  }).join('')}</div>`;
}

function rulesPage() {
  const rules = state.rules;
  return pageHead('匹配规则', '修改后用于新的求助与自测。进行中的派单保留发起时的规则。') +
    `<div class="rule-layout">
      <form class="panel" id="rules-form">
        <div class="panel-head"><h2>评分权重</h2>${button('defaults', '填入默认值', 'replay', 'text-button')}</div>
        <div class="fields">${Object.keys(factors).map(k =>
          numberField(factors[k] + '权重', k, rules[k], 0, 100)).join('')}</div>
        <div id="weights">${ruleChart(rules)}</div>
        <h2>扩围方式</h2>
        <div class="fields">
          ${numberField('每轮最多询问', 'batch', rules.batch, 1, 3, '人')}
          ${numberField('每轮扩大半径', 'step', rules.step, 50, 1500, '米')}
        </div>
        <button class="primary full">${icon('save')}保存规则</button>
      </form>
      <section class="panel guide"><h2>为什么先问这几位？</h2>
        <p>先排除暂停、意愿为零、信用不足、空闲未覆盖全程的豚豚。每轮仅在半径内尚未询问的候选中，按总分从高到低选择。</p>
        <dl>
          <dt><i class="dot distance"></i>距离</dt><dd>按虚拟坐标计算直线距离，四舍五入到米。每远 15 米减 1 分，1500 米及以上为 0 分。</dd>
          <dt><i class="dot free"></i>空闲</dt><dd>覆盖全程得 60 分，任务前后较短的空闲余量每分钟加 4/3 分，30 分钟满分。</dd>
          <dt><i class="dot will"></i>意愿</dt><dd>基础意愿大于零且偏好与求助类型相同，加 10 个百分点，最高 100%。</dd>
          <dt><i class="dot credit"></i>信用</dt><dd>采用名册中的虚拟信用分，达到求助设定的最低值才能入选。</dd>
        </dl>
        <p>比例按输入权重之和折算，各项贡献保留两位小数再相加。同分依次优先距离近、信用高、编号小的豚豚。</p>
        <p>全部婉拒或超时后再扩围，跳过空范围。直到有人接单或无人可问，同一单每位只问一次。</p>
      </section>
    </div>`;
}

function explain(order, p) {
  const rules = order.rules;
  const total = Object.keys(factors).reduce((n, k) => n + rules[k], 0);
  const turn = [...order.rounds, order.next].filter(Boolean).find(t => t.replies.some(r => r.id === p.id));
  const prior = order.rounds.filter(t => t.number < (turn?.number ?? Infinity)).flatMap(t => t.replies.map(r => r.id));
  const alternatives = turn ? order.ranking.filter(x => !x.reasons.length && !prior.includes(x.id) && x.meters <= turn.radius) : [];
  const position = alternatives.indexOf(p);
  const other = alternatives[position + 1] || alternatives[position - 1];
  const comparison = other ? `${p.score === other.score ? '同分，按距离、信用和编号决定先后。' :
    `比${other.name}${p.score > other.score ? '高' : '低'} ${Math.abs(p.score - other.score).toFixed(2)} 分。`}` : '';
  const why = turn ? `第 ${turn.number} 轮 ${turn.radius} 米内共 ${turn.available} 位可问，${p.name}排第 ${position + 1}。${comparison}` :
    p.reasons.join('，') || '通过基本条件，本轮按范围和人数上限选取。';
  const detail = {
    distance: `距${order.demand.site} ${p.meters} 米，按直线测算`,
    free: `${p.start}–${p.end}，前后最少余 ${p.margin} 分钟`,
    will: p.intent > p.will ? `基础 ${p.will}%，偏好吻合后 ${p.intent}%` : `基础意愿 ${p.will}%，无加成`,
    credit: `信用 ${p.credit} 分，门槛 ${order.demand.minimum} 分`
  };
  return `<div class="reason-heading">${dolphin(p.id)}<div><h3>${p.name}</h3>
    <span>${order.demand.kind} · ${order.demand.start} 起 ${order.demand.duration} 分钟</span></div>
    <b>${p.reasons.length ? '已筛除' : p.score.toFixed(2) + ' 分'}</b></div>
    <p class="info-box">${why}</p>${p.reasons.length ? '' :
      `<div class="reason-details">${Object.keys(factors).map(k =>
        `<div><span><i class="dot ${k}"></i>${factors[k]} · ${+(100 * rules[k] / total).toFixed(1)}%</span>
          <b>+${p.parts[k].toFixed(2)}</b><p>${detail[k]}</p></div>`).join('')}</div>
      <p class="muted">${Object.values(p.parts).map(n => n.toFixed(2)).join(' + ')} = ${p.score.toFixed(2)} 分。应答策略不参与计分。</p>`}`;
}

function showRanking(order) {
  dialogOrder = order;
  const turn = currentTurn(order);
  const radius = turn?.radius ?? order.demand.radius;
  const prior = new Set(order.rounds.slice(0, -1).flatMap(t => t.replies.map(r => r.id)));
  const chosen = turn?.replies.map(r => r.id) ?? [];
  const groups = [
    ['本轮入选', p => chosen.includes(p.id)],
    ['范围内候补', p => p.meters <= radius],
    ['范围外候补', () => true]
  ];
  const available = order.ranking.filter(p => !p.reasons.length && !prior.has(p.id));
  const buckets = groups.map(() => []);
  available.forEach(p => buckets[groups.findIndex(([, matches]) => matches(p))].push(p));
  buckets.push(order.ranking.filter(p => prior.has(p.id)), order.ranking.filter(p => p.reasons.length));
  const labels = [...groups.map(g => g[0]), '前轮已问，自动排除', '不符合条件'];
  showDialog('完整排序', `<p class="muted">${order.demand.site}周边 ${radius} 米，每轮最多问 ${order.rules.batch} 人。点开行可核对评分。</p>
    ${buckets.map((bucket, i) => bucket.length ? `<h3 class="group-title">${labels[i]} · ${bucket.length}</h3>${bucket.map(p =>
      `<button class="rank-row" data-act="rank-detail" data-id="${p.id}">${dolphin(p.id)}<b>${p.name}</b>
      <span>${p.reasons.length ? p.reasons.join('，') :
        `${p.meters} 米 · ${p.start}–${p.end} · 意愿 ${p.intent}% · 信用 ${p.credit}`}</span>
      <strong>${p.reasons.length ? '筛除' : p.score.toFixed(2)}</strong>${icon('right', 16)}</button>`).join('')}` : '').join('')}`,
    true);
}

function showRecord(order) {
  dialogOrder = order;
  const who = order.winner ? personById(order, order.winner).name + '接单' : order.status;
  const count = order.rounds.reduce((n, t) => n + t.replies.length, 0);
  const rules = order.rules;
  showDialog(`${order.id ? '求助单 #' + order.id : '自测'}复盘`,
    `${demandSummary(order.demand)}
    <div class="info-box">${who} · 共 ${order.rounds.length} 轮 · 询问 ${count} 人</div>
    ${timeline(order)}
    <p class="muted">起始 ${order.demand.radius} 米，每次扩 ${rules.step} 米，每轮最多 ${rules.batch} 人。点击代号查看当轮排序依据。</p>
    ${order.rounds.map(turn => `<div class="reply-history">${turn.replies.map(r => {
      const p = personById(order, r.id);
      return `<button class="rank-row" data-act="record-reason" data-id="${p.id}">${dolphin(p.id)}
        <b>${p.name}</b><span>第 ${turn.number} 轮 · ${r.via || '尚未应答'} · ${r.status}</span>
        <strong>${p.score.toFixed(2)}</strong>${icon('right', 16)}</button>`;
    }).join('')}</div>`).join('')}
    ${button('ranking-record', '查看最终轮候选与筛除原因', 'list', 'text-button')}`);
}

function resultRows(rows, testing = false) {
  if (!rows.length) return '<div class="empty"><p>暂无记录，发起一条求助后可在这里复盘。</p></div>';
  return `<div class="table dispatch-table">
    <div class="outcome table-head"><span>编号</span><span>求助内容</span><span>地点与时间</span>
      <span>轮数</span><span>已问</span><span>单轮最多</span><span>接单结果</span><span></span></div>
    ${rows.map((row, index) => {
      const d = row.demand;
      const id = testing ? index : row.id;
      const attrs = testing ? `data-index="${id}"` : `data-id="${id}"`;
      return `<div class="outcome"><span class="serial">${String(testing ? index + 1 : id).padStart(2, '0')}</span>
        <strong>${escape(d.title)}</strong><span>${d.site} ${d.start}</span>
        <span>${row.count ?? '–'} 轮</span><span>${row.asked ?? '–'} 人</span><span>${row.peak ?? '–'} 人</span>
        <span class="${row.winner ? 'success' : ''}">${row.winner ? row.winner + '接单' : row.status || '待测'}</span>
        <div>${row.status ? button(testing ? 'test-detail' : 'history-detail','复盘','','text-button', attrs) : ''}
        ${testing ? button('edit-case','编辑','','text-button',attrs) : ''}</div></div>`;
    }).join('')}</div>`;
}

function metrics(s) {
  const result = s.passed ? '达标' : s.total < 10 ? '未满十条' : '未达标';
  const tone = s.passed ? 'green' : 'blue';
  return `<div class="metrics">
    <div><span>已接单</span><strong>${s.wins}<small> / ${s.total} 条</small></strong></div>
    <div><span>接单平均轮次</span><strong>${s.average === null ? '–' : s.average.toFixed(2)}<small> 轮</small></strong></div>
    <div><span>三轮内接单</span><strong>${s.within}<small> 条</small></strong></div>
    <div><span>单轮最多</span><strong>${s.peak}<small> 人</small></strong></div>
    <div><span>同单重复询问</span><strong>${s.duplicates}<small> 次</small></strong></div>
    <span class="tag ${tone}">${result}</span></div>
    <p class="metric-note">接单共 ${s.sum} 轮 ÷ ${s.wins} 条已接单求助${s.wins ? '' : '（暂无均值）'}，其余 ${s.total - s.wins} 条计入总数。十条全接、平均 ≤ 3 轮、每轮 ≤ 3 人且无重复才达标。</p>`;
}

function statsPage() {
  const test = statsTab === 'test';
  const report = state.report;
  const rows = test ? report?.rows ?? state.cases.map(demand => ({demand})) : state.recent;
  const stats = test ? report?.stats : state.stats;
  const stamp = report ? `上次自测 ${report.time.replace('T',' ')}` : '可编辑任一求助，自测使用当前名册与规则';
  return pageHead('验收统计', test ? stamp : '按发起顺序取最近十条，含取消、无匹配和待应答的求助。',
    test ? button('test', report ? '重新运行十条自测' : '运行十条自测', 'run', 'primary') : '') +
    `<div class="switcher">${['test','live'].map((v,i) => button('stats-tab', i ? '现场派单' : '十条自测', '',
      v === statsTab ? 'active' : '', `data-tab="${v}" aria-pressed="${v === statsTab}"`)).join('')}</div>
    <section class="panel report">${stats ? metrics(stats) :
      '<p class="info-box">按每位豚豚的模拟策略逐轮询问。自测独立统计，修改名册、规则或用例后需重新运行。</p>'}
      ${resultRows(rows, test)}</section>`;
}

function render() {
  clearTimeout(previewTimer);
  $('#notice').hidden = true;
  editSequence++;
  bar();
  if (view === 'desk') {
    main.innerHTML = `<div class="desk-layout ${state.current ? 'has-order' : ''}">
      ${state.current ? livePanel(state.current) : demandForm()}
      <section id="matches" aria-label="校园位置与候选排序" aria-live="polite"></section></div>`;
    renderMatches(state.current ?? preview);
    if (!state.current && JSON.stringify(draft) !== JSON.stringify(preview.demand)) schedulePreview();
  }
  if (view === 'people') main.innerHTML = peoplePage();
  if (view === 'rules') main.innerHTML = rulesPage();
  if (view === 'stats') main.innerHTML = statsPage();
}

async function commit(action, value = {}, message = '') {
  if (busy) return;
  busy = true;
  clearTimeout(previewTimer);
  editSequence++;
  try {
    const updated = await request('/api/action', {action, value});
    state = updated;
    if (['save', 'new', 'start'].includes(action)) draft = {...state.draft};
    preview = state.preview;
    if (dialog.open) dialog.close();
    render();
    if (message) notify(message);
    const focusTarget = {start: '[data-act=simulate]', ask: '[data-act=simulate]', new: '[name=title]',
      member: `.member[data-id="${value.id || state.pool.at(-1).id}"]`, test: '[data-act=test]',
      rules: '#rules-form button.primary', save: '[data-act=save]',
      case: `[data-act="edit-case"][data-index="${value.index}"]`};
    let focus = focusTarget[action];
    if (['reply','simulate','timeout','finish','cancel'].includes(action)) {
      focus = state.current.status === '询问中' ? '.reply-controls button' :
        state.current.status === '待扩围' ? '[data-act=ask]' : '[data-act=new]';
    }
    if (focus && $(focus)) $(focus).focus({preventScroll: true});
    if (['start', 'new', 'cancel', 'ask', 'finish', 'simulate', 'timeout'].includes(action) ||
        (action === 'reply' && state.current.status !== '询问中')) window.scrollTo(0, 0);
  } catch (error) {
    errorMessage(error);
  } finally {
    busy = false;
  }
}

function examplesDialog() {
  showDialog('载入虚拟求助', `<p class="muted">选择一项填入表单，参数均可继续修改。</p>
    ${state.examples.map((d, i) => `<button class="example" data-act="load" data-index="${i}">
      <b>${escape(d.title)}</b><span>${d.site} · ${d.start} · ${d.duration} 分钟</span>${icon('right')}</button>`).join('')}`);
}

function afterNavigation() {
  view = Object.hasOwn(navigation, location.hash.slice(1)) ? location.hash.slice(1) : 'desk';
  if (dialog.open) dialog.close();
  render();
  main.focus({preventScroll: true});
  window.scrollTo(0, 0);
}

async function act(control) {
  const action = control.dataset.act;
  const id = Number(control.dataset.id);
  const index = Number(control.dataset.index);
  const order = state.current || preview;
  if (action === 'close') return dialog.close();
  if (action === 'examples') return examplesDialog();
  if (action === 'load') {
    selectedExample = index;
    draft = {...state.examples[index]};
    dialog.close();
    render();
    $('#demand [name=title]').focus();
    return;
  }
  if (action === 'save') {
    if ($('#demand').reportValidity()) await commit('save', values($('#demand')), '草稿已保存在本机');
    return;
  }
  if (action === 'new') {
    selectedExample = (selectedExample + 1) % state.examples.length;
    return commit('new', state.examples[selectedExample]);
  }
  if (action === 'reason') return showDialog('排序理由', explain(order, personById(order, id)));
  if (action === 'ranking') return showRanking(order);
  if (action === 'ranking-record' || action === 'back-ranking') return showRanking(dialogOrder);
  if (action === 'back-record') return showRecord(dialogOrder);
  if (['rank-detail', 'record-reason'].includes(action)) {
    const back = action === 'rank-detail' ? 'back-ranking' : 'back-record';
    return showDialog('排序理由', explain(dialogOrder, personById(dialogOrder, id)) +
      button(back, '返回列表', '', 'secondary'));
  }
  if (action === 'record') return showRecord(order);
  if (action === 'history') {
    const rows = await request('/api/history');
    return showDialog('派单记录', resultRows(rows), true);
  }
  if (action === 'history-detail') return showRecord(await request(`/api/orders/${id}`));
  if (action === 'test-detail') return showRecord(await request(`/api/report/${index}`));
  if (action === 'member') return editMember(id);
  if (action === 'defaults') {
    const form = $('#rules-form');
    Object.entries(state.defaults).forEach(([k, v]) => form.elements.namedItem(k).value = v);
    $('#weights').innerHTML = ruleChart(state.defaults);
    return;
  }
  if (action === 'stats-tab') {
    statsTab = control.dataset.tab;
    render();
    $('.switcher .active').focus({preventScroll: true});
    return;
  }
  if (action === 'edit-case') {
    return showDialog(`编辑第 ${index + 1} 条自测`,
      `<form id="case-form" data-index="${index}">${demandFields(state.cases[index])}
        <p class="muted">仅使用虚拟数据。保存后请重新运行十条自测。</p>
        <button class="primary full">${icon('save')}保存用例</button></form>`);
  }
  if (action === 'test') return commit('test');
  if (action === 'cancel-confirm') {
    return showDialog('取消这条求助？', `<p>待应答的询问将撤回，已发出的记录会保留在现场统计中。</p>
      <div class="pair">${button('close', '继续派单')}${button('cancel','确认取消','','primary')}</div>`);
  }
  if (action === 'reply') return commit('reply', {order: order.id, id, status: control.dataset.status});
  if (['ask','simulate','timeout','finish','cancel'].includes(action)) {
    return commit(action, {order: order.id});
  }
}

dialog.addEventListener('close', () => {
  if (!dialog.open) {
    dialog.replaceChildren();
    dialogOrder = undefined;
  }
});

document.addEventListener('click', event => {
  const control = event.target.closest('[data-act]');
  if (control && !busy) act(control).catch(errorMessage);
});

document.addEventListener('submit', event => {
  event.preventDefault();
  const form = event.target;
  const data = values(form);
  if (form.id === 'demand' && !$('#start').disabled) commit('start', data);
  if (form.id === 'rules-form') commit('rules', data, '规则已保存');
  if (form.id === 'member-form') {
    data.id = Number(form.dataset.id);
    data.online = form.elements.namedItem('online').checked;
    commit('member', data, '名册已保存');
  }
  if (form.id === 'case-form') {
    data.index = Number(form.dataset.index);
    commit('case', data, '自测用例已保存');
  }
});

document.addEventListener('input', event => {
  if (event.target.form?.id === 'demand') schedulePreview();
  if (dialog.open) dialog.querySelector('.error').hidden = true;
  if (event.target.form?.id === 'rules-form') {
    $('#error').hidden = true;
    $('#weights').innerHTML = ruleChart(values(event.target.form));
  }
});

document.addEventListener('change', event => {
  const input = event.target;
  if (input.id === 'relocate' && input.value) {
    const [x, y] = state.sites[input.value];
    input.form.elements.namedItem('x').value = x;
    input.form.elements.namedItem('y').value = y;
    input.value = '';
  }
});

async function init() {
  try {
    state = await request('/api/state');
    draft = {...state.draft};
    preview = state.preview;
    window.addEventListener('hashchange', afterNavigation);
    afterNavigation();
  } catch (error) {
    main.innerHTML = '<div class="empty"><p>无法读取本机派单台，请确认服务已启动并刷新页面。</p></div>';
  }
}

init();
