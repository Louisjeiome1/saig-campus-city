const draftKey = 'practice-19-v1';
const draftVersion = 3;
const reminderIds = new Set();
let revision = null;
let platformReady = false;
let polling = false;
let pollAgain = false;
let serverOffset = 0;

function chinaTime(stamp) {
  return new Date(stamp * 1000).toLocaleString('sv-SE', {
    timeZone:'Asia/Shanghai', year:'numeric', month:'2-digit', day:'2-digit',
    hour:'2-digit', minute:'2-digit'
  });
}

function timed(row) {
  return row?.published && row.sent === 0 && row.category === '差评';
}

function deadlineText(row) {
  const end = row.published + 7200;
  const remaining = end - (Date.now() / 1000 + serverOffset);
  const time = remaining > 0 ? '剩余 ' + Math.ceil(remaining/60) + ' 分钟'
    : '已超时 ' + Math.floor(-remaining/60) + ' 分钟';
  return time + ' · ' + chinaTime(end).slice(5) + ' 截止';
}

function updateDeadlines() {
  byId('deadline').hidden = !timed(selected);
  if (timed(selected)) byId('deadline').textContent = deadlineText(selected);
  const visible = visibleRows();
  Array.from(byId('list').children).forEach((button, index) => {
    const label = button.querySelector('small');
    if (label && timed(visible[index])) label.textContent = deadlineText(visible[index]);
  });
}

function savePlatformDrafts() {
  if (!platformReady) return;
  const drafts = {};
  for (const row of reviews) {
    if (!row.sent && (row.manual || row.model || row.offer) && !hasRisk(row.reply)) {
      drafts[row.id] = {text:row.text, reply:row.reply, manual:row.manual, model:row.model,
        category:row.category, offer:row.offer, version:draftVersion};
    }
  }
  localStorage.setItem(draftKey, JSON.stringify(drafts));
}


async function platformRequest(path, body = {}) {
  const response = await fetch('/api' + path, {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)
  });
  const data = await response.json();
  if (!response.ok) throw Error(data.error || '请重试');
  return data;
}

async function changePlatformReview(row, change) {
  try {
    await platformRequest('/reviews/' + row.id, {...change,version:row.version});
    notify(change.confirmed ? '已保存本机模拟回复，停止本条催办' : '已调整分类');
  } catch (error) {
    notify('更新失败，' + error.message);
  }
  await pollPlatforms();
}

function mergePlatforms(data) {
  if (!data.reviews) return;
  const existing = new Map(reviews.map(row => [row.id, row]));
  let drafts = {};
  try { drafts = JSON.parse(localStorage.getItem(draftKey)) || {}; } catch {}
  const merged = [...data.reviews, ...data.older_pending].map(item => {
    let row = existing.get(item.id);
    if (row && row.version === item.version && row.text === item.text && row.category === item.category && row.sent === item.sent) {
      Object.assign(row, {stars:item.stars, published:item.published, date_label:item.date_label, recent:item.recent});
      if (item.sent_at) row.sentAt = chinaTime(item.sent_at);
      return row;
    }
    if (row) {
      cancelDraft(row);
      if (row === selected) byId('confirm').close();
    }
    const draft = row || drafts[item.id];
    row = {...item, text:redact(item.text), sentAt:item.sent_at ? chinaTime(item.sent_at) : '',
      manual:false, alternate:false};
    if (!row.sent) {
      row.reply = draftFor(row.text,row.category);
      if (canOffer(row) && draft?.text === row.text && draft.category === row.category &&
          draft.offer && Array.from(byId('offer').options).some(option => option.value === draft.offer)) {
        row.offer = draft.offer;
      }
      const currentModelDraft = draft?.model && draft.version === draftVersion && draft.category === row.category;
      if (draft && draft.text === row.text && (draft.manual || currentModelDraft)
          && typeof draft.reply === 'string' && !hasRisk(draft.reply)) {
        row.reply = draft.reply;
        row.manual = draft.manual;
        row.model = draft.model;
      }
    }
    return row;
  });
  const first = !platformReady;
  for (const row of reviews) {
    if (!merged.includes(row)) cancelDraft(row);
  }
  reviews.splice(0, reviews.length, ...merged);
  platformReady = true;
  if (!first) save();
  const partial = data.reviews.filter(row => row.date_label?.includes('月')).length;
  const missing = data.reviews.filter(row => !row.published && !row.date_label).length;
  const order = [];
  if (data.reviews.length > partial + missing) order.push('按发布时间倒序');
  if (partial) order.push(partial + ' 条仅显示月日');
  if (missing) order.push(missing + ' 条缺少日期');
  byId('order').textContent = order.join(' · ');
  byId('empty').textContent = reviews.length ? '当前筛选下没有评价' : '点击「导入练习」添加模拟评价';
  if (selected) {
    selected = reviews.find(row => row.id === selected.id);
    if (!selected || !currentRows().includes(selected)) byId('confirm').close();
    if (selected && filter !== '全部' && selected.category !== filter) filter = '全部';
  }
  render();
  if (first && location.hash === '#urgent' && pendingBad().length) focusUrgent();
}

function showReminders(ids) {
  const dialog = byId('reminder');
  for (const id of ids) reminderIds.add(id);
  const due = reviews.filter(row => reminderIds.has(row.id) && timed(row))
    .sort((a,b) => priority(b) - priority(a) || a.published - b.published);
  if (!due.length) {
    dialog.close();
    reminderIds.clear();
    return;
  }
  byId('reminderTitle').textContent = due.length + ' 条模拟差评待回复';
  byId('dueList').replaceChildren(...due.map(row =>
    element('p',source(row) + ' · ' + deadlineText(row) + '　' + row.text.slice(0,60))));
  byId('handleNow').onclick = () => {
    dialog.close();
    for (const open of document.querySelectorAll('dialog[open]')) open.close();
    showPage('pending', '差评', due[0]);
    byId('editor').scrollIntoView({block:'nearest'});
  };
  if (ids.length) {
    if (!dialog.open) dialog.showModal();
    announce(due);
  }
}

async function pollPlatforms() {
  if (polling) {
    pollAgain = true;
    return;
  }
  polling = true;
  try {
    const data = await platformRequest('/poll', {visible:!document.hidden,revision});
    if (data.seed) {
      await platformRequest('/init',{rows:data.seed.map(preparePractice)});
      pollAgain = true;
      return;
    }
    serverOffset = data.now - Date.now()/1000;
    byId('syncState').textContent = '本机就绪';
    mergePlatforms(data);
    revision = data.revision;
    updateDeadlines();
    renderAlerts();
    showReminders(data.alerts);
  } catch (error) {
    byId('syncState').textContent = '同步离线 · 请检查启动窗口';

    console.warn(error.message);
  } finally {
    polling = false;
    if (pollAgain) {
      pollAgain = false;
      pollPlatforms();
    }
  }
}


function preparePractice(text) {
  if (text.length>400 || containsPersonalInfo(text)) throw Error('请去除疑似个人信息，每行不超过 400 字。');
  return {text, category:classify(text), safety:foodSafety.test(normalizeReview(text))};
}
function setupPlatforms() {
  byId('reminder').onclose = () => reminderIds.clear();
  byId('feeds').onclick = () => {
    byId('feedResult').textContent='';
    byId('feedDialog').showModal();
  };
  byId('summary').onclick = () => {
    const stats = ['差评','中评','好评'].map(category=>{
      const group = reviews.filter(row=>row.category===category);
      return element('p',category+'　'+group.length+' 条，已处理 '+group.filter(row=>row.sent).length+' 条');
    });
    byId('stats').replaceChildren(...stats);
    byId('summaryDialog').showModal();
  };
  byId('addFile').onclick = async ()=>{
    try {
      const rows = byId('batch').value.split(/\r?\n/).map(s=>s.trim()).filter(Boolean).map(preparePractice);
      if (!rows.length) throw Error('请先填入模拟文本。');
      const data = await platformRequest('/import',{rows});
      byId('batch').value='';
      byId('feedDialog').close();
      await pollPlatforms();
      showPage('all');
      notify('新增 '+data.added+' 条模拟评价');
    } catch (error) { byId('feedResult').textContent=error.message; }
  };
  window.addEventListener('pointerdown',()=>{
    if (window.AudioContext && soundOn) {
      audioContext ??= new AudioContext();
      audioContext.resume().catch(()=>{});
    }
  },{once:true});
  pollPlatforms();
  setInterval(pollPlatforms,3000);
  document.addEventListener('visibilitychange',pollPlatforms);
}
