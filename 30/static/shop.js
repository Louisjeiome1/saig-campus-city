const get = id => document.getElementById(id);
const question = get('question');
const assistant = get('assistant');
const messages = get('messages');
const share = get('share-dialog');
const send = get('send-question');
let context = null;
let sending = false;

function addMessage(text, role) {
  const message = document.createElement('div');
  message.className = 'bubble ' + role;
  message.textContent = text;
  messages.append(message);
  messages.scrollTop = messages.scrollHeight;
  return message;
}

async function ask(text) {
  text = text.trim();
  if (!text || sending) return;
  sending = true;
  send.disabled = true;
  for (const shortcut of document.querySelectorAll('[data-question]')) shortcut.disabled = true;
  addMessage(text, 'asked');
  const answer = addMessage('正在查本摊资料…', 'answer');
  try {
    const response = await fetch(assistant.dataset.api, {
      method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({question: text, context}),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || '问答暂时不可用。');
    answer.textContent = result.reply;
    context = result.context;
  } catch (error) {
    answer.textContent = error instanceof TypeError ? '暂时连不上店铺，请再试一次。' : (error.message || '暂时无法回答。');
  } finally {
    messages.scrollTop = messages.scrollHeight;
    sending = false;
    send.disabled = false;
    for (const shortcut of document.querySelectorAll('[data-question]')) shortcut.disabled = false;
  }
}

get('ask-form').addEventListener('submit', event => {
  event.preventDefault();
  const text = question.value.trim();
  if (!text || sending) return;
  question.value = '';
  ask(text);
});
for (const button of document.querySelectorAll('[data-question]')) {
  button.addEventListener('click', () => {
    assistant.scrollIntoView({block: 'start'});
    ask(button.dataset.question);
  });
}

function openShare(posterFirst) {
  get('share-state').textContent = '';
  share.classList.toggle('poster-first', posterFirst);
  share.showModal();
  share.scrollTop = 0;
  preparePoster();
}
get('share').addEventListener('click', () => openShare(false));
if (location.hash === '#poster') {
  openShare(true);
  history.replaceState(null, '', location.pathname + location.search);
}
share.querySelector('[data-close]').addEventListener('click', () => share.close());
get('copy-url').addEventListener('click', async () => {
  const field = get('share-url');
  try {
    await navigator.clipboard.writeText(field.value);
    get('share-state').textContent = '已复制店铺地址。';
  } catch {
    field.focus();
    field.select();
    get('share-state').textContent = '地址已选中，可以手动复制。';
  }
});
