(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const db = window.Inspections;
  const { latest, decision, statusOf, labels, localTime, summary } = db;
  const check = window.PhotoCheck;
  const dialog = $("dialog");
  const mobile = window.matchMedia("(max-width: 880px)");
  const refs = new Map();
  const urls = new Map();
  let project, projects, point, draft, previewUrl, toastTimer;
  let view = "work", filter = "all", fromReport = false, busy = false;
  let selection = 0, sampleOfReference, reading = false;
  let refreshId = 0;

  function node(tag, text, className) {
    const el = document.createElement(tag);
    if (text != null) el.textContent = text;
    if (className) el.className = className;
    return el;
  }

  function button(text, run, style = "secondary") {
    const element = node("button", text, style);
    element.type = "button";
    element.onclick = run;
    return element;
  }

  function visible(id, show) {
    $(id).hidden = !show;
  }

  function badge(status) {
    return node("span", labels[status], "badge " + status);
  }

  function toast(text) {
    clearTimeout(toastTimer);
    $("toast").textContent = text;
    visible("toast", true);
    toastTimer = setTimeout(() => visible("toast", false), 3500);
  }

  function message(error) {
    if (error.name === "QuotaExceededError") return "本机空间不足，请释放存储空间后重试。";
    if (error.name === "ConstraintError") return "名称或编号已存在，请换一个。";
    if (["InvalidStateError", "SecurityError", "UnknownError"].includes(error.name)) {
      return "本机存储不可用，请允许浏览器保存站点数据，再刷新页面。";
    }
    return error.message || "操作中断，请重试。";
  }

  function feedback(text = "", error = false) {
    $("feedback").className = error ? "error" : "";
    $("feedback").textContent = text;
  }

  function showError(error) {
    const target = dialog.open ? "formError" : "failure";
    $(target).textContent = message(error);
    visible(target, true);
    $(target).scrollIntoView({ block: "nearest" });
  }

  function modal(title, children, style = "") {
    visible("formError", false);
    $("dialogTitle").textContent = title;
    dialog.className = style;
    $("content").replaceChildren(...children);
    for (const label of $("content").querySelectorAll(".dialog-label")) {
      const field = label.nextElementSibling;
      field.id = "input-" + label.textContent;
      label.htmlFor = field.id;
    }
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
  }

  function privacy() {
    modal("照片仅存本机", [
      node("p", "效果图和现场照片会在浏览器内缩放、重新编码，去除原文件名与定位等原始元数据。照片和记录只存于本机当前浏览器，限项目内部使用。"),
      node("p", "请固定使用同一浏览器和入口。切换设备、端口或浏览器会看到独立数据。清理站点数据、退出无痕窗口可能丢失记录。"),
      node("p", "CSV 包含点位、结果与文字备注。请妥善保管设备及导出文件，离场前可在项目菜单中清理记录。")
    ]);
  }

  // Ignore late image decodes when the operator switches points or replaces a file.
  function cancelDraft() {
    selection++;
    draft = null;
    reading = false;
    $("note").value = "";
    $("cameraFile").value = "";
    $("photoFile").value = "";
    feedback();
    visible("failure", false);
  }

  function releaseUrls() {
    for (const url of urls.values()) URL.revokeObjectURL(url);
    urls.clear();
    refs.clear();
    sampleOfReference = null;
    setImage("field", null);
    setImage("reference", null);
  }

  async function imageUrl(id) {
    if (urls.has(id)) return urls.get(id);
    const file = await db.image(id);
    if (!file?.size) throw new Error("找不到本机照片，请重拍或重新添加点位。");
    if (!urls.has(id)) urls.set(id, URL.createObjectURL(file));
    return urls.get(id);
  }

  async function load(id, selectedId) {
    const version = ++refreshId;
    const all = await db.projects();
    const next = all.find(item => item.id === id) || all.find(item => item.id === "sample");
    if (version !== refreshId) return;
    if (project && (project.id !== next.id || (point && !next.points.some(p => p.id === point.id)))) {
      cancelDraft();
      releaseUrls();
    }
    const images = await Promise.all(next.points.map(p => p.art ? window.concepts[p.art] : imageUrl(p.id).catch(() => null)));
    if (version !== refreshId) return;
    projects = all;
    project = next;
    project.points.forEach((p, i) => refs.set(p.id, images[i]));
    point = project.points.find(p => p.id === selectedId) || project.points[0];
    render();
  }

  async function write(operation, success, options = {}) {
    if (busy) return;
    busy = true;
    refreshId++;
    document.body.classList.add("saving");
    document.querySelector("main").inert = true;
    $("top").inert = true;
    visible("formError", false);
    visible("failure", false);
    try {
      const value = await operation();
      dialog.close();
      cancelDraft();
      if (options.project || options.remove) releaseUrls();
      if (options.project || options.add) {
        $("query").value = "";
        filter = "all";
        view = "work";
        fromReport = false;
        document.body.classList.toggle("inspecting", !!options.add);
      }
      await load(options.project ? value : project.id, options.add ? value : point?.id);
      if (options.add || options.project || options.submitting) window.scrollTo(0, 0);
      if (success) toast(success);
    } catch (error) {
      if (options.submitting && draft) {
        feedback(message(error), true);
        $("feedback").scrollIntoView({ block: "nearest" });
      } else showError(error);
    } finally {
      document.body.classList.remove("saving");
      document.querySelector("main").inert = false;
      $("top").inert = false;
      busy = false;
    }
  }

  function render() {
    const stats = summary(project.points);
    $("projectName").textContent = project.name;
    visible("demo", project.id === "sample");
    $("ratio").textContent = "已完成 " + stats.done + " / " + project.points.length;
    $("bar").value = stats.percent;
    $("percent").textContent = stats.percent + "%";
    $("totals").replaceChildren();
    for (const key of ["done", "missing", "mismatch", "review"]) {
      const item = button("", () => showReport(key), "stat " + key);
      item.append(node("b", stats[key]), node("span", labels[key]));
      item.title = "查看" + labels[key] + "点位";
      $("totals").append(item);
    }
    visible("banner", true);
    visible("loading", false);
    visible("work", view === "work");
    visible("report", view === "report");
    $("workTab").setAttribute("aria-pressed", view === "work");
    $("reportTab").setAttribute("aria-pressed", view === "report");
    if (view === "work") {
      renderList();
      renderDetail();
    } else renderReport();
  }

  function renderList() {
    const query = $("query").value.trim().toLowerCase();
    const points = project.points.filter(p => (p.code + " " + p.name).toLowerCase().includes(query));
    $("pointCount").textContent = project.points.length;
    const list = $("pointList");
    list.replaceChildren();
    for (const p of points) {
      const row = button("", () => openPoint(p), "point");
      row.dataset.point = p.code;
      row.setAttribute("aria-current", point === p);
      const thumb = node("img");
      if (refs.get(p.id)) thumb.src = refs.get(p.id);
      thumb.alt = "";
      thumb.loading = "lazy";
      const info = node("span", null, "point-info");
      info.append(node("small", p.code), node("strong", p.name));
      row.append(thumb, info, badge(statusOf(p)), node("span", "›", "chevron"));
      list.append(row);
    }
    if (!points.length) {
      list.append(node("p", query ? "未找到匹配点位，请更换关键词。" : "添加第一个点位和对应效果图，开始打卡。", "quiet"));
    }
  }

  function openPoint(p, report = false) {
    if (busy) return;
    refreshId++;
    if (point?.id !== p.id) {
      if (draft) toast("已取消上个点位的选图");
      cancelDraft();
    }
    point = p;
    fromReport = report;
    view = "work";
    document.body.classList.add("inspecting");
    render();
    if (mobile.matches || report) window.scrollTo(0, 0);
    $("pointName").focus({ preventScroll: true });
  }

  function setImage(id, url) {
    const img = $(id).querySelector("img");
    if (url) img.src = url;
    else img.removeAttribute("src");
  }

  function resultPanel(result) {
    const panel = node("section", null, "result " + result.status);
    const title = node("div", null, "row");
    const titles = { mismatch: "明显不符", done: "与效果图接近", review: "建议人工复核" };
    title.append(node("strong", titles[result.status]), node("span", "图像初判", "machine"));
    const location = ["左上", "上方", "右上", "左侧", "中央", "右侧", "左下", "下方", "右下"];
    const peak = result.regions.indexOf(Math.max(...result.regions));
    let text = result.reasons.join("，") + "。";
    if (result.status !== "done" && result.area > 0) text += "重点核对" + location[peak] + "区域。";
    const metrics = node("div", null, "metrics");
    for (const [label, value] of [["变化面积", result.area], ["色差", result.chroma], ["明暗差", result.structure]]) {
      const item = node("span", label + " ");
      item.append(node("b", value + "%"));
      metrics.append(item);
    }
    const why = node("details");
    why.append(node("summary", "查看判定依据"));
    const grid = node("div", null, "zones");
    for (const percent of result.regions) {
      grid.append(node("span", percent + "%", percent >= 70 ? "hot" : percent >= 26 ? "warm" : ""));
    }
    why.append(grid, node("p", "九宫格按画面方位显示各区变化比例。两图缩为 36 × 27，补偿少量曝光差后，RGB 均方根差 ≥ 45 的格子计为变化。"),
      node("p", "变化面积 ≥ 26%、色差 ≥ 9%、明暗差 ≥ 14%，或变化 ≥ 12% 且单区 ≥ 70%，任一项触发不符。接近阈值、画幅差异大或细节少时需复核。色差与明暗差为归一化平均偏差。"),
      node("p", "拍摄角度和遮挡会影响判断。文字、方向和尺寸请人工检查。"));
    panel.append(title, node("p", text), metrics, why);
    return panel;
  }

  function renderDetail() {
    const token = selection;
    visible("blank", !point);
    visible("inspection", !!point);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = null;
    if (!point) {
      document.body.classList.remove("inspecting");
      return;
    }
    $("return").querySelector("span").textContent = fromReport ? "进度表" : "点位清单";
    const shot = latest(point);
    const human = decision(shot);
    $("pointName").replaceChildren(node("span", point.code, "code"), node("span", point.name));
    if (!draft) $("pointName").append(badge(statusOf(point)));
    $("guidance").textContent = point.guidance || "对准效果图中的主体，尽量保持相同角度和距离。";
    $("history").querySelector("span").textContent = "记录 (" + point.shots.length + ")";
    visible("history", !!shot);
    visible("illustration", !!point.art);
    setImage("reference", refs.get(point.id));
    const available = !!refs.get(point.id);
    $("reference").disabled = !available;
    $("take").disabled = !available;
    $("choose").disabled = !available;
    $("empty").disabled = !available;
    if (!available) feedback("效果图丢失。请先移除旧记录和空点位，再重新添加效果图。", true);
    setImage("field", null);
    const hasImage = !!draft || (!!shot && !reading);
    visible("empty", !hasImage);
    visible("field", hasImage);
    $("empty").querySelector("span").textContent = reading ? "正在比对…" : "等待拍摄";
    const source = (draft || shot)?.simulated ? "样例 · " : "";
    $("photoInfo").textContent = draft ? source + "未提交" : shot && !reading ? source + "已保存" : "";
    $("take").querySelector("span").textContent = shot || draft ? "重新拍照" : "拍照打卡";
    if (draft) {
      previewUrl = URL.createObjectURL(draft.photo);
      setImage("field", previewUrl);
    } else if (shot && !reading) {
      imageUrl(shot.id).then(url => {
        if (selection === token) setImage("field", url);
      }).catch(error => {
        if (selection === token) feedback(message(error), true);
      });
    }
    visible("intro", !hasImage && !reading);
    visible("samples", !!point.art && !reading && !draft);
    visible("analysis", hasImage);
    if (hasImage) $("analysis").replaceChildren(resultPanel((draft || shot).result));
    visible("editor", !!draft);
    visible("actions", !!draft);
    visible("reviewActions", !draft && !!shot && !reading);
    visible("removePoint", !point.art && !shot && !draft && !reading);
    visible("saved", !draft && !!shot && !reading);
    const saved = $("saved");
    saved.replaceChildren();
    if (shot && !draft) {
      saved.replaceChildren(node("p", "已保存于 " + localTime(shot.time)));
      if (shot.note) saved.append(node("p", "现场备注　" + shot.note));
      if (human) saved.append(node("p", "人工复核 · " + labels[human.status] + "　" + human.reason, "human"));
    }
  }

  async function pick(file, simulated = false) {
    if (!file || busy || !point) return;
    refreshId++;
    const token = ++selection;
    const target = point;
    const projectId = project.id;
    const previous = draft;
    draft = null;
    reading = true;
    renderDetail();
    feedback("正在本机处理照片…");
    try {
      if (simulated) {
        const response = await fetch("samples/" + file);
        if (!response.ok) throw new Error("样例不可用，请从 samples 文件夹选图。");
        file = await response.blob();
      }
      const photo = await check.prepare(file);
      if (token !== selection) return;
      if (sampleOfReference?.id !== target.id) {
        sampleOfReference = { id: target.id, pixels: check.sample(refs.get(target.id)) };
      }
      const [ref, sample] = await Promise.all([sampleOfReference.pixels, check.sample(photo)]);
      if (token !== selection) return;
      const used = project.points.find(p => p.shots.some(s => s.signature === sample.signature));
      if (used) throw new Error("这张照片已用于 " + used.code + "，请重新拍摄，避免重复打卡。");
      draft = { pointId: target.id, snapshot: target, projectId, photo, signature: sample.signature,
        result: check.compare(ref, sample), simulated };
      feedback();
    } catch (error) {
      if (token === selection) {
        sampleOfReference = null;
        draft = previous;
        feedback(message(error) + (previous ? " 已保留上次选图。" : ""), true);
      }
    } finally {
      if (token === selection) {
        reading = false;
        renderDetail();
      }
    }
  }

  function submit() {
    if (!draft) return;
    const note = $("note").value.trim();
    write(() => db.save(project.id, draft.snapshot, draft, note),
      "已保存这次打卡。负责人进度表已更新。", { submitting: true });
  }

  function renderReport() {
    const statusNames = [["all", "全部"], ["missing", "缺项"], ["mismatch", "不符"], ["review", "待复核"], ["done", "已完成"]];
    const filters = $("filters");
    filters.replaceChildren();
    for (const [key, text] of statusNames) {
      const control = button(text, () => {
        filter = key;
        renderReport();
      }, "filter");
      control.classList.toggle("active", filter === key);
      control.setAttribute("aria-pressed", filter === key);
      filters.append(control);
    }
    const rows = $("rows");
    rows.replaceChildren();
    const visiblePoints = project.points.filter(p => filter === "all" || statusOf(p) === filter);
    $("export").disabled = !project.points.length;
    visible("noResults", !visiblePoints.length);
    $("noResults").textContent = project.points.length ? "当前筛选下暂无点位。" : "请先在现场打卡页添加点位。";
    for (const item of visiblePoints) {
      const shot = latest(item);
      const human = decision(shot);
      const result = shot?.result;
      const row = node("tr");
      row.dataset.code = item.code;
      const name = node("td", null, "name-cell");
      name.append(node("b", item.code), node("span", item.name));
      const status = node("td");
      status.append(badge(statusOf(item)));
      const machine = node("td", result?.status ? labels[result.status] : "—");
      const area = node("td", result ? result.area + "%" : "—");
      const time = node("td", shot ? localTime(shot.time) : "—");
      const record = node("td", null, "record-cell");
      if (shot?.simulated) record.append(node("small", "内置样例"));
      if (shot?.note) record.append(node("span", "备注　" + shot.note));
      if (human) record.append(node("span", "复核　" + labels[human.status] + " · " + human.reason));
      if (shot && !human && !shot.note) record.append(node("span", result.reasons.join("，")));
      if (!shot) record.append(node("span", "尚未打卡"));
      const action = node("td");
      const go = button(shot ? "打开记录" : "去打卡", () => openPoint(item, true), "small-button");
      action.append(go);
      row.append(name, status, machine, area, time, record, action);
      rows.append(row);
    }
    $("legend").textContent = "按各点位最近一次打卡统计，人工复核优先。CSV 包含全部点位和文字记录，照片仅存本机。";
  }

  async function showReport(key = "all") {
    if (busy) return;
    filter = key;
    view = "report";
    document.body.classList.remove("inspecting");
    try {
      await load(project.id, point?.id);
    } catch (error) {
      showError(error);
    }
    window.scrollTo(0, 0);
  }

  function chooseProject() {
    const list = node("div", null, "project-menu");
    for (const item of projects) {
      const row = button("", () => {
        dialog.close();
        if (item.id !== project.id) write(() => db.selectProject(item.id), "已切换到 " + item.name, { project: item.id });
      }, "menu-project");
      row.append(node("strong", item.name), item.id === "sample" ? node("small", "示例项目") : node("small", "本机项目"));
      list.append(row);
    }
    list.append(button("新建项目", () => newProject(), "primary"));
    list.append(button(project.id === "sample" ? "重置示例项目" : "删除当前项目", removeProject, "link danger"));
    modal("切换项目", [list]);
  }

  function removeProject() {
    const target = project;
    const sample = target.id === "sample";
    modal(sample ? "重置示例项目" : "删除当前项目", [
      node("p", "将永久清除「" + target.name + "」的全部现场照片、自建点位、效果图与复核记录。"
        + (sample ? "恢复四个初始点位。" : "项目也会一并删除。")),
      button("取消", () => dialog.close()),
      button(sample ? "确认重置" : "确认删除", () => write(() => db.removeProject(target),
        sample ? "示例项目已重置。" : "已清除本机项目和照片。", { project: true }), "danger")
    ]);
  }

  function newProject() {
    const field = node("input");
    field.type = "text";
    field.placeholder = "例如：12 月 22 日 · 江岸灵感市集";
    field.maxLength = 50;
    field.autocomplete = "off";
    const help = node("p", "项目名称只保存在本机，建议加上日期或场地，方便区分多次施工。");
    modal("新建项目", [
      node("label", "项目名称", "dialog-label"), field, help,
      button("创建项目", async () => {
        const name = field.value.trim();
        if (name.length < 2) {
          $("formError").textContent = "项目名称至少需要 2 个字。";
          visible("formError", true);
          field.focus();
          return;
        }
        await write(() => db.createProject(name), "项目已创建，请添加点位和效果图。", { project: true });
      }, "primary")
    ], "compact");
    field.focus();
  }

  function addPoint() {
    const code = node("input");
    code.placeholder = "例如 A03";
    code.maxLength = 12;
    code.autocomplete = "off";
    const name = node("input");
    name.placeholder = "例如 北侧展架";
    name.maxLength = 30;
    const guidance = node("textarea");
    guidance.rows = 2;
    guidance.maxLength = 160;
    guidance.placeholder = "拍摄时需要包含哪些主体？";
    const file = node("input");
    file.type = "file";
    file.accept = "image/jpeg,image/png,image/webp";
    const fileName = node("p", "未选择效果图", "file-name");
    file.onchange = () => {
      fileName.textContent = file.files[0] ? file.files[0].name : "未选择效果图";
    };
    modal("新增点位", [
      node("label", "编号", "dialog-label"), code,
      node("label", "点位名称", "dialog-label"), name,
      node("label", "拍摄提示", "dialog-label"), guidance,
      node("label", "效果图", "dialog-label"), file, fileName,
      node("p", "只接受静态 JPG、PNG、WebP。效果图和现场照片都存本机。"),
      button("添加点位", async () => {
        if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,11}$/.test(code.value.trim())) {
          $("formError").textContent = "编号用 1–12 位英数字、短横线或下划线，便于导出。";
          visible("formError", true);
          code.focus();
          return;
        }
        if (name.value.trim().length < 2) {
          $("formError").textContent = "点位名称至少需要 2 个字。";
          visible("formError", true);
          name.focus();
          return;
        }
        if (!file.files[0]) {
          $("formError").textContent = "请先选择效果图。";
          visible("formError", true);
          return;
        }
        const info = { code: code.value.trim().toUpperCase(), name: name.value.trim(),
          guidance: guidance.value.trim() };
        const reference = file.files[0];
        await write(async () => db.addPoint(project.id, info, await check.prepare(reference)),
          "点位已添加，选择现场照片开始打卡。", { add: true });
      }, "primary")
    ], "compact");
    code.focus();
  }

  function review() {
    const shot = latest(point);
    const reason = node("textarea");
    reason.rows = 4;
    reason.maxLength = 300;
    reason.placeholder = "例如，现场背景为红色，需按效果图更换成青色。";
    const state = node("select");
    for (const key of ["done", "mismatch", "review"]) {
      const option = node("option", labels[key]);
      option.value = key;
      state.append(option);
    }
    state.value = statusOf(point);
    modal("人工复核 · " + point.code + " " + point.name, [
      node("p", "初判为“" + labels[shot.result.status] + "”。请对照效果图和现场，写明核对结果或整改要求。"),
      reviewImages(shot),
      node("label", "复核结论", "dialog-label"), state,
      node("label", "复核依据", "dialog-label"), reason,
      button("保存复核", async () => {
        if (reason.value.trim().length < 8) {
          $("formError").textContent = "请写至少 8 个字的复核依据。";
          visible("formError", true);
          reason.focus();
          return;
        }
        await write(() => db.review(project.id, point, state.value, reason.value.trim()), "复核已保存。");
      }, "primary")
    ], "compact");
  }

  function reviewImages(shot) {
    const pair = node("div", null, "pair review-images");
    const reference = node("img");
    const photo = node("img");
    reference.alt = "效果图";
    photo.alt = "现场照片";
    if (refs.get(point.id)) reference.src = refs.get(point.id);
    imageUrl(shot.id).then(url => {
      if (pair.isConnected) photo.src = url;
    }).catch(() => { photo.alt = "此记录的照片丢失"; });
    pair.append(reference, photo);
    return pair;
  }

  function history() {
    const items = point.shots.slice().reverse();
    const list = node("div", null, "history-list");
    for (const shot of items) {
      const entry = node("article");
      entry.append(node("div", null, "row between"));
      entry.firstChild.append(node("strong", localTime(shot.time)), badge(shot.reviews.at(-1)?.status || shot.result.status));
      entry.append(reviewImages(shot), node("p", (shot.simulated ? "内置样例 · " : "") +
        "初判" + labels[shot.result.status] + " · 变化面积 " + shot.result.area + "%"));
      if (shot.note) entry.append(node("p", "备注　" + shot.note));
      for (const review of shot.reviews) {
        entry.append(node("p", localTime(review.time) + "　复核" + labels[review.status] + " · " + review.reason));
      }
      list.append(entry);
    }
    modal("打卡历史 · " + point.code, [list]);
  }

  function removeLatest() {
    const shot = latest(point);
    if (!shot) return;
    modal("删除最近一次打卡", [
      node("p", "会删除这张现场照片、初判和复核记录。已完成状态会按上一张打卡重新计算。"),
      button("删除这次打卡", async () => {
        await write(() => db.removeLatest(project.id, point), "最近一次打卡已删除。", { remove: true });
      }, "danger")
    ], "compact");
  }

  function removePoint() {
    modal("移除空点位", [
      node("p", "这只会移除尚未打卡的自建点位和它的效果图。"),
      button("移除点位", async () => {
        await write(() => db.removeLatest(project.id, point), "空点位已移除。", { remove: true });
      }, "danger")
    ], "compact");
  }

  function samples() {
    const picks = [[point.art + "-near.jpg", "正常样例", "轻微取景变化"]];
    if (point.art === "A01") {
      picks.push(["A01-color.jpg", "配色错误", "背景由青色改为红色"],
        ["A01-missing.jpg", "缺主体", "只搭设桁架，缺少背景板"]);
    } else {
      picks.push(["A01-near.jpg", "错拍点位", "主背景与当前点位不符"]);
    }
    const localFile = location.protocol === "file:";
    const list = node("div", null, "sample-list");
    for (const [file, title, description] of picks) {
      const row = button("", () => {
        dialog.close();
        if (localFile) $("photoFile").click();
        else pick(file, true);
      }, "sample-row");
      const thumb = node("img");
      thumb.src = "samples/" + file;
      thumb.alt = "";
      row.append(thumb, node("strong", title), node("span", localFile ? file : description));
      list.append(row);
    }
    modal(point.code + " · 试用样例", [node("p", localFile
      ? "点击后请从 samples 文件夹选择对应文件。"
      : "点击预览本题自绘场景。提交后会计入示例项目进度。"), list]);
  }

  function download(name, content, type) {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([content], { type }));
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  function bind() {
    $("workTab").onclick = () => {
      refreshId++;
      view = "work";
      fromReport = false;
      document.body.classList.remove("inspecting");
      render();
      window.scrollTo(0, 0);
    };
    $("reportTab").onclick = () => showReport();
    $("switch").onclick = async () => {
      try {
        projects = await db.projects();
        chooseProject();
      } catch (error) { showError(error); }
    };
    $("privacy").onclick = privacy;
    $("mobilePrivacy").onclick = privacy;
    $("query").oninput = renderList;
    $("add").onclick = addPoint;
    $("return").onclick = () => {
      if (fromReport) showReport(filter);
      else $("workTab").click();
    };
    for (const [id, label] of [["reference", "效果图"], ["field", "现场照片"]]) {
      $(id).onclick = () => {
        const src = $(id).querySelector("img").getAttribute("src");
        if (!src) return;
        const image = node("img", null, "large-image");
        image.src = src;
        image.alt = point.code + " " + point.name + label;
        modal(point.code + " · " + label, [image], "lightbox");
      };
    }
    for (const [id, input] of [["take", "cameraFile"], ["choose", "photoFile"]]) {
      $(id).onclick = () => $(input).click();
      $(input).onchange = () => {
        const file = $(input).files[0];
        $(input).value = "";
        pick(file);
      };
    }
    $("empty").onclick = () => $("choose").click();
    $("discard").onclick = () => { cancelDraft(); renderDetail(); };
    $("submit").onclick = submit;
    $("undo").onclick = removeLatest;
    $("manual").onclick = review;
    $("history").onclick = history;
    $("samples").onclick = samples;
    $("removePoint").onclick = removePoint;
    $("export").onclick = async () => {
      try {
        const snapshot = await db.project(project.id);
        if (!snapshot || snapshot.revision !== project.revision) {
          await showReport(filter);
          toast("列表已更新，请核对后再次导出。");
          return;
        }
        download(snapshot.name.replace(/[\\/:*?"<>|]/g, "_") + "-progress.csv",
          db.csv(snapshot), "text/csv;charset=utf-8");
      } catch (error) { showError(error); }
    };
    $("closeDialog").onclick = () => dialog.close();
    dialog.addEventListener("cancel", event => { if (busy) event.preventDefault(); });
    dialog.addEventListener("close", () => {
      if (!dialog.open) $("content").replaceChildren();
    });
  }

  async function start() {
    try {
      await db.open();
      const active = await db.active();
      await load(active || "sample");
      bind();
    } catch (error) {
      visible("loading", false);
      $("failure").replaceChildren(node("span", message(error)),
        button("重新加载", () => location.reload()));
      visible("failure", true);
    }
  }

  start();
})();
