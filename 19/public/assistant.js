// 模型由同源的本机服务调用。直接打开 HTML 时只使用本地草稿。
const online = location.protocol === 'http:' || location.protocol === 'https:';
const jobs = new Map();
const failed = new WeakSet();
let soundOn = true;
let desktopOn = false;
let desktopNotice;
let audioContext;
let newest = new Set();
const originalTitle = document.title;

function rowState(row) {
  if (row.sent) return '已回复';
  if (jobs.has(row)) return jobs.get(row).running ? '撰写中' : '等待生成';
  if (row.manual) return '已编辑';
  if (row.model) return 'AI 草稿';
  if (failed.has(row)) return '待重试';
  return row.sent === null ? '待核实' : '待回复';
}

function updateDraftStatus() {
  const job = jobs.get(selected);
  const waiting = job && !selected.manual && !selected.model;
  const reply = byId('reply');
  if (waiting) {
    reply.value = '';
    reply.placeholder = '正在结合这条评价撰写回复… 也可以直接输入您的回复。';
  } else {
    reply.placeholder = '写下您想对顾客说的话';
  }
  byId('change').disabled = !!job;
  byId('change').textContent = failed.has(selected) ? '重试 AI' : '↻ 换一版';
  let status = '';
  if (job) status = job.running ? 'AI 撰写中…' : '等待生成';
  else if (failed.has(selected)) status = selected.manual || selected.model ? '生成失败，保留原稿' : 'AI 未通过或超时 · 本地草稿';
  else if (selected.manual) status = '手动编辑';
  else if (selected.model) status = selected.model.split('/').pop();
  else status = '本地草稿';
  byId('draftStatus').textContent = selected.sent ? '' : status;
}

function cancelDraft(row) { jobs.delete(row); }

function pendingBad() {
  return reviews.filter(row => row.sent === 0 && row.category === '差评');
}

function focusUrgent() {
  const rows = pendingBad();
  const fresh = rows.filter(row => newest.has(row));
  const targets = fresh.length ? fresh : rows;
  showPage('pending', '差评', targets.find(row => priority(row) === 2) || targets[0]);
  if (selected) byId('editor').scrollIntoView({block:'nearest'});
}

function renderAlerts() {
  const rows = pendingBad();
  const fresh = rows.filter(row => newest.has(row));
  const urgent = rows.filter(row => priority(row) === 2).length;
  byId('warningBar').hidden = !rows.length;
  const label = fresh.some(row => row.platform) ? '催办 ' : '新增 ';
  const warning = (fresh.length ? label + fresh.length + ' 条差评 · ' : '') + rows.length + ' 条差评待处理';
  if (byId('warningText').textContent !== warning) byId('warningText').textContent = warning;
  const late = rows.filter(row => timed(row) && row.published + 7200 <= Date.now()/1000 + serverOffset).length;
  const detail = [late ? late + ' 条已超时' : '', urgent ? urgent + ' 条涉及食品安全，请优先核实' : ''].filter(Boolean).join(' · ');
  if (byId('urgency').textContent !== detail) byId('urgency').textContent = detail;
  document.title = (rows.length ? '【' + rows.length + ' 条差评】' : '') + originalTitle;
  if (!fresh.length) closeNotification();
}

function chime() {
  if (!soundOn || !window.AudioContext) return;
  try {
    audioContext ??= new AudioContext();
    audioContext.resume().catch(() => {});
    const now = audioContext.currentTime;
    for (const [delay, pitch] of [[0,660],[0.2,880]]) {
      const tone = audioContext.createOscillator();
      const volume = audioContext.createGain();
      tone.frequency.value = pitch;
      volume.gain.setValueAtTime(0, now + delay);
      volume.gain.linearRampToValueAtTime(0.12, now + delay + 0.02);
      volume.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.35);
      tone.connect(volume).connect(audioContext.destination);
      tone.start(now + delay);
      tone.stop(now + delay + 0.36);
    }
  } catch {
    notify('提示音不可用，请留意页面上的差评提醒');
  }
}

function closeNotification() {
  desktopNotice?.close();
  desktopNotice = null;
}

function announce(incoming, playSound = true) {
  const bad = incoming.filter(row => row.category === '差评');
  if (!bad.length) return;
  newest = new Set(bad);
  renderAlerts();
  if (playSound) chime();
  if (!desktopOn || Notification.permission !== 'granted') return;
  try {
    closeNotification();
    desktopNotice = new Notification('虚拟面馆练习 · ' + bad.length + ' 条差评待回复', {
      body:bad.some(row => priority(row) === 2) ? '有食品安全反馈，请立即核实。' : '点击查看待处理评价。',
      tag:'sample-reviews-negative', silent:true
    });
    desktopNotice.onclick = () => {
      window.focus();
      if (!document.querySelector('dialog[open]')) focusUrgent();
      closeNotification();
    };
  } catch {
    notify('当前设备不支持桌面提醒，请留意页面提示');
  }
}

function updateSettings() {
  byId('sound').textContent = soundOn ? '提示音已开' : '提示音已关';
  byId('sound').title = '切换网页声音。首次点击后可启用声音。';
  byId('sound').setAttribute('aria-pressed', soundOn);
  byId('desktop').textContent = desktopOn ? '桌面提醒已开' : '开启桌面提醒';
  byId('desktop').setAttribute('aria-pressed', desktopOn);
  try {
    localStorage.setItem('sample-reviews-alerts',JSON.stringify({soundOn, desktopOn}));
  } catch {
    // 浏览器限制持久化时，设置只在本页有效。
  }
}

function setupAssistant() {
  const supported = 'Notification' in window && window.isSecureContext;
  byId('desktop').hidden = !supported;
  try {
    const settings = JSON.parse(localStorage.getItem('sample-reviews-alerts'));
    soundOn = settings?.soundOn !== false;
    desktopOn = supported && settings?.desktopOn === true && Notification.permission === 'granted';
  } catch {
    // 未保存过设置时使用默认值。
  }
  updateSettings();
  byId('sound').onclick = () => {
    soundOn = !soundOn;
    updateSettings();
    chime();
  };
  byId('desktop').onclick = async () => {
    if (desktopOn) {
      desktopOn = false;
      closeNotification();
    } else {
      try {
        desktopOn = await Notification.requestPermission() === 'granted';
      } catch {
        desktopOn = false;
      }
      if (!desktopOn) notify('请在浏览器的网站权限中允许通知，页面提醒仍然有效');
    }
    updateSettings();
  };
}
