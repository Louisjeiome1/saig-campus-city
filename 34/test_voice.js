const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(require.resolve('./static/app.js'), 'utf8');
const elements = new Map();
const messages = [];

function element(id) {
  if (!elements.has(id)) {
    elements.set(id, {
      id,
      textContent: '',
      value: '',
      open: false,
      disabled: false,
      hidden: false,
      attributes: {},
      setAttribute(name, value) { this.attributes[name] = String(value); },
      focus() { this.focused = true; },
      showModal() { this.open = true; },
      close() { this.open = false; },
      classList: { add() {}, remove() {}, toggle() {} },
    });
  }
  return elements.get(id);
}

const context = {
  console,
  document: { getElementById: element, createElement: element, body: { append() {} } },
  localStorage: { getItem() { return null; }, setItem() {} },
  requestAnimationFrame(callback) { callback(); },
  setTimeout() { return 1; },
  clearTimeout() {},
  setInterval() { return 1; },
  clearInterval() {},
};
context.window = context;
vm.createContext(context);
vm.runInContext(source.replace(/start\(\);\s*$/, ''), context);

assert.equal(typeof context.listenForCommand, 'function');
delete context.SpeechRecognition;
delete context.webkitSpeechRecognition;
context.listenForCommand();
assert.equal(element('helpDialog').open, true, 'unsupported browser opens text fallback');
assert.match(element('toast').textContent, /不支持/);
element('helpDialog').close();

class FakeRecognition {
  start() { this.onstart(); }
}
context.SpeechRecognition = FakeRecognition;
let openedPage = null;
context.showPage = page => { openedPage = page; };
context.clockAction = () => { throw new Error('view command must not start clock'); };
context.listenForCommand();
const recognition = vm.runInContext('state.recognition', context);
assert.ok(recognition);
assert.equal(element('microphoneButton').attributes['aria-pressed'], 'true');
recognition.onresult({ results: [[{ transcript: '查看结算' }]] });
recognition.onend();
assert.equal(openedPage, 'pay');
assert.equal(vm.runInContext('state.recognition', context), null);
assert.equal(element('microphoneButton').attributes['aria-pressed'], 'false');

context.showPage = () => {};
let clockKind = null;
context.clockAction = kind => { clockKind = kind; };
context.listenForCommand();
vm.runInContext('state.recognition', context).onresult({ results: [[{ transcript: '结束上岗' }]] });
assert.equal(clockKind, 'out', 'speech uses the same confirmed clockAction path');
vm.runInContext('state.recognition', context).onend();

context.listenForCommand();
vm.runInContext('state.recognition', context).onerror({ error: 'not-allowed' });
assert.equal(element('helpDialog').open, true);
assert.match(element('toast').textContent, /权限未开启/);
assert.equal(element('voiceCommand').focused, true);
assert.equal(vm.runInContext('state.recognition', context), null);

console.log('Voice behavior: unsupported fallback, recognition cleanup, view-only command, confirmed clock command, permission fallback — OK');
