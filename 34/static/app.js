const $ = id => document.getElementById(id);
const state = {data:null, employeeId:Number(localStorage.getItem('saig34-employee')) || 1, serverOffset:0, busy:false, page:'today', timer:null, recognition:null};
const weekdays = ['周日','周一','周二','周三','周四','周五','周六'];
const dayNames = ['周一','周二','周三','周四','周五','周六','周日'];
const dateOf = value => new Date(value + 'T12:00:00');
const localDay = value => `${value.getFullYear()}-${String(value.getMonth()+1).padStart(2,'0')}-${String(value.getDate()).padStart(2,'0')}`;
const localTime = value => new Intl.DateTimeFormat('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(new Date(value));
const duration = seconds => `${Math.floor(seconds/3600)}小时${Math.floor(seconds%3600/60)}分${seconds%60}秒`;
const money = cents => `¥${(cents/100).toFixed(2)}`;
const announce = text => { $('announcer').textContent=''; requestAnimationFrame(()=>$('announcer').textContent=text); };
let toastTimer;
function notify(text) { announce(text); clearTimeout(toastTimer); let toast=$('toast'); if(!toast){toast=document.createElement('div');toast.id='toast';toast.className='toast';toast.setAttribute('aria-hidden','true');document.body.append(toast);} toast.textContent=text;toast.hidden=false;toastTimer=setTimeout(()=>toast.hidden=true,4500); }
function escapeHtml(text) { const div=document.createElement('div');div.textContent=String(text??'');return div.innerHTML; }

async function api(path, data) {
  const response=await fetch(path,{method:data?'POST':'GET',headers:data?{'Content-Type':'application/json'}:undefined,body:data?JSON.stringify(data):undefined});
  const result=await response.json();
  if(!response.ok || result.error) throw new Error(result.error || '本机服务暂时不可用');
  return result;
}

async function refresh() {
  const data=await api('/api/state');
  state.data=data;
  state.serverOffset=new Date(data.serverTime).getTime()-Date.now();
  if(!data.employees.some(e=>e.id===state.employeeId)) state.employeeId=data.employees[0].id;
  render();
}

const employee = () => state.data.employees.find(item=>item.id===state.employeeId);
const ownShifts = () => state.data.shifts.filter(shift=>shift.employee_id===state.employeeId);
const ownRecords = () => state.data.attendance.filter(record=>record.employee_id===state.employeeId);
const activeRecord = () => ownRecords().find(record=>!record.check_out);
const ownTraining = () => state.data.training.filter(row=>row.employee_id===state.employeeId);
const role = name => state.data.roles.find(item=>item.name===name);
const slot = index => state.data.slots[index];

function render() {
  if(!state.data) return;
  const person=employee();
  $('employeeSelect').value=state.employeeId;
  $('avatar').textContent=person.name.slice(0,1);
  $('welcomeName').textContent=person.name;
  const hour=new Date().getHours();
  $('greeting').textContent=hour<11?'早上好':hour<14?'中午好':hour<18?'下午好':'晚上好';
  $('todayDate').textContent=new Intl.DateTimeFormat('zh-CN',{month:'long',day:'numeric',weekday:'long'}).format(new Date());
  const complete=ownTraining().length;
  $('trainingBadge').textContent=`${complete}/3`;
  $('homeTraining').textContent=`${complete} / 3 已完成`;
  $('homeShifts').textContent=`${ownShifts().length} 个班次`;
  const completeRecords=ownRecords().filter(record=>record.seconds!==null);
  const seconds=completeRecords.reduce((sum,row)=>sum+row.seconds,0);
  $('homeHours').textContent=seconds < 60 ? `${seconds} 秒` : `${Math.floor(seconds/3600)} 小时 ${Math.floor(seconds%3600/60)} 分钟`;
  renderNextShift(); renderWeek(); renderSchedule(); renderAvailability(); renderTraining(); renderPay();
  updateTimer();
}

function renderNextShift() {
  const active=activeRecord();
  const shifts=ownShifts();
  const available = shifts.filter(shift =>
    shift.status === 'assigned' && state.data.availability.some(item =>
      item.employee_id === state.employeeId && item.work_date === shift.work_date && item.slot === shift.slot
    )
  );
  const upcoming = available.find(shift =>
    new Date(shift.work_date + 'T' + slot(shift.slot).end).getTime() > Date.now() + state.serverOffset
  );
  const next = active ? state.data.shifts.find(shift => shift.id === active.shift_id) : upcoming || available[0];
  $('nextShiftTitle').textContent = active ? '当前上岗' : upcoming ? '下一次上岗' : '演练班次';
  if(!next) {
    delete $('nextShift').dataset.shiftId;
    $('nextShift').innerHTML='<div class="empty-state"><h3>暂无可演练的班次</h3><p>你可以在排班管理中修改可用时段，再重新排班。</p></div>';
    $('shiftPill').textContent='待协调';
    $('checkIn').disabled=true;
  } else {
    const date=dateOf(next.work_date), time=slot(next.slot);
    $('nextShift').innerHTML=`<div class="next-shift-main"><div class="shift-date"><strong>${date.getDate()}</strong><span>${date.getMonth()+1}月 · ${weekdays[date.getDay()]}</span></div><div class="shift-info"><h3>${time.start} — ${time.end}</h3><p>${time.label} · 远程机器人协作</p></div><div class="shift-role"><strong>${next.role}</strong><span>个人固定时薪 ${employee().rate/100} 元</span></div></div>`;
    $('shiftPill').textContent=active?'进行中 · 演示':'演练班次';
    $('nextShift').dataset.shiftId=next.id;
    $('checkIn').disabled=ownTraining().length<3 || Boolean(active) || next.status==='completed';
  }
  $('workReady').hidden=Boolean(active);
  $('workActive').hidden=!active;
  $('checkIn').hidden=Boolean(active);
  $('checkOut').hidden=!active;
  $('checkOut').disabled=state.busy || !active;
  $('checkIn').setAttribute('aria-label','开始上岗，当前未上岗');
  $('checkOut').setAttribute('aria-label','结束上岗并结算，当前正在计时');
  $('workHint').textContent=ownTraining().length<3?'完成三门培训打卡后即可开始演练计时。':active?'计时已保存到本机，刷新或跨日都不会丢失。':'这是计时演练，不代表实际到岗；开始和结束都需确认。';
}

function renderWeek() {
  $('weekPreview').innerHTML=state.data.dates.map((date,index)=>{
    const rows=ownShifts().filter(shift=>shift.work_date===date);
    const today=localDay(new Date())===date;
    return `<article class="day-card ${today?'today':''}"><header><strong>${dayNames[index]}</strong><span>${date.slice(5).replace('-','/')}</span></header>${rows.length?rows.map(shift=>`<div class="day-shift" title="${slot(shift.slot).start} ${shift.role}">${slot(shift.slot).start} · ${role(shift.role).short}<span class="sr-only">，${shift.role}，至${slot(shift.slot).end}</span></div>`).join(''):'<div class="no-shift">自由安排</div>'}</article>`;
  }).join('');
}

function renderSchedule() {
  const shifts=state.data.shifts;
  const assigned=shifts.filter(shift=>shift.employee_id).length;
  const gaps=shifts.length-assigned;
  const counts=state.data.employees.map(person=>({name:person.name,count:shifts.filter(shift=>shift.employee_id===person.id).length}));
  const max=Math.max(...counts.map(row=>row.count)),min=Math.min(...counts.map(row=>row.count));
  $('scheduleStats').innerHTML=`<div class="stat-card"><span>已安排岗位</span><strong>${assigned}<small>/ ${shifts.length}</small></strong></div><div class="stat-card"><span>待协调岗位</span><strong>${gaps}<small>个</small></strong></div><div class="stat-card"><span>虚构员工</span><strong>${state.data.employees.length}<small>位</small></strong></div><div class="stat-card"><span>人均排班</span><strong>${(assigned/counts.length).toFixed(1)}<small>班 · 差${max-min}班</small></strong></div>`;
  $('weekRange').textContent=`${state.data.weekStart.slice(5).replace('-','/')} — ${state.data.dates[6].slice(5).replace('-','/')}`;
  let html='<thead><tr><th scope="col">工作时段</th>';
  for(const date of state.data.dates) html+=`<th scope="col" class="date-header">${weekdays[dateOf(date).getDay()]}<br><small>${date.slice(5).replace('-','/')}</small></th>`;
  html+='</tr></thead><tbody>';
  for(const time of state.data.slots) {
    html+=`<tr><th class="time-label" scope="row"><strong>${time.start} — ${time.end}</strong>${time.label}</th>`;
    for(const date of state.data.dates) {
      const cells=state.data.roles.map(roleItem=>{
        const shift=shifts.find(row=>row.work_date===date&&row.slot===time.index&&row.role===roleItem.name);
        return shift?.employee_id?`<span class="shift-chip ${roleItem.color}" title="${roleItem.name}">${shift.name}<small>${roleItem.short} · ${shift.code}</small></span>`:`<span class="shift-chip gap" title="${roleItem.name}">待协调<small>${roleItem.short}</small></span>`;
      });
      html+=`<td>${cells.join('')}</td>`;
    }
    html+='</tr>';
  }
  $('scheduleTable').innerHTML='<caption class="sr-only">按时段、日期和岗位查看排班</caption>'+html+'</tbody>';
}

function renderAvailability() {
  const employeeId=Number($('availabilityEmployee').value)||state.employeeId;
  const date=$('availabilityDate').value||state.data.dates[0];
  $('slotEditor').innerHTML=state.data.slots.map(time=>{
    const available=state.data.availability.some(row=>row.employee_id===employeeId&&row.work_date===date&&row.slot===time.index);
    return `<button class="slot-button" data-slot="${time.index}" aria-pressed="${available}" aria-label="${time.label} ${time.start}至${time.end}，${available?'可用':'不可用'}">${time.start}<br>${available?'✓ 可工作':'＋ 添加'}</button>`;
  }).join('');
}

function renderTraining() {
  const completed=new Set(ownTraining().map(row=>row.course));
  $('trainingPercent').textContent=`${Math.round(completed.size/3*100)}%`;
  $('courseList').innerHTML=state.data.courses.map((course,index)=>{
    const done=completed.has(course.id);
    return `<article class="course-card ${done?'completed':''}"><span class="course-number">0${index+1}</span><div class="course-icon" aria-hidden="true">${['♧','☕','↔'][index]}</div><h2>${course.title}</h2><p class="course-desc">${course.description}</p><p class="course-keywords">${course.keywords}</p><details class="course-details"><summary>打开学习内容</summary><p>${course.lesson}</p><fieldset><legend>练习确认</legend><label><input type="checkbox" data-practice="${course.id}" ${done?'checked':''}> 我已完成阅读与练习，知道需要帮助时如何暂停和求助。</label></fieldset></details><button class="button ${done?'secondary':'primary'} course-check" data-course="${course.id}" ${done?'disabled':''}>${done?'✓ 已打卡':'完成练习并打卡'}</button>${done?'<p class="course-done">学习记录已保存在本机，不会重复记录</p>':''}</article>`;
  }).join('');
}

function renderPay() {
  const records=ownRecords();
  const completed=records.filter(row=>row.seconds!==null);
  const seconds=completed.reduce((sum,row)=>sum+row.seconds,0);
  const cents=completed.reduce((sum,row)=>sum+row.pay_cents,0);
  $('paySummary').innerHTML=`<div class="pay-total"><span>累计演示结算</span><strong>${money(cents)}</strong></div><div class="pay-detail"><span>有效上岗时间</span><strong>${duration(seconds)}</strong></div><div class="pay-detail"><span>已完成班次</span><strong>${completed.length}<small> 个 · ${employee().rate/100}元/时</small></strong></div>`;
  $('payRecords').innerHTML=records.length?records.map(record=>{
    const shift=state.data.shifts.find(row=>row.id===record.shift_id);
    return `<tr><td>#${record.shift_id} ${shift?.role||'远程协作'}</td><td>${localTime(record.check_in)}</td><td>${record.check_out?localTime(record.check_out):'<span class="live-label">进行中</span>'}</td><td>${record.seconds===null?'计时中':duration(record.seconds)}</td><td class="money">${record.pay_cents===null?'待结算':money(record.pay_cents)}</td></tr>`;
  }).join(''):'<tr><td colspan="5" class="empty-row">还没有上岗记录。完成培训后，在今日工作台开始第一次上岗。</td></tr>';
}

function showPage(page, moveFocus = true) {
  state.page=page;
  document.querySelectorAll('.page').forEach(section=>{section.hidden=section.id!==`page-${page}`;section.classList.toggle('active',section.id===`page-${page}`);});
  document.querySelectorAll('[data-page]').forEach(button=>button.classList.toggle('active',button.dataset.page===page));
  document.querySelectorAll('.mobile-nav [data-goto]').forEach(button=>button.classList.toggle('active',button.dataset.goto===page));
  for (const button of document.querySelectorAll('.main-nav button, .mobile-nav button')) {
    if ((button.dataset.page || button.dataset.goto) === page) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
  history.replaceState(null,'',`#${page}`);
  if (moveFocus) $('main').focus({preventScroll:true});
  announce(`已打开${{today:'今日工作台',schedule:'排班管理',training:'培训中心',pay:'计时与结算'}[page]}`);
  window.scrollTo({top:0,behavior:'instant'});
}

function confirmAction(title,text,details='') {
  return new Promise(resolve=>{
    const dialog=$('confirmDialog');
    if(dialog.open){resolve(false);return;}
    $('confirmTitle').textContent=title;$('confirmText').textContent=text;$('confirmDetails').textContent=details;$('confirmDetails').hidden=!details;
    dialog.returnValue='';dialog.showModal();
    dialog.addEventListener('close',()=>resolve(dialog.returnValue==='default'),{once:true});
  });
}

async function clockAction(kind) {
  if(state.busy) return;
  const active=activeRecord();
  if(kind==='in'&&active){notify('您已在上岗中，未重复计时');return;}
  if(kind==='out'&&!active){notify('当前已下岗，没有重复计时');return;}
  if(kind==='in'&&ownTraining().length<3){notify('请先完成三门培训与打卡');showPage('training');return;}
  const shiftId=Number($('nextShift').dataset.shiftId);
  if(!shiftId){notify('请先完成排班');return;}
  const confirmed=await confirmAction(kind==='in'?'准备开始上岗？':'结束上岗并结算？',kind==='in'?'请确认设备与网络状态良好。过程中如需帮助，可随时联系值班伙伴。':'确认后将停止计时，并按实际秒数结算。',kind==='in'?`${employee().name} · ${$('nextShift').innerText.replace(/\n/g,' ')}`:`本次已计时 ${$('timer').textContent}`);
  if(!confirmed)return;
  state.busy=true;$('checkIn').disabled=true;$('checkOut').disabled=true;
  try{
    const result=await api(`/api/check-${kind}`,{employee_id:state.employeeId,shift_id:shiftId,token:localStorage.getItem('saig34-session')||crypto.randomUUID()});
    localStorage.setItem('saig34-session',crypto.randomUUID());
    await refresh();notify(result.message);
  } catch (error) {
    notify(error.message);
    try { await refresh(); } catch { /* Keep the last state while offline. */ }
  } finally {
    state.busy=false;
    renderNextShift();
  }
}

function updateTimer() {
  clearInterval(state.timer);
  const active=activeRecord();
  if(!active){$('timer').textContent='00:00:00';return;}
  const tick=()=>{
    const seconds=Math.max(0,Math.floor((Date.now()+state.serverOffset-new Date(active.check_in).getTime())/1000));
    const h=String(Math.floor(seconds/3600)).padStart(2,'0'),m=String(Math.floor(seconds%3600/60)).padStart(2,'0'),s=String(seconds%60).padStart(2,'0');
    $('timer').textContent=`${h}:${m}:${s}`;
  };
  tick();state.timer=setInterval(tick,1000);
}

async function toggleAvailability(event) {
  const button=event.target.closest('[data-slot]');if(!button)return;
  try{
    await api('/api/availability',{employee_id:Number($('availabilityEmployee').value),work_date:$('availabilityDate').value,slot:Number(button.dataset.slot)});
    await refresh();
    $('slotEditor').querySelector('[data-slot="'+button.dataset.slot+'"]')?.focus({preventScroll:true});
    $('validationResult').textContent = '时段已更新，请重新排班并检查冲突。';
    announce(`时段已${button.getAttribute('aria-pressed')==='true'?'取消':'添加'}，请重新排班后生效`);
  }catch(error){notify(error.message);}
}

function voiceCommand(text) {
  const command=text.trim();
  if($('helpDialog').open)$('helpDialog').close();
  if(/查看|打开|看看/.test(command)&&/结算|记录|工时/.test(command))showPage('pay');
  else if(/结束上岗|下岗|停止计时|结束计时/.test(command))clockAction('out');
  else if(/开始上岗|开始计时/.test(command))clockAction('in');
  else if(/排班/.test(command))showPage('schedule');
  else if(/培训|课程/.test(command))showPage('training');
  else if(/结算|记录/.test(command))showPage('pay');
  else if(/大字|放大/.test(command))toggleFont();
  else notify('可以试试“开始上岗”“结束上岗”“打开培训”或“大字模式”');
}

function showVoiceHelp() {
  if(!$('helpDialog').open)$('helpDialog').showModal();
  $('voiceCommand').focus();
  notify('可用系统 Win+H 听写，或直接输入命令；麦克风听令需主动点击并可能联网');
}

function listenForCommand() {
  if(state.recognition){notify('正在聆听，请说出操作命令');return;}
  const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!Speech){showVoiceHelp();notify('当前浏览器不支持麦克风听令，请使用 Win+H 或文字命令');return;}
  const recognition=new Speech();
  state.recognition=recognition;
  recognition.lang='zh-CN';recognition.interimResults=false;recognition.maxAlternatives=1;
  const reset=()=>{state.recognition=null;$('microphoneButton').setAttribute('aria-pressed','false');$('microphoneButton').classList.remove('listening');};
  recognition.onstart=()=>{$('microphoneButton').setAttribute('aria-pressed','true');$('microphoneButton').classList.add('listening');notify('正在聆听；浏览器语音服务可能联网。请说“查看结算”或“结束上岗”');};
  recognition.onresult=event=>{
    const text=event.results[0][0].transcript;
    $('voiceCommand').value=text;announce(`识别为：${text}`);
    voiceCommand(text);
  };
  recognition.onerror=event=>{
    reset();
    const message=event.error==='not-allowed'||event.error==='service-not-allowed'?'麦克风权限未开启，请使用 Win+H 或文字命令':'浏览器语音识别暂不可用，请使用 Win+H 或文字命令';
    showVoiceHelp();notify(message);
  };
  recognition.onend=reset;
  try{recognition.start();}catch(error){reset();showVoiceHelp();notify('无法启动麦克风，请使用 Win+H 或文字命令');}
}

function toggleFont() {
  const large=document.documentElement.classList.toggle('large-text');
  $('fontToggle').setAttribute('aria-pressed',large);localStorage.setItem('saig34-large',large?'1':'0');announce(large?'已开启大字模式':'已关闭大字模式');
}

function bind() {
  document.querySelector('.brand').onclick=event=>{
    event.preventDefault();
    showPage('today');
  };
  for(const person of state.data.employees) {
    $('employeeSelect').add(new Option(`${person.code} ${person.name}`,person.id));
    $('availabilityEmployee').add(new Option(`${person.code} ${person.name}`,person.id));
  }
  for(const date of state.data.dates) $('availabilityDate').add(new Option(`${date} ${weekdays[dateOf(date).getDay()]}`,date));
  $('availabilityEmployee').value=state.employeeId;$('availabilityDate').value=state.data.dates[0];
  document.querySelectorAll('[data-page]').forEach(button=>button.addEventListener('click',()=>showPage(button.dataset.page)));
  document.querySelectorAll('[data-goto]').forEach(button=>button.addEventListener('click',()=>showPage(button.dataset.goto)));
  $('employeeSelect').onchange=()=>{state.employeeId=Number($('employeeSelect').value);localStorage.setItem('saig34-employee',state.employeeId);$('availabilityEmployee').value=state.employeeId;render();notify(`已切换到${employee().name}的工作台`);};
  $('availabilityEmployee').onchange=renderAvailability;$('availabilityDate').onchange=renderAvailability;$('slotEditor').onclick=toggleAvailability;
  $('autoSchedule').onclick=async()=>{if(!await confirmAction('重新安排本周排班？','将根据最新可用时段重新分配，优先照顾工作量较少的伙伴。','正在上岗的班次不会被换人，未覆盖岗位将显示“待协调”。'))return;try{const result=await api('/api/schedule',{});await refresh();$('validationResult').textContent='';notify(`已安排${result.assigned}个岗位，待协调${result.gaps}个`);}catch(error){notify(error.message);}};
  $('validateSchedule').onclick = async () => {
    const area = $('validationResult');
    try {
      const result = await api('/api/validate', {});
      area.className = 'validation-result ' + (result.problems.length ? 'error' : 'success');
      area.innerHTML = result.problems.length
        ? `<strong>发现 ${result.problems.length} 项需要协调</strong><br>${result.problems.map(escapeHtml).join('<br>')}`
        : '✓ 排班满足可用时段，没有员工冲突，也没有岗位空缺。';
    } catch (error) {
      area.className = 'validation-result error';
      area.textContent = error.message;
    }
  };
  $('courseList').onclick=async event=>{const button=event.target.closest('[data-course]');if(!button)return;if(!document.querySelector(`[data-practice="${button.dataset.course}"]`).checked){notify('请先打开学习内容并完成练习确认');return;}button.disabled=true;try{const result=await api('/api/training',{employee_id:state.employeeId,course:button.dataset.course});await refresh();notify(result.message);}catch(error){notify(error.message);button.disabled=false;}};
  $('checkIn').onclick=()=>clockAction('in');$('checkOut').onclick=()=>clockAction('out');
  $('voiceCheck').onclick=showVoiceHelp;$('microphoneButton').onclick=listenForCommand;
  $('dictateButton').onclick=()=>{$('practiceNote').focus();notify('已聚焦备注框；按 Win+H 系统听写，或直接键盘输入。');};
  $('fontToggle').onclick=toggleFont;$('helpButton').onclick=()=>$('helpDialog').showModal();
  $('runVoiceCommand').onclick=()=>{const command=$('voiceCommand').value;$('voiceCommand').value='';voiceCommand(command);};
  $('voiceCommand').onkeydown=event=>{if(event.key==='Enter'&&!event.isComposing){event.preventDefault();const command=$('voiceCommand').value;$('voiceCommand').value='';voiceCommand(command);}};
  $('supportButton').onclick=()=>{notify('离线演示不会发送联系请求；需要时请现场联系值班伙伴。');};
  $('exportButton').onclick=()=>{location.href='/api/export';notify('正在导出全部虚构员工的演示计时记录');};
  $('resetDemo').onclick=()=>$('resetDialog').showModal();
  $('resetAction').onclick=async event=>{event.preventDefault();if($('resetText').value!=='重置演示'){notify('请输入“重置演示”确认');return;}try{await api('/api/reset',{confirmation:$('resetText').value});$('resetDialog').close();$('resetText').value='';await refresh();notify('演示数据已重置');}catch(error){notify(error.message);}};
  document.addEventListener('keydown',event=>{if(document.querySelector('dialog[open]'))return;if(event.altKey&&['1','2','3','4'].includes(event.key)){event.preventDefault();showPage(['today','schedule','training','pay'][Number(event.key)-1]);}});
}

async function start() {
  if(localStorage.getItem('saig34-large')==='1'){document.documentElement.classList.add('large-text');$('fontToggle').setAttribute('aria-pressed','true');}
  try{await refresh();bind();render();showPage(['today','schedule','training','pay'].includes(location.hash.slice(1))?location.hash.slice(1):'today',false);}catch(error){document.querySelector('main').innerHTML=`<section class="card"><h1>暂时无法连接本机服务</h1><p class="lead">${escapeHtml(error.message)}</p><p>请通过 python -B run.py --port 5034 启动，并刷新本页。</p></section>`;}
}
start();
