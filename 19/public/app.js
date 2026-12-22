const byId = id => document.getElementById(id);
const reviews = [];
let page = 'all';
let filter = '全部';
let selected;
let noticeTimer;
function priority(row) {
  if (foodSafety.test(normalizeReview(row.text))) return 2;
  return row.category === '差评' ? 1 : 0;
}

function canOffer(row) {
  return !row.sent && priority(row) === 1;
}

function offerLine(row) {
  if (!canOffer(row) || !row.offer) return '';
  if (row.offer.endsWith('代金券')) return '我们也想送您一张' + row.offer + '，给您赔个不是。';
  return '我们也想请您吃一份' + row.offer + '，表达一点歉意。';
}

function fullReply(row) {
  const line = offerLine(row);
  const body = row.reply.trim();
  return line && body ? body + '\n' + line : body;
}

function save() {
  try {
    savePlatformDrafts();
    byId('storage').textContent = '';
  } catch {
    byId('storage').textContent = '无法写入本机，请保持此页面打开。';
  }
}

function notify(message) {
  clearTimeout(noticeTimer);
  byId('notice').textContent = message;
  byId('notice').hidden = false;
  noticeTimer = setTimeout(() => byId('notice').hidden = true, 4000);
}

function element(tag, text, className = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  node.className = className;
  return node;
}

function badge(category) {
  return element('span',category,'badge ' + ({'好评':'good','差评':'bad'}[category] || ''));
}

function source(review) {
  const date = review.published ? chinaTime(review.published) : review.date_label || '时间未提供';
  return '模拟 · ' + date + (review.stars ? ' · ' + review.stars + ' 星' : '');
}

function currentRows() {
  if (page === 'pending') return reviews.filter(row => row.sent === 0);
  if (page === 'sent') return reviews.filter(row => row.sent === 1);
  return reviews.filter(row => row.recent);
}

function visibleRows() {
  return currentRows().filter(r => filter === '全部' || r.category === filter);
}

function showPage(nextPage, category = '全部', target) {
  page = nextPage;
  filter = category;
  selected = target || visibleRows()[0];
  byId('list').scrollTop = 0;
  render();
}

function render() {
  const rows = currentRows();
  for (const id of ['all','pending','sent']) {
    byId(id).classList.toggle('active',page === id);
    byId(id).setAttribute('aria-pressed',page === id);
  }
  byId('title').textContent = {all:'评价收件箱',pending:'待回复评价',sent:'已回复记录'}[page];
  byId('count').textContent = rows.length + ' 条';
  renderAlerts();
  byId('filters').replaceChildren();
  for (const name of ['全部','差评','中评','好评']) {
    const count = name === '全部' ? rows.length : rows.filter(r => r.category === name).length;
    const button = element('button',name + ' ' + count,filter === name ? 'active' : '');
    button.setAttribute('aria-pressed',filter === name);
    button.onclick = () => showPage(page,name);
    byId('filters').append(button);
  }
  const visible = visibleRows();
  if (!visible.includes(selected)) selected = visible[0];
  const list = byId('list');
  const offset = list.scrollTop;
  list.replaceChildren();
  for (const row of visible) {
    const button = element('button','','item');
    const line = element('div','','line');
    line.append(badge(row.category),element('span',source(row)),element('span',rowState(row)));
    button.append(line,element('strong',row.text));
    if (timed(row)) button.append(element('small',deadlineText(row)));
    button.onclick = () => {
      selected = row;
      showDetails();
    };
    list.append(button);
  }
  list.scrollTop = offset;
  showDetails();
}

function showDetails() {
  byId('editor').hidden = !selected;
  byId('empty').hidden = Boolean(selected);
  if (!selected) return;
  const rows = visibleRows();
  const index = rows.indexOf(selected);
  Array.from(byId('list').children).forEach((el,i) => {
    el.classList.toggle('active', i === index);
    el.setAttribute('aria-pressed',i === index);
  });
  const active = byId('list').children[index];
  const list = byId('list');
  const bounds = active.getBoundingClientRect();
  if (bounds.top < list.getBoundingClientRect().top || bounds.bottom > list.getBoundingClientRect().bottom) {
    list.scrollTop += bounds.top - list.getBoundingClientRect().top;
  }
  const {category, text, sent, reply} = selected;
  byId('label').replaceChildren(badge(category));
  byId('number').textContent = source(selected);
  updateDeadlines();
  byId('category').value = '';
  byId('category').hidden = sent || priority(selected)===2;
  byId('quote').textContent = text;
  byId('tags').replaceChildren(...topics(text,category).map(topic => element('span',topic[1])));
  byId('reply').value = reply;
  byId('reply').readOnly = sent;
  byId('recovery').hidden = !canOffer(selected);
  byId('offer').value = selected.offer || '';
  byId('editorTitle').textContent = sent ? '店主已确认的回复' : '回复草稿';
  byId('change').hidden = byId('check').hidden = sent;
  byId('next').disabled = rows.length === 1;
  byId('saveState').textContent = sent === null ? '平台回复状态待核实' : '仅限本机模拟';
  if (sent) {
    byId('saveState').textContent = selected.sentAt ? '回复记录 · ' + selected.sentAt : '平台已回复';
    if (!reply) byId('editorTitle').textContent = '平台已回复 · 未导入回复正文';
  }

  updateDraftStatus();
  validate();
}

function validate() {
  const line = offerLine(selected);
  byId('offerLine').hidden = !line;
  byId('offerLine').textContent = line;
  const text = byId('reply').value.trim() ? fullReply(selected) : '';
  const risk = hasRisk(text);
  let error = '';
  if (risk) error = '含疑似个人信息或不当引导，请修改';
  else if (priority(selected) === 2 && !text.includes('停止食用')) error = '食安反馈需保留停止食用提醒';
  else if (text.length > 300) error = '完整回复超过 300 字，请精简正文';
  else if (line && /代金[券卷]|优惠券|赠送|送您一|请您吃|免单/.test(selected.reply)) {
    error = '正文已有补救内容，请删除重复承诺或取消所选方案';
  }
  byId('length').textContent = text.length + ' / 300';
  byId('privacy').textContent = error || '请勿在回复中透露顾客信息';
  byId('privacy').classList.toggle('error', Boolean(error));
  byId('check').disabled = !text || !!error || selected.sent || jobs.has(selected);
  return !byId('check').disabled;
}

byId('offer').onchange = event => {
  if (!selected || !canOffer(selected)) return;
  selected.offer = event.target.value;
  save();
  validate();
};

function regenerate() {
  selected.alternate = !selected.alternate;
  selected.reply = draftFor(selected.text,selected.category,selected.alternate);
  selected.manual = false;
  delete selected.model;
  save();
  render();
}

byId('reply').oninput = () => {
  if (!selected || selected.sent) return;
  cancelDraft(selected);
  delete selected.model;
  selected.reply = byId('reply').value;
  selected.manual = true;
  updateDraftStatus();
  save();
  validate();
  byId('saveState').textContent = hasRisk(selected.reply) ? '风险内容未保存' : '草稿已编辑';
  document.querySelector('.item.active .line :last-child').textContent = '已编辑';
};

byId('category').onchange = async event => {
  const category = event.target.value;
  event.target.value = '';
  await changePlatformReview(selected, {category});
};

byId('change').onclick = () => selected.manual ? byId('replace').showModal() : regenerate();
byId('regenerate').onclick = () => {
  byId('replace').close();
  regenerate();
};
byId('next').onclick = () => {
  const rows = visibleRows();
  selected = rows[(rows.indexOf(selected)+1) % rows.length];
  showDetails();
};
for (const id of ['all','pending','sent']) byId(id).onclick = () => showPage(id);
byId('alert').onclick = focusUrgent;
for (const button of document.querySelectorAll('[data-close]')) button.onclick = () => button.closest('dialog').close();

byId('check').onclick = () => {
  if (!validate()) return;
  byId('confirm').dataset.review=String(selected.id);
  byId('target').textContent = source(selected) + '　' + selected.text;
  byId('preview').textContent = fullReply(selected);
  byId('offerReminder').hidden = !offerLine(selected);
  byId('confirm').showModal();
};
byId('send').onclick = () => {
  if (byId('confirm').dataset.review!==String(selected.id) || !byId('confirm').open || !validate() || fullReply(selected) !== byId('preview').textContent) return;
  byId('confirm').close();
  changePlatformReview(selected, {confirmed:true, reply:fullReply(selected)});
};

setupAssistant();
setupPlatforms();
