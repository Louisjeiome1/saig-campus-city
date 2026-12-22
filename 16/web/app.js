const $ = selector => document.querySelector(selector);
const main = $('#main');
const iconPaths = {
  home:'M3 10 12 3l9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z',
  chat:'M21 11.5c0 5-4.1 8.5-9 8.5a11 11 0 0 1-4.3-.9L3 21l1.2-5a8.4 8.4 0 0 1-1.2-4.5C3 6.8 7 3 12 3s9 3.8 9 8.5ZM8 12h.1M12 12h.1M16 12h.1',
  book:'M12 6C9 4 6 4 2 4v15q5-1 10 1 5-2 10-1V4q-6 0-10 2v14',
  shield:'M12 2 4 5v6c0 5 3 8 8 11 5-3 8-6 8-11V5L12 2Zm-3 9 2 2 4-4',
  help:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM9 9a3 3 0 1 1 4 3c-1 .5-1 1-1 2m0 3h.01',
  download:'M12 3v12m-5-5 5 5 5-5M3 15v4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4',
  x:'M5 5l14 14M19 5 5 19',
  arrow:'m9 5 7 7-7 7', back:'m15 5-7 7 7 7',
  send:'M22 2 2 10l8 4 4 8 8-20Zm0 0L10 14',
  tick:'m4 12 5 5L20 6',
  pen:'m14 5 5 5M4 15 16 3q1-1 2 0l3 3q1 1 0 2L9 20l-6 1Z',
  heart:'M12 21C9 18 2 14 2 8.5 2 3 9 1 12 6c3-5 10-3 10 2.5C22 14 15 18 12 21Z',
  plate:'M3 12a9 9 0 0 0 18 0H3Zm5 8h8M7 8V5m5 3V3m5 5V5',
  umbrella:'M2 11a10 9 0 0 1 20 0H2Zm10 0v7c0 4-5 4-5 1',
  calendar:'M5 5h14a2 2 0 0 1 2 2v13H3V7a2 2 0 0 1 2-2ZM7 3v4m10-4v4M3 10h18m-13 5h1m5 0h1',
  zoom:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-7-3v6m-3-3h6m3 6 5 5',
  wave:'M2 8q3-4 7 0t7 0q3-3 6-1M2 15q3-4 7 0t7 0q3-3 6-1',
};
function icon(name) {
  return `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${iconPaths[name]}"/></svg>`;
}
document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon));
let state, busy=false, filter='all', noticeTimer;
const pending = () => state.talks.find(t=>t.pending);
const diaries = () => state.talks.filter(t=>!t.pending);
const avatar = mood => `<canvas data-face="${mood}" width="300" height="240" aria-hidden="true"></canvas>`;
const scene = mood => `<canvas class="scene" data-scene="${mood}" aria-hidden="true"></canvas>`;
function notify(text, error=false) {
  clearTimeout(noticeTimer);
  $('#notice').className = error ? 'show error' : 'show';
  $('#notice').textContent = text;
  noticeTimer=setTimeout(()=>$('#notice').className='',error?4800:2100);
}

async function readState() {
  const response = await fetch('/api/state');
  if (!response.ok) throw new Error('无法读取本机日记。');
  state = await response.json();
}
async function save(action, details, done) {
  if (busy) return;
  busy = true;
  main.setAttribute('aria-busy','true');
  try {
    const response = await fetch('/api/action', {
      method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({version:state.version,action,...details})
    });
    const result = await response.json();
    if (!response.ok) {
      if (response.status===409) {
        await readState();
        render();
      }
      notify(result.error,true);
      return;
    }
    state = result;
    done(result.id);
  } catch {
    notify('暂时连不上本机日记，请检查服务后刷新确认。',true);
  } finally {
    busy=false;
    main.removeAttribute('aria-busy');
  }
}
function paintFace(canvas, mood) {
  const ctx=canvas.getContext('2d');
  ctx.clearRect(0,0,canvas.width,canvas.height);
  const size=canvas.width/300;
  ctx.save();
  ctx.scale(size,size);
  ctx.translate(150,114);
  ctx.rotate(-.1);
  ctx.drawImage(Painting.paperBoat(mood),-160,-105,318,208);
  ctx.restore();
}
function paintScene(canvas) {
  if (!canvas.isConnected) return;
  const w=canvas.clientWidth, h=canvas.clientHeight;
  if (!w||!h) return;
  const scale=Math.min(2,window.devicePixelRatio||1);
  canvas.width=w*scale;
  canvas.height=h*scale;
  const ctx=canvas.getContext('2d');
  ctx.scale(scale,scale);
  const mood=canvas.dataset.scene;
  if (canvas.id==='hero-art') {
    const compact=window.matchMedia('(max-width: 720px)').matches;
    Painting.compose(ctx,mood,w,h,compact);
    return;
  }
  const river=Painting.landscape(mood);
  const width=Math.max(w,h*2.65);
  ctx.drawImage(river,w*.54-width*.62,0,width,h);
  if (canvas.id==='pair') {
    const s=Math.min(w/450,h/207);
    ctx.translate(w/2,h*.49);
    ctx.scale(s,s);
    ctx.drawImage(Painting.paperBoat(canvas.dataset.friend),12,-71,206,135);
    ctx.scale(-1,1);
    ctx.drawImage(Painting.paperBoat(mood),12,-71,206,135);
    Painting.spark(ctx,0,-32,14,'#fff');
    Painting.spark(ctx,11,-48,8,'#ffb332');
  } else {
    const s=Math.min(w/190,h/125);
    ctx.translate(w*.5,h*.51);
    ctx.scale(s,s);
    ctx.rotate(-.095);
    ctx.drawImage(Painting.paperBoat(mood),-88,-65,180,118);
  }
}
const resize = new ResizeObserver(entries=>entries.forEach(item=>paintScene(item.target)));
function illustrations() {
  paintFace($('#logo'),state.mood);
  document.querySelectorAll('[data-face]').forEach(el=>paintFace(el,el.dataset.face));
  document.querySelectorAll('[data-scene]').forEach(el=>resize.observe(el));
}
function diaryCard(t, compact=false) {
  return `<a href="#entry/${t.id}" class="diary-card ${compact?'small':''} ${t.mood}">
    <div class="thumbnail">${scene(t.mood)}${t.sample&&!compact?'<span class="sample">样例</span>':''}</div>
    <div class="card-copy"><div class="card-date">${t.date.replaceAll('-','.')} · ${state.moods[t.mood].name}${compact&&t.sample?' · 样例':''}</div>
    <h3>${t.job}<span class="outcome ${t.agreement?'':'refused'}">${t.status}</span></h3>
    ${compact?'':`<p>${t.opening}</p><span class="see-entry">${t.events.length} 条协商记录 ${icon('arrow')}</span>`}
    </div></a>`;
}
function home() {
  const unfinished=pending();
  return `<section class="hero">
    <canvas id="hero-art" data-scene="${state.mood}" role="img" aria-label="一艘彩色纸船驶过江面，身后是武汉长江大桥和黄鹤楼"></canvas>
    <div class="wrap greeting">
      <h1>嗨，我是<span>豚豚</span>！</h1>
      <p id="hello">${state.moods[state.mood].hello}</p>
      <a class="primary start" href="#talk">${icon(unfinished?'chat':'send')}${unfinished?'继续协商':'发起协商'}</a>
    </div>
    <svg class="wave-edge" viewBox="0 0 1440 54" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0 6 Q185 41 375 20 T758 22 T1120 23 T1440 10 V54 H0Z" fill="#ffffffab"/>
      <path d="M0 16 Q167 49 378 30 T789 35 T1110 33 T1440 19 V54 H0Z" fill="#f6fbff"/>
    </svg>
  </section>
  <div class="wrap home-content">
    <section aria-labelledby="mood-title">
      <div class="section-title"><h2 id="mood-title">${icon('heart')}豚豚性格</h2>
        <span>${unfinished?'更换后，下次协商生效':'点选即可切换性格'}</span>
      </div>
      <div class="moods">${Object.entries(state.moods).map(([id,m])=>
        `<button class="mood-card ${id}" data-mood="${id}" aria-pressed="${state.mood===id}">
          <span class="mood-art">${avatar(id)}</span>
          <span class="mood-copy"><strong>${m.name}</strong><span>${m.sample.replace('，','，<wbr>')}</span></span>
          <span class="chosen">${icon('tick')}</span></button>`).join('')}
      </div>
    </section>
    <section class="recent" aria-labelledby="recent-title">
      <div class="section-title"><h2 id="recent-title">${icon('book')}最近的日记</h2>
        <a href="#book">查看全部 ${icon('arrow')}</a></div>
      <div class="library compact">${diaries().slice(0,3).map(t=>diaryCard(t,true)).join('')}</div>
    </section>
  </div>`;
}
function setMood(id) {
  if (state.mood===id) return;
  save('mood',{mood:id},()=>{
    if (!$('#hero-art')) return render();
    document.body.dataset.mood=state.mood;
    $('#hero-art').dataset.scene=state.mood;
    paintScene($('#hero-art'));
    paintFace($('#logo'),state.mood);
    $('#hello').textContent=state.moods[state.mood].hello;
    document.querySelectorAll('[data-mood]').forEach(el=>{
      if (el.matches('button')) el.setAttribute('aria-pressed',String(el.dataset.mood===state.mood));
    });
    notify(`已保存${state.moods[id].name}${pending()?'，下次协商生效':''}`);
  });
}
function book() {
  const list=diaries().filter(t=>filter==='all'||(filter==='samples'?t.sample:!t.sample));
  return `<div class="wrap page">
    <div class="page-title"><h1>日记本</h1><a class="primary" href="#talk">${icon('send')}${pending()?'继续协商':'发起协商'}</a></div>
    <div class="filters" aria-label="筛选日记">${[['all','全部日记'],['own','我的日记'],['samples','样例日记']].map(([id,name])=>
      `<button data-filter="${id}" aria-pressed="${filter===id}">${name}</button>`).join('')}
      <span>共 ${list.length} 篇</span></div>
    ${pending()?`<a class="pending-link" href="#talk">${icon('chat')}${pending().job} · 有一场协商等你决定 ${icon('arrow')}</a>`:''}
    <div class="library">${list.map(t=>diaryCard(t)).join('')}</div>
    ${list.length?'':'<p class="empty">结束一场协商，就能在这里读到自己的第一篇日记。</p>'}
  </div>`;
}

function termFields(time='12:00',points=2) {
  return `<div class="term-fields">
    <label>碰面时间<input type="time" name="time" min="08:00" max="20:00" required value="${time}"></label>
    <label>虚拟积分 <small>0 – 50</small><input name="points" value="${points}" type="number" min="0" max="50" step="1" inputmode="numeric" required></label>
  </div>`;
}
function plan() {
  return `<div class="wrap page">
    <div class="page-title"><h1>协商现场</h1><a href="#home" class="text-link">${icon('back')}回去选性格</a></div>
    <div class="workspace">
      <form id="request" class="panel">
        <h2>想请同学帮什么忙？</h2>
        <fieldset><legend>互助事项</legend><div class="tasks">${Object.entries(state.tasks).map(([key,name])=>
          `<label><input type="radio" name="task" value="${key}" ${key==='lunch'?'checked':''}>
          <span>${icon(key==='lunch'?'plate':key)}${name}</span></label>`).join('')}</div></fieldset>
        <div class="term-fields">
          <label>协商伙伴<select name="friend">${Object.entries(state.friends).map(([key,f])=>`<option value="${key}">${f.name}</option>`).join('')}</select></label>
          <label>碰面地点<select name="place">${state.places.map(place=>`<option>${place}</option>`).join('')}</select></label>
        </div>
        ${termFields()}
        <p class="fine date-note">${icon('calendar')}下个上课日，08:00 至 20:00 · 仅限虚拟校园</p>
        <button class="primary stretch">${icon('send')}让豚豚去商量</button>
      </form>
      <section class="panel preview">
        <canvas id="pair" data-scene="${state.mood}" data-friend="rose" role="img" aria-label="两艘彩色纸船在江面相遇"></canvas>
        <div id="plan-summary" aria-live="polite"></div>
      </section>
    </div>
  </div>`;
}
function updatePlan() {
  const form=$('#request');
  const values=Object.fromEntries(new FormData(form));
  const friend=state.friends[values.friend];
  const available=friend.start?`下个上课日 ${friend.start} 起有空，至少 ${friend.minimum} 积分。`:'下个上课日有课，全天无法接单。';
  const pair=$('#pair');
  pair.dataset.friend=friend.mood;
  paintScene(pair);
  const valid=form.elements.points.validity.valid&&form.elements.time.validity.valid;
  $('#plan-summary').innerHTML=`<h2>我要去找${friend.name}</h2>
    <p class="paper-note">${state.moods[state.mood].name}的我，准备商量${state.tasks[values.task]}。<br>
    ${valid?`${values.time}，${values.place}，${Number(values.points)} 积分。`:'填好时间和积分，我再出发。'}</p>
    <p class="friend-rule"><b>${friend.name}的安排</b>${available}</p>`;
}
function messages(t) {
  return `<ol class="messages" aria-label="逐条协商原话">${t.events.map(e=>{
    const mine=e.speaker==='me';
    const mood=mine?t.mood:state.friends[t.friend].mood;
    const name=mine?'豚豚 · '+state.moods[mood].name:t.partner;
    return `<li class="${mine?'mine':'theirs'}"><span class="portrait ${mood}">${avatar(mood)}</span>
      <div><div class="speaker">${name} <time datetime="${e.at}">${e.at.slice(0,10)===t.date?'':e.at.slice(5,10)+' '}${e.at.slice(11,16)}</time></div>
      <p>${e.message}</p></div></li>`;
  }).join('')}</ol>`;
}
function conversation(t) {
  const last=t.events.at(-1);
  return `<div class="wrap page">
    <div class="page-title"><h1>协商现场</h1><span class="auto-save">${icon('shield')}对话已保存</span></div>
    <div class="workspace live">
      <section class="panel chat"><div class="chat-heading"><h2>豚豚和${t.partner}</h2><span>${t.job} · ${t.place}</span></div>
        ${messages(t)}
      </section>
      <section class="panel decision ${t.mood}">
        <div class="decision-heading">${avatar(state.friends[t.friend].mood)}
         <div><h2>${t.partner}${last.action==='counter'?'想改个约定':'愿意帮忙'}</h2><span>还需你确认</span></div></div>
        <div class="proposal">
          <p>下个上课日 · ${t.place}</p><strong>${last.time} <span>/</span> ${last.points} 积分</strong>
          <p>${last.action==='counter'?`对方 ${state.friends[t.friend].start} 起有空，至少 ${state.friends[t.friend].minimum} 积分`:'时间和虚拟积分都合适'}</p>
        </div>
        <div id="choices">
          <button class="primary stretch" data-choice="confirm">${icon('tick')}确认约定</button>
          <div class="minor-actions">${t.events.length===2?'<button class="quiet" id="revise">再提议一次</button>':''}
          <button class="quiet" data-choice="decline">这次婉拒</button></div>
        </div>
        <form id="revision" hidden>
          ${termFields(last.time,last.points)}
          <button class="primary stretch">${icon('send')}发送新提议</button>
          <button type="button" class="quiet stretch" id="cancel-revise">返回选择</button>
        </form>
        <p class="fine">确认后双方约好。婉拒也会留下日记。</p>
      </section>
    </div></div>`;
}
function diaryBody(t) {
  return `<div class="journal">
    <p class="opening">${t.opening}<br>${t.reply}</p>
    <div class="location">${icon('calendar')}下个上课日 · ${t.place}</div>
    <ol class="timeline">${t.events.map(e=>`<li>
      <time datetime="${e.at}">${e.at.slice(0,10)===t.date?'':e.at.slice(5,10)+'<br>'}${e.at.slice(11,16)}</time><b>${e.label}</b><span>${e.detail}</span></li>`).join('')}
    </ol>
    <p class="ending">${t.ending}</p></div>`;
}
function entry(t) {
  return `<div class="wrap page entry ${t.mood}">
    <div class="page-title"><h1>${t.job}<span class="outcome ${t.agreement?'':'refused'}">${t.status}</span></h1>
      <a href="#book" class="text-link">${icon('back')}返回日记本</a></div>
    <div class="workspace read">
      <article class="panel notebook">
        <div class="journal-header"><span>${t.date.replaceAll('-','.')} · ${state.moods[t.mood].name}${t.sample?' · 样例':''}</span>
          <span>${t.events.length} 条协商记录</span></div>
        <div class="switch"><button aria-pressed="true" data-view="body">${icon('book')}日记正文</button>
          <button aria-pressed="false" data-view="quotes">${icon('chat')}协商原话</button></div>
        <div id="entry-body">${diaryBody(t)}</div>
        <div id="entry-quotes" hidden>${messages(t)}</div>
      </article>
      <section class="share">
        <button id="enlarge" aria-label="放大查看分享图">
          <canvas id="poster" width="1200" height="1680" role="img" aria-label="${t.job}的${state.moods[t.mood].name}分享图"></canvas>
          <span>${icon('zoom')}</span>
        </button>
        <button class="primary stretch" id="save">${icon('download')}保存分享图</button>
        <p class="fine">PNG · 1200 × 1680 · 仅保存到本机</p>
      </section>
    </div></div>`;
}

function selectedDiary() {
  return diaries().find(t=>'#entry/'+t.id===location.hash);
}
function render(reset=true) {
  let page=location.hash.slice(1)||'home';
  const diary=selectedDiary();
  if (diary) page='entry';
  else if (!['home','talk','book'].includes(page)) page='home';
  resize.disconnect();
  document.body.dataset.page=page;
  document.body.dataset.mood=diary?.mood||(page==='talk'&&pending()?.mood)||state.mood;
  document.querySelectorAll('[data-nav]').forEach(link=>{
    if(link.dataset.nav===(page==='entry'?'book':page)) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  });
  document.title='豚豚日记 · '+({home:'我的豚豚',book:'日记本',talk:'协商现场',entry:diary?.job})[page];
  if (page==='home') main.innerHTML=home();
  if (page==='talk') {
    main.innerHTML=pending()?conversation(pending()):plan();
    if ($('#request')) updatePlan();
  }
  if (page==='book') main.innerHTML=book();
  if (page==='entry') {
    main.innerHTML=entry(diary);
    drawPoster($('#poster'),{...diary,moodName:state.moods[diary.mood].name});
  }
  illustrations();
  if (reset) {
    window.scrollTo(0,0);
    main.focus({preventScroll:true});
  }
}
function afterTalk(id) {
  if (state.talks.find(t=>t.id===id).pending) {
    if (location.hash!=='#talk') location.hash='talk';
    else render();
  } else {
    filter='all';
    location.hash='entry/'+id;
  }
}

async function exportImage() {
  const t=selectedDiary();
  if (!t) return;
  try {
    await downloadPoster($('#poster'),{...t,moodName:state.moods[t.mood].name});
    if ($('#poster-box').open) $('#poster-box').close();
    notify('已生成分享图，请在浏览器下载中查看');
  } catch {
    notify('未能生成图片，请重新打开日记再试。',true);
  }
}
main.addEventListener('submit',event=>{
  event.preventDefault();
  const form=event.target;
  const values=Object.fromEntries(new FormData(form));
  values.points=Number(values.points);
  if (form.id==='request') save('start',values,afterTalk);
  if (form.id==='revision') save('revise',{id:pending().id,...values},afterTalk);
});
main.addEventListener('input',event=>{
  if (event.target.form?.id==='request') updatePlan();
});
main.addEventListener('click',event=>{
  const target=event.target.closest('button');
  if (!target) return;
  const {mood,choice,view,filter:chosen}=target.dataset;
  if (mood) setMood(mood);
  if (choice) save(choice,{id:pending().id},afterTalk);
  if (chosen) {
    filter=chosen;
    render(false);
    $('[data-filter="'+filter+'"]').focus({preventScroll:true});
  }
  if (view) {
    $('#entry-body').hidden=view!=='body';
    $('#entry-quotes').hidden=view!=='quotes';
    document.querySelectorAll('[data-view]').forEach(el=>el.setAttribute('aria-pressed',String(el===target)));
  }
  if (target.id==='revise'||target.id==='cancel-revise') {
    const revise=target.id==='revise';
    $('#choices').hidden=revise;
    $('#revision').hidden=!revise;
    $(revise?'#revision input':'#revise').focus();
  }
  if (target.id==='save') exportImage();
  if (target.id==='enlarge') {
    const image=new Image();
    image.alt='日记分享图，完整内容见日记正文';
    image.src=$('#poster').toDataURL();
    $('#expanded').replaceChildren(image);
    $('#poster-box').showModal();
  }
});
$('#save-large').addEventListener('click',exportImage);
$('#help').addEventListener('click',()=>$('#help-box').showModal());
$('.skip').addEventListener('click',event=>{
  event.preventDefault();
  main.focus();
});
window.addEventListener('hashchange',()=>{
  document.querySelectorAll('dialog[open]').forEach(dialog=>dialog.close());
  if (state) render();
});
readState().then(()=>render()).catch(()=>{
  main.innerHTML='<div class="empty">本机日记未能打开，请检查服务后刷新页面。<p><a href="/">重新打开</a></p></div>';
});
