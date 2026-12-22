// Run from the project folder with node tests/check.cjs.
const assert = require("node:assert/strict");
const escrow = require("../engine.js");
let now = new Date(2026,11,19,10).getTime();
const blank = () => escrow.create(now,false);
const make = (book,fee="8.50") => escrow.apply(book,{action:"freeze", title:"测试互助", fee, seconds:10},now);
const act = (book,id,action,note="交接记录已核对") => escrow.apply(book,{action,id,note},now);
const good = book => assert.equal(escrow.audit(book).ok,true);

const b = blank();
const first = make(b);
assert.deepEqual(b.balances,[29150,850,5000]);
assert.throws(() => act(b,first,"confirm"));
act(b,first,"accept");
now+=11000;
assert.equal(escrow.expire(b,now),0);
act(b,first,"deliver");
act(b,first,"confirm");
assert.deepEqual(b.balances,[29150,0,5850]);
assert.throws(() => act(b,first,"confirm"));
good(b);

const late = make(b,"2.75");
now+=10000;
assert.throws(() => act(b,late,"accept"));
assert.equal(escrow.expire(b,now),1);
assert.equal(escrow.expire(b,now),0);
assert.deepEqual(b.balances,[29150,0,5850]);
good(b);

for (const outcome of ["refund","release"]) {
  const test = blank();
  const id = make(test,"2.50");
  act(test,id,"accept");
  if (outcome==="release") act(test,id,"deliver");
  assert.throws(() => act(test,id,"dispute","  "));
  act(test,id,"dispute");
  assert.throws(() => act(test,id,"confirm"));
  assert.deepEqual(test.balances,[29750,250,5000]);
  act(test,id,outcome);
  assert.throws(() => act(test,id,"refund"));
  assert.deepEqual(test.balances,outcome==="refund" ? [30000,0,5000] : [29750,0,5250]);
  good(test);
}
const limits=blank();
for (const fee of ["","0","-1","0.001","50.01","NaN","1e1"]) assert.throws(() => make(limits,fee));
make(limits,"50");
make(limits,"50");
make(limits,"20");
now+=10000;
escrow.expire(limits,now);
assert.throws(() => make(limits,"0.01"),/每日/);
now+=86400000;
assert.equal(escrow.spent(limits,now),0);
escrow.apply(limits,{action:"limits",single:"20",daily:"500"},now);
assert.throws(() => make(limits,"20.01"),/单笔/);
for (let i=0;i<15;i++) make(limits,"20");
assert.throws(() => make(limits,"0.01"),/不足/);
good(limits);
const altered=structuredClone(limits);
altered.entries[0].after[0]++;
assert.equal(escrow.audit(altered).ok,false);
good(escrow.create(now));
console.log("PASS: state transitions, timeout boundary, disputes, duplicate settlement, limits, date rollover, conservation and reconciliation.");
