const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const engine = {};
const read = name => fs.readFileSync(path.join(__dirname,name),"utf8");
vm.runInNewContext(read("public/engine.js"),engine);
const rows = JSON.parse(read("历史回归.json"));
const errors = rows.filter(([text,category]) => engine.classify(text)!==category);
console.log("历史回归",rows.length-errors.length,"/",rows.length);
assert.deepEqual(errors,[]);
for (const phrase of ["吃完胃疼","吃完腹部绞痛","面条根本没有熟透","吃完反胃","面里有钢丝"]) {
  for (const alt of [true,false]) {
    assert.equal(engine.classify(phrase),"差评");
    assert.match(engine.draftFor(phrase,"差评",alt),/停止食用/);
  }
}
for (const phrase of ["已经为林样样补送，感谢反馈。","一三8〇000一二三四","前进路三号楼五零二室","修改差评后补偿"]) {
  assert.equal(engine.hasRisk(phrase),true,phrase);
}
assert.equal(engine.hasRisk("祝您2026年生活愉快"),false);
console.log("食安、姓名、地址、混合数字、诱导换评与正常年份通过。");
