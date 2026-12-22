import { icons, drawBowl } from './art.js'
import { canBrowserRecognize, recognizeBrowser } from './speech.js'
import { recordOnce } from './recorder.js'

const $ = s => document.querySelector(s)
const $$ = s => [...document.querySelectorAll(s)]
const money = cents => (cents / 100).toLocaleString('zh-CN', {minimumFractionDigits: 2, maximumFractionDigits: 2})
const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]))
const unitQty = (value, unit) => Number(value || 0) * 1000
const showQty = (value, unit) => {
  const n = value / 1000
  return Number.isInteger(n) ? n : n.toFixed(3).replace(/0+$/, '')
}
const state = {token: sessionStorage.getItem('taoxianju-token') || '', home: null, day: '', view: 'desk', lines: [], original: '', editing: null}
let accountMode = 'create'

async function post(path, body, token = state.token) {
  const headers = {'X-Book': 'taoxianju'}
  if (token) headers.Authorization = 'Bearer ' + token
  headers['Content-Type'] = body instanceof Uint8Array ? 'application/octet-stream' : 'application/json'
  const response = await fetch(path, {method: 'POST', headers, body: body instanceof Uint8Array ? body : JSON.stringify(body)})
  let data = {}
  try { data = await response.json() } catch {}
  if (!response.ok) throw new Error(data.error || '本机服务暂时不可用。')
  return data
}
function paint() {
  icons()
  $$('.art').forEach(canvas => drawBowl(canvas))
}
function clearErrors() { $$('.error').forEach(node => { node.textContent = '' }) }
function showError(error, selector) { $(selector).textContent = error.message || String(error) }
function notice(message) {
  const node = $('#notice')
  node.textContent = message
  node.hidden = false
  clearTimeout(notice.timer)
  notice.timer = setTimeout(() => { node.hidden = true }, 3200)
}
function setMode(mode) {
  accountMode = mode
  $('#create').setAttribute('aria-pressed', String(mode === 'create'))
  $('#login').setAttribute('aria-pressed', String(mode === 'login'))
  $('#sampleLabel').hidden = mode === 'login'
  $('#enter').textContent = mode === 'create' ? '创建并打开' : '打开我的账本'
}
async function account(event) {
  event.preventDefault()
  clearErrors()
  try {
    const data = await post('/api/' + (accountMode === 'create' ? 'register' : 'login'), {
      name: $('#alias').value.trim(), password: $('#password').value,
      samples: $('#samples').checked,
    }, '')
    state.token = data.token
    sessionStorage.setItem('taoxianju-token', state.token)
    await loadBook()
  } catch (error) { showError(error, '#authError') }
}
async function loadBook() {
  state.home = await post('/api/home', {})
  state.day = state.day || state.home.today
  $('#gate').hidden = true
  $('#book').hidden = false
  $('#who').textContent = state.home.name
  $('#day').value = state.day
  $('#day').max = state.home.today
  $('#weather').replaceChildren(...['未选择','晴天','多云','小雨','大雨','高温','降温'].map(x => new Option(x, x)))
  $('#day').onchange = () => { state.day = $('#day').value; refreshDesk() }
  await refreshDesk()
  paint()
}
async function refreshDesk() {
  try {
    const data = await post('/api/report', {day: state.day})
    renderQuick(data.daily)
    renderJournal(data.entries)
    updateDate()
  } catch (error) { showError(error, '#globalError') }
}
function updateDate() {
  const date = new Date(state.day + 'T12:00:00')
  $('#dayname').textContent = date.toLocaleDateString('zh-CN', {weekday:'long', year:'numeric', month:'long', day:'numeric'})
}
function renderQuick(data) {
  $('#count').textContent = '（' + data.count + ' 笔）'
  $('#quick').innerHTML = [['收入', data.sale, ''], ['进货', data.buy, 'out'], ['结余', data.net, data.net < 0 ? 'out' : '']].map(row =>
    '<div class="metric"><strong class="' + row[2] + '">' + money(row[1]) + ' 元</strong><span>' + row[0] + '</span></div>').join('')
}
function renderJournal(entries) {
  if (!entries.length) { $('#journal').innerHTML = '<p class="small">今天还没有流水。先说一笔，核对后入账。</p>'; return }
  $('#journal').innerHTML = entries.map(entry => {
    const text = entry.lines.map(line => line.name + ' ' + showQty(line.qty, line.unit) + line.unit).join('、')
    const total = entry.lines.reduce((sum, line) => sum + line.cents, 0)
    const buy = entry.lines.some(line => line.kind === 'buy')
    return '<div class="journalEntry"><div><div><span class="tag ' + (buy ? 'buy' : '') + '">' + (buy ? '进货' : '销售') + '</span>' +
      (entry.sample ? '<span class="tag">模拟</span>' : '') + entry.stamp + '</div><p>' + esc(text) +
      '</p></div><strong class="amount ' + (buy ? 'out' : '') + '">' + (buy ? '−' : '+') + money(total) + ' 元</strong></div>'
  }).join('')
}
function openCheck(lines, original) {
  state.lines = lines.map(line => ({...line}))
  state.original = original
  $('#original').textContent = original ? '原话：“' + original + '”' : '手动填单，保存前请核对品项、数量和小计。'
  $('#saveError').textContent = ''
  $('#check').showModal()
  renderLines()
}
function renderLines() {
  const options = state.home.menu.map(item => '<option value="' + esc(item.name) + '">' + esc(item.name) + ' · ' + item.unit + '</option>').join('')
  $('#lines').innerHTML = state.lines.map((line, index) =>
    '<div class="line" data-index="' + index + '"><label>品项<select data-key="name">' + options +
    '</select></label><label>数量<input data-key="quantity" inputmode="decimal"></label><label>小计（元）<input data-key="yuan" inputmode="decimal"></label>' +
    '<button class="remove" type="button" aria-label="删除这一项">删除</button></div>').join('')
  $$('#lines .line').forEach((row, index) => {
    const line = state.lines[index]
    const select = row.querySelector('[data-key="name"]')
    select.value = line.name
    row.querySelector('[data-key="quantity"]').value = showQty(line.qty, line.unit)
    row.querySelector('[data-key="yuan"]').value = (line.cents / 100).toFixed(2)
    select.onchange = event => {
      const item = state.home.menu.find(menu => menu.name === event.target.value)
      state.lines[index] = {name:item.name, qty:1000, cents:item.price, kind:item.kind, unit:item.unit}
      renderLines()
    }
    row.querySelector('[data-key="quantity"]').oninput = event => {
      const item = state.home.menu.find(menu => menu.name === line.name)
      line.qty = unitQty(event.target.value, item.unit)
      updateTotals()
    }
    row.querySelector('[data-key="yuan"]').oninput = event => {
      line.cents = Math.round(Number(event.target.value || 0) * 100)
      updateTotals()
    }
    row.querySelector('.remove').onclick = () => { state.lines.splice(index, 1); renderLines() }
  })
  updateTotals()
}
function updateTotals() {
  const sale = state.lines.filter(x => x.kind === 'sale').reduce((sum, x) => sum + x.cents, 0)
  const buy = state.lines.filter(x => x.kind === 'buy').reduce((sum, x) => sum + x.cents, 0)
  $('#totals').innerHTML = '<span>' + state.lines.length + ' 项</span><span>销售 ' + money(sale) + ' 元　进货 ' + money(buy) + ' 元　合计 ' + money(sale + buy) + ' 元</span>'
}
async function split() {
  clearErrors()
  const text = $('#utterance').value.trim()
  if (!text) { showError(new Error('先说一笔或用例句填入流水。'), '#parseError'); return }
  try { const data = await post('/api/parse', {text}); openCheck(data.lines, text) }
  catch (error) { showError(error, '#parseError') }
}
function manual() {
  const item = state.home.menu.find(x => x.kind === 'sale')
  openCheck([{name:item.name, qty:1000, cents:item.price, kind:item.kind, unit:item.unit}], '')
}
async function save() {
  $('#saveError').textContent = ''
  try {
    const data = await post('/api/save', {nonce:crypto.randomUUID().replace(/-/g, ''), day:state.day, lines:state.lines})
    $('#check').close()
    $('#utterance').value = ''
    await refreshDesk()
    notice(data.replay ? '这张核对单已入账，重复点击已安全拦截。' : '已入账，日报同步更新。')
  } catch (error) { $('#saveError').textContent = error.message }
}
async function loadReports() {
  try {
    const data = await post('/api/report', {day:state.day})
    const values = data.days.map(x => x.sale)
    const max = Math.max(...values, 1)
    $('#range').textContent = data.days[0].day + ' 至 ' + data.days[data.days.length - 1].day
    const d = data.daily
    $('#reportData').innerHTML = '<div class="panel"><h2>今天的收工小结</h2><div class="reportNumbers">' +
      [['销售收入', d.sale], ['进货支出', d.buy], ['今日结余', d.net], ['面类出餐', d.bowls]].map(x =>
        '<div class="number"><strong>' + (x[0] === '面类出餐' ? x[1] + ' 碗' : money(x[1]) + ' 元') + '</strong><span>' + x[0] + '</span></div>').join('') +
      '</div><div class="chart">' + values.map((value, i) =>
        '<div class="barWrap"><div class="bar" style="height:' + Math.max(2, value / max * 145) + 'px" title="' + money(value) + ' 元"></div><span>' + data.days[i].day.slice(5) + '</span></div>').join('') +
      '</div></div><div class="panel"><h2>品项流水</h2><table class="reportTable"><thead><tr><th>品项</th><th>数量</th><th>金额</th><th>方向</th></tr></thead><tbody>' +
      d.items.map(item => '<tr><td>' + esc(item.name) + '</td><td>' + showQty(item.qty, item.unit) + ' ' + item.unit + '</td><td>' + money(item.cents) + ' 元</td><td>' + (item.kind === 'sale' ? '销售' : '进货') + '</td></tr>').join('') +
      '</tbody></table></div>'
  } catch (error) { showError(error, '#globalError') }
}
async function loadPrep() {
  try {
    const weather = $('#weather').value || '未选择'
    const data = await post('/api/forecast', {weather})
    const message = weather === '未选择' ? '没有天气修正，按销量趋势估算。' : '次日' + weather + '，使用 ' + data.factor + '% 修正。'
    $('#tomorrow').textContent = data.tomorrow + ' · 依据近 ' + data.recent.length + ' 天销量' + (data.peers.length ? '和同星期历史' : '')
    $('#plan').innerHTML = '<div class="planGrid"><div class="panel"><h2>明天先备这些</h2>' +
      (data.supplies.map(item => '<div class="supply"><span><strong>' + esc(item.name) + '</strong><br><span class="small">' +
        item.components.map(x => x.name + ' ' + x.units + '份').join('、') + '</span></span><strong>' + showQty(item.qty, item.unit) + ' ' + item.unit + '</strong></div>').join('') ||
        '<p>当前没有足够的销量样本，先记一笔销售再估算。</p>') + '</div><div class="panel"><h2>为什么这样备</h2>' +
      '<div class="reason"><strong>' + message + '</strong><p>近七天按实际销售日平均，若有四周前同星期数据则按 7:3 合并，再向上取整到采购步长。</p></div>' +
      '<div class="reason"><strong>预计成品 ' + data.bowls + ' 碗</strong><p>面类和配料会按配方拆开，店主可以对照每项用量调整。</p></div></div></div>'
  } catch (error) { showError(error, '#globalError') }
}
function showView(view) {
  state.view = view
  $$('nav button').forEach(b => b.setAttribute('aria-current', b.dataset.view === view ? 'page' : 'false'))
  $('#desk').hidden = view !== 'desk'
  $('#reports').hidden = view !== 'reports'
  $('#prep').hidden = view !== 'prep'
  if (view === 'reports') loadReports()
  if (view === 'prep') loadPrep()
  $('#heading').focus()
}
function moveDay(delta) {
  const date = new Date(state.day + 'T12:00:00')
  date.setDate(date.getDate() + delta)
  const value = date.toISOString().slice(0, 10)
  if (value <= state.home.today && value >= '2000-01-01') { state.day = value; refreshDesk() }
}
function openVoice() {
  $('#microphone').showModal()
  function locationText() {
    $('#where').textContent = $('#engine').value === 'windows' ? '处理位置：本机 Windows 普通话引擎。音频只在本机服务内存处理，不上传。' :
      '处理位置：浏览器端侧识别。需要浏览器已有中文识别包，失败时可改用 Windows 或打字。'
  }
  $('#engine').onchange = locationText
  locationText()
}
async function speak() {
  $('#listening').textContent = ''
  try {
    if ($('#engine').value === 'browser') {
      if (!canBrowserRecognize()) throw new Error('当前浏览器没有可用的端侧识别。')
      recognizeBrowser(text => { $('#utterance').value = text; $('#microphone').close(); notice('已转写到输入框，请拆单核对。') },
        message => { $('#listening').textContent = message })
    } else {
      $('#speak').disabled = true
      const bytes = await recordOnce(message => { $('#listening').textContent = message })
      const data = await post('/api/voice', bytes)
      $('#utterance').value = data.text
      $('#microphone').close()
      notice('已由本机离线引擎转写，请拆单核对。')
    }
  } catch (error) { $('#listening').textContent = error.message }
  finally { $('#speak').disabled = false }
}
function bind() {
  $('#create').onclick = () => setMode('create')
  $('#login').onclick = () => setMode('login')
  $('#account').onsubmit = account
  $('#split').onclick = split
  $('#manual').onclick = manual
  $('#save').onclick = save
  $('#addLine').onclick = () => { const item = state.home.menu[0]; state.lines.push({name:item.name, qty:1000, cents:item.price, kind:item.kind, unit:item.unit}); renderLines() }
  $('#erase').onclick = () => { $('#utterance').value = ''; $('#parseError').textContent = '' }
  $('#prices').onclick = () => { $('#catalog').innerHTML = state.home.menu.map(x => '<div class="journalEntry"><span>' + esc(x.name) + ' · ' + x.unit + '</span><strong>' + money(x.price) + ' 元</strong></div>').join(''); $('#priceList').showModal() }
  $('#voice').onclick = openVoice
  $('#speak').onclick = speak
  $('#weather').onchange = loadPrep
  $('#today').onclick = () => { state.day = state.home.today; refreshDesk() }
  $('#prev').onclick = () => moveDay(-1)
  $('#next').onclick = () => moveDay(1)
  $('#seeDay').onclick = () => showView('reports')
  $$('nav button').forEach(b => b.onclick = () => showView(b.dataset.view))
  $('#exit').onclick = async () => { try { await post('/api/logout', {}) } catch {} sessionStorage.removeItem('taoxianju-token'); location.reload() }
  $$('[data-example]').forEach(b => b.onclick = () => { $('#utterance').value = b.dataset.example; $('#utterance').focus() })
  $$('[data-close]').forEach(b => b.onclick = () => b.closest('dialog').close())
}
function start() {
  bind()
  setMode('create')
  if (state.token) loadBook().catch(() => { sessionStorage.removeItem('taoxianju-token'); state.token = ''; $('#gate').hidden = false; $('#book').hidden = true })
  else $('#gate').hidden = false
  paint()
}
start()
