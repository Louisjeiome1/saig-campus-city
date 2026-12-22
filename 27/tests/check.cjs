// Run from the project folder with node tests/check.cjs.
const assert = require("node:assert/strict");
const q = require("../engine.js");
const project=q.sample();
const expected=q.calculate(project);
assert.equal(expected.net,549168n);
assert.equal(expected.tax,32950n);
assert.equal(expected.gross,582118n);
assert.equal(q.area(expected.totalArea),"46.44");
assert.equal(expected.capital,"伍仟捌佰贰拾壹元壹角捌分");
assert.deepEqual(expected.issues,[]);
assert.deepEqual(q.calculate(q.sample("errors")).issues.map(i=>i.field),["width","price","qty","code","originalUpper"]);

const independent = q.sample();
independent.lines[2].height="2.9";
independent.lines[3].qty="6";
independent.lines[4].price="23.50";
independent.lines.splice(6,1);
independent.tax="3";
const diff=q.calculate(independent);
assert.equal(diff.issues.length,5);
assert.deepEqual(diff.issues.map(i=>i.field),["height","qty","price","code","tax"]);
console.log("Independent edits:",diff.issues.map(i=>i.text).join(", "));
independent.lines.push({...independent.lines[0]});
assert.ok(q.calculate(independent).issues.some(i=>i.text.includes("重复")));
independent.lines[0].width="0";
assert.equal(q.calculate(independent).gross,null);
independent.lines[0].qty="1.5";
assert.ok(q.calculate(independent).issues.some(i=>i.index===0 && i.field==="qty"));

for (const [input,uppercase] of [
  [0n,"零元整"],[5n,"零元伍分"],[1005n,"壹拾元零伍分"],[101010n,"壹仟零壹拾元壹角"],
  [1000100n,"壹万零壹元整"],[10000000100n,"壹亿零壹元整"],[10001000123n,"壹亿零壹万零壹元贰角叁分"],
  [100100000000n,"壹拾亿零壹佰万元整"]
]) assert.equal(q.upper(input),uppercase);
project.originalUpper="人民币 " + expected.capital.replace("元","圆");
project.originalTotal="￥5,821.18";
assert.deepEqual(q.calculate(project).issues,[]);
project.originalTotal="58,2,1.18";
assert.equal(q.calculate(project).issues[0].field,"originalTotal");
const half=q.sample();
half.lines.length=1;
Object.assign(half.lines[0],{width:"0.005",height:"1",price:"1.00",qty:"1"});
half.tax="50";
assert.equal(q.calculate(half).gross,2n);
for(const field of ["width","height","price","qty"]) {
  const invalid=structuredClone(half);
  invalid.lines[0][field]="-1";
  assert.equal(q.calculate(invalid).gross,null);
}
assert.throws(()=>q.validateProject({lines:[]}));
console.log("PASS: totals, 5+5 edits, duplicates, uppercase, rounding, invalid inputs and project validation.");
