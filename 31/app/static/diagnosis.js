'use strict';

const byId = id => document.getElementById(id);
const questions = JSON.parse(byId('questions').textContent);
const summaries = ['主营业务','行业与规模','重复工作','主要困难','现有工具','AI 使用情况','实施顾虑','试点目标','预算与周期','切入环节'];
const answers = {};
const drafts = {};
const box = byId('answer');
let index = 0;
let sampleTitle = '';
let busy = false;
let openedReport;

function node(tag, content = '', className = '') {
  const element = document.createElement(tag);
  element.textContent = content;
  if (className) element.className = className;
  return element;
}

function completed() {
  return questions.filter(q => answers[q.id]?.length >= q.min_len).length;
}

function status(text, error = false) {
  byId('message').textContent = text;
  byId('message').classList.toggle('error', error);
}

function countInput() {
  byId('characterCount').textContent = box.value.length + ' / 1000';
  byId('reset').disabled = busy || !hasInput();
}

function hasInput() {
  return Boolean(box.value || Object.keys(answers).length || Object.values(drafts).some(Boolean));
}

function chooseQuestion(next) {
  if (busy) return;
  const id = questions[index].id;
  if (box.value.trim() !== (answers[id] || '')) {
    sampleTitle = '';
    drafts[id] = box.value;
    delete answers[id];
  }
  index = next;
  renderInterview(true);
}

function renderInterview(focus = false) {
  byId('result').hidden = true;
  byId('interview').hidden = false;
  const count = completed();
  byId('counter').textContent = count + ' / ' + questions.length;
  byId('progress').value = count;
  const outline = byId('outline');
  const history = byId('dialogue');
  outline.replaceChildren();
  history.replaceChildren();
  questions.forEach((item, i) => {
    const active = index === i;
    const answered = answers[item.id]?.length >= item.min_len;
    const nav = node('button');
    nav.append(node('span', answered ? '✓' : String(i+1).padStart(2, '0')), node('b',summaries[i]));
    nav.setAttribute('aria-label', (i + 1) + ' ' + summaries[i] + (answered ? '，已答' : ''));
    nav.classList.toggle('done', answered);
    if (active) nav.setAttribute('aria-current','step');
    nav.disabled = !answered && !Object.hasOwn(drafts,item.id) && i > count;
    nav.onclick = () => chooseQuestion(i);
    outline.append(nav);
    if (active || (answers[item.id] && i < index)) {
      history.append(node('p',item.ask,'prompt'));
      if (!active) history.append(node('p', answers[item.id], 'reply'));
    }
  });
  const q = questions[index];
  byId('stageLabel').textContent = '第 ' + (index+1) + ' 问 · ' + summaries[index];
  box.value = drafts[q.id] ?? answers[q.id] ?? '';
  box.placeholder = q.hint;
  const othersReady = questions.every((item,i) => i === index || answers[item.id]?.length >= item.min_len);
  byId('send').textContent = othersReady ? '生成诊断报告 →' : '下一题 →';
  status('可以使用企业代称。回车提交，Shift + 回车换行。');
  countInput();
  history.scrollTop = history.scrollHeight;
  byId('interview').classList.toggle('first-question', index === 0 && !count);
  const step = outline.querySelector('[aria-current]');
  if (step) outline.scrollLeft = step.offsetLeft - outline.offsetLeft - 10;
  if (focus) {
    box.focus({preventScroll:true});
    if (innerWidth < 780) byId('composer').scrollIntoView({block:'nearest'});
  }
}

function clearAnswers() {
  for (const key of Object.keys(answers)) delete answers[key];
  for (const key of Object.keys(drafts)) delete drafts[key];
  index = 0;
  box.value = '';
  sampleTitle = '';
  byId('report').replaceChildren();
  openedReport = null;
}

async function beforeReplace(title) {
  if (!hasInput()) return true;
  const dialog = byId('confirm');
  byId('confirmTitle').textContent = title;
  return new Promise(resolve => {
    dialog.oncancel = () => resolve(false);
    dialog.querySelector('form').onsubmit = event => {
      event.preventDefault();
      dialog.close();
      resolve(event.submitter?.value === 'confirm');
    };
    dialog.showModal();
  });
}

function addExamples(samples) {
  for (const item of samples) {
    const button = node('button');
    const [title, field] = item.title.replace('）','').split('（');
    button.append(node('strong',title), node('small',field || '示例访谈'),node('span','↗'));
    button.onclick = async () => {
      if (busy || !await beforeReplace('载入' + title + '的示例？')) return;
      clearAnswers();
      Object.assign(answers,item.answers);
      sampleTitle = item.title;
      index = questions.length-1;
      renderInterview();
      await generate();
    };
    byId('examples').append(button);
  }
}

function pair(label,value) {
  const block = node('div');
  block.append(node('dt',label),node('dd',value));
  return block;
}

function plan(agent,i) {
  const section = node('section','','plan');
  section.id = 'pilot-' + (i + 1);
  const title = node('div','','plan-header');
  title.append(node('h3',(i+1) + '　' + agent.name), node('span', agent.inferred ? '待核实' : agent.cat));
  const estimate = node('div','','estimate');
  estimate.append(node('strong',agent.duration),node('strong',agent.price));
  const grid = node('dl');
  grid.append(pair('需要准备',agent.input_data), pair('实施步骤',agent.ops),
              pair('人工复核',agent.review), pair('试点验收',agent.metrics),
              pair('估价依据',agent.daily_rate), pair('推荐依据',agent.reason));
  section.append(title, node('p',agent.desc), estimate, grid);
  return section;
}

function comparePilots(agents, budget) {
  const comparison = node('nav', '', 'comparison');
  comparison.setAttribute('aria-label', '试点工期与实施费对比，选择一项查看实施步骤');
  const scale = Math.max(...agents.map(agent => agent.price_hi));
  const heading = node('div', '', 'compare-heading');
  heading.append(node('strong', '试点实施费对比'), node('span',
    budget == null ? '预算待确认' : '按 ' + budget.toLocaleString('zh-CN') + ' 元逐项比较'));
  comparison.append(heading);
  agents.forEach((agent, index) => {
    const row = node('a', '', 'compare-row');
    row.href = '#pilot-' + (index + 1);
    const title = node('strong', agent.name + (agent.inferred ? '（待核实）' : ''));
    const track = node('span', '', 'price-track');
    track.setAttribute('aria-hidden', 'true');
    const range = node('span', '', 'price-range');
    range.style.left = 100 * agent.price_lo / scale + '%';
    range.style.right = 100 * (scale - agent.price_hi) / scale + '%';
    track.append(range);
    if (budget != null && budget <= scale) {
      const mark = node('i');
      mark.style.left = 100 * budget / scale + '%';
      track.append(mark);
    }
    const fit = node('span', '查看实施步骤', 'budget-fit');
    if (budget != null) {
      if (budget < agent.price_lo) {
        fit.textContent = '距下限差 ' + (agent.price_lo - budget).toLocaleString('zh-CN') + ' 元';
        fit.classList.add('short');
      } else if (budget < agent.price_hi) {
        fit.textContent = '需控制范围';
        fit.classList.add('partial');
      } else {
        fit.textContent = '可覆盖估价';
      }
    }
    row.append(title, node('span', agent.duration), track, node('span', agent.price, 'price'), fit);
    comparison.append(row);
  });
  return comparison;
}

function renderReport(report) {
  const article = byId('report');
  article.replaceChildren();
  const overview = node('section','','overview');
  const top = node('div','','bar-title');
  top.append(node('span',sampleTitle ? '虚构案例 · ' + sampleTitle : '知序 · 访谈记录'),
             node('span',report.generated_at));
  const {answers:a, assessment, agents} = report;
  overview.append(top,node('h1','企业 AI 转型诊断报告'),node('p',a.q1));
  const lead = node('div','','lead');
  lead.append(node('span',agents[0].inferred ? '备选场景 · 待核实' : '优先试点'),node('strong',agents[0].name), node('span',agents[0].duration + '　' + agents[0].price));
  overview.append(lead, comparePilots(agents, assessment.budget_amount));
  const current = node('section','','situation');
  const details = node('dl');
  details.append(pair('行业与规模',a.q2),pair('重复任务',a.q3),pair('主要困难',a.q4),
                 pair('现有工具',a.q5),pair('使用经验',a.q6),pair('实施顾虑',a.q7),
                 pair('试点目标',a.q8),pair('预算与周期',a.q9),pair('优先环节',a.q10));
  current.append(node('h2','现状与目标'), details);
  const readiness = node('div','','readiness');
  readiness.append(node('strong',assessment.stage),node('p',assessment.tool_maturity + assessment.ai_experience));
  current.append(readiness);
  const review = node('section','','review');
  review.append(node('h2','试点前先确认'));
  const checks = node('dl');
  checks.append(pair('风险处理',assessment.risk_areas.join('')),pair('首项预算',assessment.budget));
  review.append(checks,node('p',agents[0].breakdown,'breakdown'));
  const options = node('section','','options');
  options.append(node('h2','三项试点建议'));
  agents.forEach((agent,i) => options.append(plan(agent,i)));
  const notes=node('footer');
  notes.append(node('strong','试点范围与费用'),
    node('p','各方案独立估价，含梳理流程、配置、联调和验收。按一人每周工作五天折算，周数向上取整。人日单价为演示假设，费用按人日与单价的上下限分别相乘。硬件、第三方许可及运维另计。'),
    node('p',report.disclaimer));
  article.append(overview,current,review,options,notes);
  byId('interview').hidden = true;
  byId('result').hidden = false;
  openedReport = report;
  window.scrollTo(0,0);
}

async function generate() {
  if (busy) return;
  busy = true;
  byId('interview').inert = true;
  byId('reset').disabled = true;
  status('正在核对答复并估算人日…');
  try {
    const response = await fetch('/api/report', {
      method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(answers),
      signal:AbortSignal.timeout(10000)
    });
    const data = await response.json();
    if (!response.ok || !data.ok) {
      status(data.error || '请检查访谈内容后重试。',true);
      return;
    }
    renderReport(data.report);
  } catch {
    status('生成失败。请检查本机诊断服务，回答仍保留在此页面。',true);
  } finally {
    busy = false;
    byId('interview').inert = false;
    countInput();
  }
}

function resetInterview() {
  clearAnswers();
  byId('interview').hidden = false;
  byId('result').hidden = true;
  renderInterview(true);
}

byId('composer').onsubmit = event => {
  event.preventDefault();
  if (!box.value.trim()) {
    status('请先写一句回答。', true);
    return;
  }
  const current = questions[index];
  if (box.value.trim().length < current.min_len) {
    status(current.error, true);
    return;
  }
  const value = box.value.trim();
  if (value !== answers[current.id]) sampleTitle = '';
  answers[current.id] = value;
  delete drafts[current.id];
  const next = questions.findIndex(item => !answers[item.id]);
  if (next >= 0) {
    index = next;
    renderInterview(true);
  } else {
    generate();
  }
};

box.oninput = countInput;
box.onkeydown = event => {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && event.keyCode !== 229) {
    event.preventDefault();
    byId('composer').requestSubmit();
  }
};
byId('edit').onclick = () => {
  byId('result').hidden = true;
  byId('interview').hidden = false;
  renderInterview(true);
};
byId('reset').onclick = async () => {
  if (await beforeReplace('重新开始访谈？')) resetInterview();
};
byId('print').onclick = () => window.print();
byId('download').onclick = () => {
  if (!openedReport) return;
  const css = Array.from(document.styleSheets[0].cssRules, rule => rule.cssText).join('\n');
  const html = '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1"><title>企业 AI 转型诊断报告</title><style>' +
    css + '</style></head><body><main>' + byId('report').outerHTML + '</main></body></html>';
  const blob = new Blob([html], {type:'text/html;charset=utf-8'});
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = '企业AI转型诊断报告-' + (openedReport.report_id || 'demo') + '.html';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
};

fetch('/api/samples').then(response => response.json()).then(addExamples).catch(() => {
  byId('examples').append(node('p','示例暂时不可用，请直接开始访谈。'));
});
renderInterview();
