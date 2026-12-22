const get = id => document.getElementById(id);
const data = JSON.parse(get('market-data').textContent);
const items = get('item-editor');
const editor = get('editor');
const pitch = get('pitch');
const fields = {
  name: get('shop-name'), location: get('shop-location'), hours: get('shop-hours'),
  intro: get('shop-intro'), theme: get('shop-theme'),
};
let extractedPitch = null;

function node(tag, text, name) {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  if (name) element.className = name;
  return element;
}

function showStatus(id, message, error = false) {
  const status = get(id);
  status.textContent = message;
  status.classList.toggle('error', error);
}

async function post(url, payload) {
  const response = await fetch(url, {
    method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(payload),
  });
  if (!response.ok && !response.headers.get('content-type')?.includes('application/json')) {
    throw new Error('暂时无法处理，请稍后重试。');
  }
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || '暂时无法处理，请稍后重试。');
  return result;
}

function appendItem(item = {}) {
  const row = node('fieldset', '', 'item-edit');
  const specification = [
    {key: 'name', label: '商品名', max: 40, required: true},
    {key: 'price', label: '价格（元）', max: 12, required: true},
    {key: 'unit', label: '单位', max: 6, required: false},
    {key: 'detail', label: '商品说明（选填）', max: 160, required: false},
  ];
  for (const {key, label, max, required} of specification) {
    const wrap = node('label', label, 'item-' + key);
    const input = node('input');
    input.name = key;
    input.value = item[key] || '';
    input.maxLength = max;
    input.required = required;
    if (key === 'price') input.inputMode = 'decimal';
    if (key === 'unit') input.placeholder = '如 杯';
    if (key === 'detail') input.placeholder = '如 配料、尺寸或款式';
    wrap.append(input);
    row.append(wrap);
  }
  const remove = node('button', '×', 'remove-item');
  remove.type = 'button';
  remove.setAttribute('aria-label', '删除这件商品');
  remove.addEventListener('click', () => {
    const next = row.nextElementSibling || row.previousElementSibling;
    row.remove();
    if (!items.children.length) appendItem();
    updatePreview();
    (next || items.firstElementChild).querySelector('input').focus();
  });
  row.append(remove);
  items.append(row);
}

function readShop() {
  const products = [...items.children].map(row => Object.fromEntries(
    [...row.querySelectorAll('input')].map(input => [input.name, input.value.trim()])
  ));
  return {...Object.fromEntries(Object.entries(fields).map(([key, input]) => [key, input.value.trim()])), products};
}

function updatePreview() {
  const shop = readShop();
  get('preview-mode').textContent = '实时预览 · ' + shop.products.length + ' 件';
  get('preview-card').dataset.theme = shop.theme;
  get('preview-art').src = '/static/art/' + data.themes[shop.theme].art;
  get('preview-name').textContent = shop.name || '你的摊名';
  get('preview-intro').textContent = shop.intro;
  get('preview-intro').hidden = !shop.intro;
  get('preview-place').textContent = shop.location || '待填写摊位';
  get('preview-hours').textContent = shop.hours || '待填写开摊时间';
  get('preview-products').replaceChildren(...shop.products.map(item => {
    const line = node('div', '', 'preview-product');
    const value = item.price ? '￥' + item.price + (item.unit ? '/' + item.unit : '') : '待标价';
    line.append(node('span', item.name || '商品名'), node('strong', value));
    return line;
  }));
  get('add-item').disabled = shop.products.length >= 12;
}

function fillEditor(shop, sourceText) {
  extractedPitch = sourceText;
  for (const [key, input] of Object.entries(fields)) input.value = shop[key] || '';
  items.replaceChildren();
  for (const item of shop.products) appendItem(item);
  if (!shop.products.length) appendItem();
  editor.hidden = false;
  get('preview-jump').hidden = false;
  get('back-editor').hidden = false;
  get('publish').disabled = false;
  showStatus('publish-state', '');
  updatePreview();
}

for (const button of document.querySelectorAll('.sample-fill')) {
  button.addEventListener('click', () => {
    const sample = data.samples.find(entry => entry.id === button.dataset.sample);
    for (const candidate of document.querySelectorAll('.sample-fill')) candidate.setAttribute('aria-pressed', String(candidate === button));
    pitch.value = sample.pitch;
    fillEditor(sample, pitch.value);
    showStatus('parse-state', '示例已填入，可以直接调整草稿。');
    pitch.focus({preventScroll: true});
    get('compose').scrollIntoView();
  });
}

get('pitch-form').addEventListener('submit', async event => {
  event.preventDefault();
  const sourceText = pitch.value;
  get('parse').disabled = true;
  showStatus('parse-state', '正在提取…');
  try {
    const {draft, missing} = await post('/api/parse', {text: sourceText});
    if (pitch.value !== sourceText) {
      showStatus('parse-state', '原文已修改，请重新提取草稿。');
      return;
    }
    fillEditor(draft, sourceText);
    showStatus('parse-state', missing.length ? '请补全' + missing.join('、') + '。' : '已提取草稿，请核对后发布。', missing.length > 0);
    const missingField = editor.querySelector('input:invalid') || fields.name;
    missingField.focus({preventScroll: true});
    if (missingField.getBoundingClientRect().bottom > innerHeight) {
      missingField.scrollIntoView({block: 'center'});
    }
  } catch (error) {
    showStatus('parse-state', error instanceof TypeError ? '无法连接到本机服务，请重试。' : error.message, true);
  } finally {
    get('parse').disabled = false;
  }
});

pitch.addEventListener('input', () => {
  for (const button of document.querySelectorAll('.sample-fill')) button.setAttribute('aria-pressed', 'false');
  if (editor.hidden) return;
  get('publish').disabled = pitch.value !== extractedPitch;
  showStatus('parse-state', pitch.value !== extractedPitch ? '原文已修改，请重新提取草稿。' : '');
});
editor.addEventListener('input', updatePreview);
get('add-item').addEventListener('click', () => {
  if (items.children.length >= 12) return;
  appendItem();
  updatePreview();
  items.lastElementChild.querySelector('input').focus();
});
editor.addEventListener('submit', async event => {
  event.preventDefault();
  if (pitch.value !== extractedPitch) return;
  get('publish').disabled = true;
  showStatus('publish-state', '正在发布…');
  try {
    const result = await post('/api/shops', readShop());
    get('published-link').href = result.url;
    get('published-poster').href = result.url + '#poster';
    get('download-qr').href = result.qr_url + '?download=1';
    get('publish-qr').src = result.qr_url;
    get('publish-url').value = result.share_url;
    get('publish-network').textContent = result.lan
      ? '手机与这台电脑连接同一 Wi-Fi 后扫码。分享时请保持程序运行。'
      : '当前二维码适合在这台电脑上查看。手机扫码请用局域网方式启动。';
    showStatus('publish-state', '已发布。重新打开摊主台可在最近发布中找回。');
    get('published').showModal();
  } catch (error) {
    showStatus('publish-state', error instanceof TypeError ? '无法连接到本机服务，请重试。' : error.message, true);
  } finally {
    get('publish').disabled = pitch.value !== extractedPitch;
  }
});

get('published').querySelector('[data-close]').addEventListener('click', () => get('published').close());
get('publish-url').addEventListener('focus', event => event.target.select());
