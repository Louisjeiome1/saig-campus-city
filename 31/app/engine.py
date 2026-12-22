"""Match interview answers to concrete, independently priced pilot projects."""
import json
import re
from datetime import datetime
from decimal import Decimal
from pathlib import Path
from uuid import uuid4

catalog = json.loads(Path(__file__).with_name("catalog.json").read_text(encoding="utf-8"))
QUESTIONS = catalog["questions"]
AGENTS = catalog["agents"]
SIGNALS = (("q10", 32), ("q4", 10), ("q3", 6), ("q8", 5))
FALLBACKS = ("文档智能处理", "数据报表自动化", "智能会议纪要")
CONTEXT = {
    "家校沟通智能体": r"家长|学校|教师|教培|学生|家校|家委|班主任|教育|课后",
    "后厨备料预测": r"后厨|备料|食材|菜品|火锅|餐馆|餐饮|咖啡|饭馆|饭店|烘焙|奶茶",
    "生产排程优化": r"产线|车间|生产|制造|排产|产能|排程|工厂|加工",
    "质检图像识别": r"外观|图像|图片|照片|摄像|视觉|质检|产线|制造|工厂|瑕疵",
    "外卖评价回复助手": r"评价|差评|好评|评论|外卖|口碑",
}


def validate_answers(answers):
    if not isinstance(answers, dict):
        return ["请提交按问题编号填写的访谈回答。"]
    errors = []
    for number, question in enumerate(QUESTIONS, 1):
        value = answers.get(question["id"])
        if not isinstance(value, str) or len(value.strip()) < question["min_len"]:
            errors.append(f"第 {number} 问，{question['error']}")
        elif len(value) > 1000:
            errors.append(f"第 {number} 问，请控制在 1000 字以内。")
    return errors


def match_agents(answers):
    context = " ".join(answers[k] for k in ("q1", "q2", "q3", "q4", "q8", "q10"))
    ranked = []
    for agent in AGENTS:
        allowed_in = CONTEXT.get(agent["name"])
        if allowed_in and not re.search(allowed_in, context):
            continue
        score = 0
        evidence = []
        for key, weight in SIGNALS:
            statement = answers[key].lower()
            hits = [word for word in agent["keywords"] if word.lower() in statement]
            if agent["name"] == "数据报表自动化" and "家长" in statement and hits == ["周报"]:
                continue
            if hits:
                score += weight + min(len(hits) - 1, 2)
                evidence.extend(hits)
        if score:
            reason = "访谈提到“" + "”、“".join(dict.fromkeys(evidence)) + "”"
            ranked.append((score, dict(agent, reason=reason, inferred=False)))

    ranked.sort(key=lambda item: item[0], reverse=True)
    chosen = []
    for _, agent in ranked:
        if any(other["cat"] == agent["cat"] for other in chosen):
            continue
        chosen.append(agent)
        if len(chosen) == 3:
            return chosen

    # A weak match should lead to an explicit discovery step, not an invented business.
    for name in FALLBACKS:
        if len(chosen) == 3:
            break
        if not any(a["name"] == name for a in chosen):
            agent = next(a for a in AGENTS if a["name"] == name)
            chosen.append(dict(agent, inferred=True, reason="待核实，先请负责人确认有无此类重复工作"))
    return chosen


def estimate(agent):
    low = agent["days_lo"] * agent["rate_lo"]
    high = agent["days_hi"] * agent["rate_hi"]
    weeks_low = (agent["days_lo"] + 4) // 5
    weeks_high = (agent["days_hi"] + 4) // 5
    weeks = str(weeks_low) if weeks_low == weeks_high else f"{weeks_low}–{weeks_high}"
    # The pilot reserves about a fifth each for scoping and acceptance.
    scope_low = agent["days_lo"] // 5
    scope_high = agent["days_hi"] // 5
    build_low = agent["days_lo"] - 2 * scope_low
    build_high = agent["days_hi"] - 2 * scope_high
    breakdown = (
        f"按 {agent['days_lo']} 人日的方案，梳理流程和样本 {scope_low} 天，配置与联调 {build_low} 天，"
        f"试用验收 {scope_low} 天。若样本需清洗或接口需适配，按 {agent['days_hi']} 人日预留，"
        f"三阶段分别为 {scope_high}、{build_high}、{scope_high} 天。"
    )
    return dict(
        agent,
        duration=f"约 {weeks} 周",
        price_lo=low,
        price_hi=high,
        price=f"{low:,} – {high:,} 元",
        breakdown=breakdown,
        daily_rate=f"{agent['days_lo']}–{agent['days_hi']} 人日 × "
                   f"{agent['rate_lo']:,}–{agent['rate_hi']:,} 元/人日",
    )


def budget_amount(statement):
    """Use a single implementation budget or the upper end of an explicit range."""
    text = re.sub(r"\s+", "", statement).lower()
    text = re.sub(r"(?<=\d)[,，](?=\d{3}(?:[,，]|\D|$))", "", text)
    if re.search(r"未定|待定|没定|不确定|另议|至少|以上|起步|每[年月周日]|按[年月周日]|/[年月周日]|美元|美金|港元|港币|欧元|日元|英镑|usd|eur|[$€£]", text):
        return None
    figures = list(re.finditer(r"(?<![\d.])(\d{1,10}(?:\.\d+)?)(万元?|千元?|元|w|k)", text))
    if any((index == 0 and figure.start() and text[figure.start() - 1] in "abcdefghijklmnopqrstuvwxyz")
           or (figure.end() < len(text) and text[figure.end()] in "abdefghijlmnopqrstuvxyz")
           for index, figure in enumerate(figures)):
        return None
    if not figures or len(figures) > 2:
        return None
    amounts = []
    factors = []
    for figure in figures:
        number, unit = figure.groups()
        factor = {"万": 10000, "w": 10000, "千": 1000, "k": 1000, "元": 1}[unit[0]]
        amounts.append(int(Decimal(number) * factor))
        factors.append(factor)
    if len(figures) == 2:
        separator = text[figures[0].end():figures[1].start()]
        if re.fullmatch(r"到|至|[-~～–—]", separator):
            return max(amounts)
        if separator or factors[0] <= factors[1]:
            return None
        return sum(amounts)
    return max(amounts)


def budget_note(statement, pilot):
    amount = budget_amount(statement) if isinstance(statement, str) else statement
    if amount is None:
        return "先请负责人确认可用预算和交付日，再按首项的人日区间划定范围。"
    if amount < pilot["price_lo"]:
        guidance = "低于首项估价下限。先用一批导出样本演练，缩小集成范围后重新估价。"
    elif amount < pilot["price_hi"]:
        guidance = "落在首项估价区间内。先约定费用上限和验收项，超出部分留到下一期。"
    else:
        guidance = "可覆盖首项的预计实施费。另核对软件许可、数据整理和后续维护成本。"
    return f"按访谈中的 {amount:,} 元估算，{guidance}"


def assess_readiness(answers, pilot):
    tools = answers["q5"].lower()
    ai = answers["q6"].lower()
    tool_names = r"表格|excel|系统|后台|sql|飞书|钉钉|企业?微|saas|crm|erp|jira|数据库|电子"
    has_records = any(
        re.search(tool_names, part) and not re.search(r"没有|没用|不使用|无电子|尚未|未上|未用|缺乏|无法导出", part)
        for part in re.split(r"[，。；,;]|但是|不过|只有|改用", tools)
    )
    if has_records:
        preparation = "先从现有工具导出一批脱敏记录，核对字段和访问权限。"
    else:
        preparation = "先定下记录模板，补齐日期、任务和处理结果，再选一批样本。"
    clauses = re.split(r"[，。；,;]|但是|不过", ai)
    experienced = any(
        re.search(r"用过|试过|在用|用来|使用|会用|经常用|有用|用.*(?:写|做|生成|搜题|备课)", part)
        and not re.search(r"尚未|未曾|没|不用|没有|从未|不会|还未|不曾|未使用|未用|不熟悉", part)
        for part in clauses
    )
    if experienced:
        experience = "请有经验的同事示范一次，让经办人和负责人共同复核。"
    else:
        experience = "由经办人先按原流程做一遍，再对照助手结果，记录差异。"

    concerns = answers["q7"]
    actions = []
    if re.search(r"安全|隐私|泄露|数据|保密", concerns):
        actions.append("用代号替换客户及员工身份，按岗位限制访问。")
    if re.search(r"准|错|误|可信|质量|幻觉", concerns):
        actions.append("保留原始依据，争议结果逐条交负责人复查。")
    if re.search(r"学不会|抵触|失业|复杂|取代|抢饭碗|工作量", concerns):
        actions.append("邀请一线同事试用，保留手动处理入口，按反馈改操作步骤。")
    if re.search(r"投入|成本|费用|效果|贵|预算", concerns):
        actions.append("试点前记录人工用时和差错，试点后用相同样本对照。")
    if not actions:
        actions.append("把顾虑写进试用记录，明确暂停条件和负责处理的同事。")
    stage = "先做小范围试点" if has_records else "先整理业务样本"
    if pilot["inferred"]:
        stage = "先核对试点场景"
    amount = budget_amount(answers["q9"])
    return {
        "stage": stage,
        "tool_maturity": preparation,
        "ai_experience": experience,
        "risk_areas": actions,
        "budget_amount": amount,
        "budget": budget_note(amount, pilot),
    }


def generate_report(answers):
    errors = validate_answers(answers)
    if errors:
        return {"error": " ".join(errors)}
    clean = {q["id"]: answers[q["id"]].strip() for q in QUESTIONS}
    agents = [estimate(agent) for agent in match_agents(clean)]
    return {
        "company": clean["q1"],
        "industry": clean["q2"],
        "generated_at": datetime.now().strftime("%Y-%m-%d %H:%M"),
        "report_id": uuid4().hex[:8],
        "answers": clean,
        "assessment": assess_readiness(clean, agents[0]),
        "agents": agents,
        "pilot": agents[0],
        "disclaimer": "本报告不承诺具体收益数字。实施范围、工期和价格需双方确认。",
    }
