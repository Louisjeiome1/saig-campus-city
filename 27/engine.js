"use strict";

const Quote = (() => {
  const MAX_CENTS = 99999999999999n;
  const areaUnit = "㎡";
  const units = [areaUnit, "个", "套", "块", "台", "张", "米", "项"];
  const materialFields = ["name", "unit", "price"];
  const lineFields = ["code", "material", "width", "height", "qty"];
  const clean = value => String(value ?? "").trim();
  const key = code => clean(code).toUpperCase();
  const areaBased = item => item?.unit === areaUnit;

  // Lengths are millimetres, prices are cents and tax rates are basis points.
  function decimal(value, places, max, zero = false) {
    const text = clean(value);
    if (!/^\d{1,12}(?:\.\d+)?$/.test(text)) return null;
    const [integer, fraction = ""] = text.split(".");
    if (fraction.length > places) return null;
    const result = BigInt(integer + fraction.padEnd(places, "0"));
    return (result === 0n && !zero) || result > max ? null : result;
  }

  function money(cents, group = true) {
    if (cents == null) return "—";
    const whole = cents / 100n;
    return (group ? whole.toLocaleString("en-US") : String(whole)) + "." + String(cents % 100n).padStart(2, "0");
  }

  function upper(cents) {
    if (cents == null || cents < 0n || cents > MAX_CENTS) return "—";
    const digits = "零壹贰叁肆伍陆柒捌玖";
    const yuan = String(cents / 100n);
    let result = "", gap = false, groupUsed = false;
    for (let i = 0; i < yuan.length; i++) {
      const power = yuan.length - i - 1;
      const value = Number(yuan[i]);
      if (value > 0) {
        if (gap && result) result += "零";
        gap = false;
        groupUsed = true;
        result += digits[value] + ["", "拾", "佰", "仟"][power % 4];
      } else {
        gap = true;
      }
      if (power % 4 === 0) {
        if (groupUsed) result += ["", "万", "亿"][power / 4];
        groupUsed = false;
      }
    }
    const jiao = Number(cents / 10n % 10n), fen = Number(cents % 10n);
    result = (result || "零") + "元";
    if (jiao) result += digits[jiao] + "角";
    if (fen) result += (!jiao && cents >= 100n ? "零" : "") + digits[fen] + "分";
    return result + (!jiao && !fen ? "整" : "");
  }

  function normalizedUpper(input) {
    return clean(input).replace(/\s/g, "").replace(/^人民币/, "").replace(/圆/g, "元")
      .replace(/正$/, "整").replace(/角整$/, "角");
  }

  function rowFrom(point, prices) {
    const {code, material, width, height, qty} = point;
    return {code, material, width, height, qty, price: prices.find(m => m.id === material)?.price || ""};
  }

  function sample(mode = "sample") {
    const prices = [
      ["M01", "桁架喷绘布", "㎡", "85.00"],
      ["M02", "高清写真板", "㎡", "68.00"],
      ["M03", "立式导视牌", "套", "145.00"],
      ["M04", "桌面立牌", "个", "28.50"],
      ["M05", "地贴覆哑膜", "㎡", "56.00"],
      ["M06", "灯箱画面", "㎡", "120.00"],
      ["M07", "安装与撤场", "项", "680.00"]
    ].map(([id, name, unit, price]) => ({id, name, unit, price}));
    const points = [
      ["A01", "主舞台背景", "M01", "6", "3.2", "1"],
      ["A02", "舞台侧翼", "M02", "1.2", "3.2", "2"],
      ["B01", "入口签到墙", "M02", "3.6", "2.4", "1"],
      ["B02", "入口导视", "M03", "", "", "4"],
      ["C01", "市集摊位", "M04", "", "", "16"],
      ["C02", "通道指引", "M05", "0.8", "0.45", "12"],
      ["D01", "展区灯箱", "M06", "1.5", "2.2", "2"],
      ["D02", "现场人工", "M07", "", "", "1"]
    ].map(([code, name, material, width, height, qty]) => ({code, name, material, width, height, qty}));
    const project = {
      format: "SAIG27-v1", title: "江岸创意市集 · 现场布置", number: "BJ-1219-01",
      tax: "6", baseTax: "6", originalUpper: "", originalTotal: "", prices, points,
      lines: points.map(p => rowFrom(p, prices))
    };
    if (mode === "blank") {
      Object.assign(project, {title: "新活动报价单", number: "BJ-001", points: [], lines: []});
    }
    if (mode === "errors") {
      project.lines[0].width = "5.6";
      project.lines[1].price = "86.00";
      project.lines[4].qty = "12";
      project.lines.splice(3, 1);
      project.originalUpper = "人民币伍仟元整";
    }
    return project;
  }

  function validateProject(data) {
    const strings = (obj, fields) => obj && fields.every(field => typeof obj[field] === "string" && obj[field].length <= 128);
    const records = (rows, fields) => Array.isArray(rows) && rows.length <= 500 && rows.every(r => strings(r, fields));
    if (data?.format !== "SAIG27-v1" || !strings(data, ["title","number","tax","baseTax","originalUpper","originalTotal"]) ||
        !records(data.prices, ["id", ...materialFields]) || !records(data.points, ["name", ...lineFields]) ||
        !records(data.lines, ["price", ...lineFields]) || !data.prices.length ||
        data.prices.some(m => !/^M\d{1,8}$/.test(m.id) || !units.includes(m.unit)) ||
        new Set(data.prices.map(m => m.id)).size !== data.prices.length) {
      throw Error("请导入本工具导出的项目 JSON，每张表最多 500 行。");
    }
    return data;
  }

  function measure(row, material) {
    const byArea = areaBased(material);
    const width = byArea ? decimal(row.width, 3, 999999n) : null;
    const height = byArea ? decimal(row.height, 3, 999999n) : null;
    const qty = decimal(row.qty, 0, 99999n);
    const price = decimal(row.price, 2, 999999999n, true);
    const size = byArea && width && height && qty ? width * height * qty : null;
    let amount = null;
    if (material && qty && price != null && (!byArea || size)) {
      amount = byArea ? (size * price + 500000n) / 1000000n : qty * price;
    }
    return {byArea, width, height, qty, price, size, amount};
  }

  function area(mm2) {
    if (mm2 == null) return "—";
    return String(mm2 / 1000000n) + "." + String(mm2 % 1000000n).padStart(6, "0").replace(/0{1,4}$/, "");
  }

  function calculate(project) {
    const {prices, points, lines} = project;
    const catalog = new Map(prices.map(m => [m.id, m]));
    const standard = new Map(), used = new Set(), issues = [];
    function flag(table, index, field, text, fix = null) {
      issues.push({table, index, field, text, fix});
    }
    if (!clean(project.title)) flag("project", null, "title", "请填写项目名称");
    if (!clean(project.number)) flag("project", null, "number", "请填写报价编号");
    prices.forEach((m, i) => {
      if (!clean(m.name)) flag("prices", i, "name", m.id + " 缺少物料名称");
      if (decimal(m.price, 2, 999999999n, true) == null) flag("prices", i, "price", m.id + " 基准单价无效");
    });
    points.forEach((p, i) => {
      const id = key(p.code), label = id || "点位第 " + (i + 1) + " 行";
      if (!id || standard.has(id)) flag("points", i, "code", label + (id ? " 编号重复" : " 缺少编号"));
      else standard.set(id, p);
      if (!clean(p.name)) flag("points", i, "name", label + " 缺少点位名称");
      const material = catalog.get(p.material);
      if (!material) flag("points", i, "material", label + " 缺少标准物料");
      const m = measure(p, material);
      if (m.byArea && (!m.width || !m.height)) flag("points", i, !m.width ? "width" : "height", label + " 标准尺寸无效");
      if (!m.qty) flag("points", i, "qty", label + " 标准数量无效");
    });

    let net = 0n, totalArea = 0n, complete = lines.length > 0;
    const entries = lines.map((row, index) => {
      const id = key(row.code), point = standard.get(id), material = catalog.get(row.material);
      const label = id || "第 " + (index + 1) + " 行";
      const check = (field, text, value = null) => flag("lines", index, field, label + " " + text, value);
      if (!point) check("code", id ? "未列入点位清单" : "缺少点位编号");
      if (id && used.has(id)) check("code", "重复计入报价");
      if (id) used.add(id);
      const current = measure(row, material);
      const expected = point && measure(point, catalog.get(point.material));
      if (!material || (point && row.material !== point.material)) {
        check("material", "物料应为 " + (catalog.get(point?.material)?.name || "有效物料"), point?.material);
      }
      if (current.byArea) {
        for (const field of ["width", "height"]) {
          const name = field === "width" ? "宽" : "高";
          const baseline = expected?.[field];
          if (baseline && current[field] !== baseline) check(field, name + "应为 " + point[field] + " m", point[field]);
          else if (!current[field]) check(field, name + "须在 0.001 至 999.999 米之间");
        }
      }
      if (expected?.qty && expected.qty !== current.qty) check("qty", "数量应为 " + point.qty, point.qty);
      else if (!current.qty) check("qty", "数量须为 1 至 99999 的整数");
      const standardPrice = decimal(material?.price, 2, 999999999n, true);
      if (standardPrice != null && standardPrice !== current.price) check("price", "单价应为 ¥" + money(standardPrice), material.price);
      else if (current.price == null) check("price", "单价无效，最多两位小数");
      if (current.amount == null) complete = false;
      else net += current.amount;
      totalArea += current.size || 0n;
      return {...current, point, material};
    });
    for (const [id, p] of standard) {
      if (!used.has(id)) flag("missing", points.indexOf(p), "code", id + " 漏报" + p.name, "append");
    }
    if (!points.length) flag("points", null, "code", "请先添加标准点位");
    const rate = decimal(project.tax, 2, 10000n, true);
    const base = decimal(project.baseTax, 2, 10000n, true);
    if (base == null) flag("prices", null, "baseTax", "基准税率应在 0% 至 100% 之间");
    if (rate == null || (base != null && rate !== base)) {
      flag("project", null, "tax", base != null ? "税率应为 " + project.baseTax + "%" : "请检查税率", base != null ? project.baseTax : null);
    }
    const tax = complete && rate != null ? (net * rate + 5000n) / 10000n : null;
    let gross = tax == null ? null : net + tax;
    if (gross > MAX_CENTS) {
      flag("project", null, "title", "含税额超出 12 位整数范围，请拆单");
      gross = null;
    }
    const capital = upper(gross);
    const input = clean(project.originalTotal).replace(/^[￥¥]\s*/, "").replace(/，/g, ",");
    const validFormat = /^(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?$/.test(input);
    if (gross != null && clean(project.originalTotal) &&
        (!validFormat || decimal(input.replace(/,/g, ""), 2, MAX_CENTS, true) !== gross)) {
      flag("project", null, "originalTotal", "原单小写与含税合计不一致", money(gross, false));
    }
    if (gross != null && clean(project.originalUpper) && normalizedUpper(project.originalUpper) !== capital) {
      flag("project", null, "originalUpper", "原单大写与含税合计不一致", capital);
    }
    return {net: complete ? net : null, tax, gross, capital, entries, totalArea, issues};
  }
  return {units, clean, key, areaBased, money, upper, area, rowFrom, sample, validateProject, calculate};
})();
if (typeof module !== "undefined") module.exports = Quote;
