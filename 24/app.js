"use strict";

const appState = {
  event: null,
  joinEvent: null,
  attendees: [],
  reminders: [],
  attendeeFilter: "all",
  attendeeSearch: "",
  pendingCancelKey: "",
};

const byId = (id) => document.getElementById(id);
const all = (selector, root = document) => Array.from(root.querySelectorAll(selector));
const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);

function todayLabel() {
  const now = new Date();
  const weekdays = "日一二三四五六";
  return `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日 周${weekdays[now.getDay()]}`;
}

function toLocalInput(date) {
  const pad = (number) => String(number).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function defaultSchedule() {
  const start = new Date();
  start.setDate(start.getDate() + 7);
  start.setHours(14, 30, 0, 0);
  const end = new Date(start);
  end.setHours(17, 30);
  const deadline = new Date(start);
  deadline.setHours(10, 30);
  byId("start_at").value = toLocalInput(start);
  byId("end_at").value = toLocalInput(end);
  byId("registration_deadline").value = toLocalInput(deadline);
}

function showToast(message, isError = false) {
  const toast = byId("toast");
  toast.textContent = message;
  toast.className = `toast${isError ? " error" : ""}`;
  toast.hidden = false;
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => {
    toast.hidden = true;
  }, 4300);
}

function setError(element, message) {
  if (!message) {
    element.hidden = true;
    element.textContent = "";
    return;
  }
  element.textContent = message;
  element.hidden = false;
}

function clearInvalidFields(form) {
  all("input, textarea, select", form).forEach((field) => field.removeAttribute("aria-invalid"));
}

function markInvalid(field) {
  if (field) {
    field.setAttribute("aria-invalid", "true");
    field.focus({ preventScroll: false });
  }
}

async function api(path, options = {}) {
  const request = { ...options, headers: { ...(options.headers || {}) } };
  if (request.body && typeof request.body !== "string") {
    request.headers["Content-Type"] = "application/json";
    request.body = JSON.stringify(request.body);
  }
  let response;
  try {
    response = await fetch(path, request);
  } catch {
    throw new Error("连接不到本机服务，请确认启动窗口仍在运行后重试。");
  }
  let payload = null;
  try {
    payload = await response.json();
  } catch {
    throw new Error("服务返回了无法识别的结果，请刷新页面后重试。");
  }
  if (!response.ok || payload.ok === false) {
    const error = new Error(payload?.error?.message || "操作未完成，请重试。");
    error.status = response.status;
    error.code = payload?.error?.code;
    error.field = payload?.error?.field;
    error.payload = payload;
    throw error;
  }
  return payload;
}

function setBusy(button, busy, label) {
  if (!button) return;
  if (busy) {
    button.dataset.originalLabel = button.innerHTML;
    button.disabled = true;
    if (label) button.textContent = label;
  } else {
    button.disabled = false;
    if (button.dataset.originalLabel) button.innerHTML = button.dataset.originalLabel;
  }
}

function selectView(viewId, { updateHash = true } = {}) {
  const target = byId(viewId);
  if (!target) return;
  all(".view").forEach((view) => {
    view.hidden = view.id !== viewId;
  });
  all("[data-nav]").forEach((link) => {
    link.setAttribute("aria-current", link.dataset.nav === viewId ? "true" : "false");
  });
  if (updateHash && location.hash !== `#${viewId}`) {
    history.pushState(null, "", `#${viewId}`);
  }
  window.scrollTo({ top: 0, behavior: "smooth" });
  if (viewId === "manage") refreshManagement();
  if (viewId === "summary") updateSummary();
}

function routeFromLocation() {
  const raw = decodeURIComponent(location.hash.replace(/^#/, ""));
  const parts = raw.split("/");
  const view = ["plan", "join", "manage", "summary"].includes(parts[0]) ? parts[0] : "plan";
  if (view === "join" && parts[1]) {
    loadJoinEvent(parts[1]);
  }
  selectView(view, { updateHash: false });
}

function fillEventForm(event) {
  byId("title").value = event.title;
  byId("start_at").value = toLocalInput(new Date(event.start_at));
  byId("end_at").value = toLocalInput(new Date(event.end_at));
  byId("registration_deadline").value = toLocalInput(new Date(event.registration_deadline));
  byId("venue").value = event.venue;
  byId("capacity").value = event.capacity;
  byId("budget").value = event.budget ?? 4800;
  byId("audience").value = event.audience;
  byId("objective").value = event.objective;
  byId("tone").value = event.tone;
  byId("poster_style").value = event.poster_style;
  byId("accessibility").value = event.accessibility || "";
  byId("organizer_contact").value = event.organizer_contact || "";
}

async function loadCurrentEvent() {
  try {
    const result = await api("/api/events");
    if (result.event) {
      setCurrentEvent(result.event);
      fillEventForm(result.event);
      renderPlan(result.event);
    } else {
      renderEmptyCurrent();
    }
  } catch (error) {
    showToast(error.message, true);
  }
}

function setCurrentEvent(event) {
  appState.event = event;
  byId("currentTitle").textContent = event.title;
  byId("currentMeta").textContent = `${event.start_label} · ${event.venue}`;
  byId("currentSeats").textContent = `${event.metrics.active} / ${event.metrics.capacity}`;
  byId("currentFill").style.width = `${Math.min(100, event.metrics.fill_rate * 100)}%`;
  const joinLink = byId("currentJoin");
  joinLink.classList.remove("hidden");
  joinLink.href = `#join/${encodeURIComponent(event.slug)}`;
  byId("formStep").textContent = event.status;
  updateJoinPage(event);
}

function renderEmptyCurrent() {
  byId("currentTitle").textContent = "尚无活动";
  byId("currentMeta").textContent = "填写左侧参数，或载入江岸街巷故事会样例。";
  byId("currentSeats").textContent = "0 / 0";
  byId("currentFill").style.width = "0";
  byId("currentJoin").classList.add("hidden");
}

async function createEvent(event) {
  event.preventDefault();
  const form = byId("eventForm");
  const button = byId("generateEvent");
  clearInvalidFields(form);
  setError(byId("formError"), "");
  if (!form.reportValidity()) {
    showToast("请先补齐活动参数，再生成策划。", true);
    return;
  }
  const payload = Object.fromEntries(new FormData(form).entries());
  payload.capacity = Number(payload.capacity);
  payload.budget = Number(payload.budget);
  setBusy(button, true, "正在生成…");
  try {
    const result = await api("/api/events", { method: "POST", body: payload });
    setCurrentEvent(result.event);
    renderPlan(result.event);
    await refreshManagementData();
    showToast("策划、文案和海报已按本场参数生成。");
  } catch (error) {
    if (error.field) markInvalid(byId(error.field));
    setError(byId("formError"), error.message);
    showToast(error.message, true);
  } finally {
    setBusy(button, false);
  }
}

async function loadDemo() {
  const button = byId("loadDemo");
  setBusy(button, true, "正在准备样例…");
  try {
    const result = await api("/api/demo", {method: "POST", body: {}});
    setCurrentEvent(result.event);
    fillEventForm(result.event);
    renderPlan(result.event);
    await refreshManagementData();
    showToast("已载入样例。样例报名只用于本活动。");
  } catch (error) {
    showToast(error.message, true);
  } finally {
    setBusy(button, false);
  }
}

function renderPlan(event) {
  byId("emptyResult").hidden = true;
  byId("planResult").hidden = false;
  byId("planEventTitle").textContent = event.title;
  byId("planEventMeta").textContent = `${event.start_label} · ${event.venue}`;
  const plan = event.plan;
  byId("planMetrics").innerHTML = [
    [plan.overview.duration_minutes, "分钟活动"],
    [event.capacity, "报名名额"],
    [`¥${Number(plan.budget_total).toLocaleString("zh-CN")}`, "活动预算"],
    [plan.staffing.count, "建议人手"],
  ].map(([number, label]) => `<div class="metric"><b>${escapeHtml(number)}</b><span>${escapeHtml(label)}</span></div>`).join("");

  byId("downloadPoster").onclick = () => {
    const link = document.createElement("a");
    link.href = event.poster_url;
    link.download = "saig-24-poster.svg";
    document.body.appendChild(link);
    link.click();
    link.remove();
    showToast("海报 SVG 已下载，可直接印刷或继续编辑。");
  };

  const flowPanel = document.querySelector('[data-result-panel="flow"]');
  flowPanel.innerHTML = `
    <div class="schedule-list">
      ${plan.schedule.map((item) => `
        <div class="schedule-item">
          <span class="schedule-time">${escapeHtml(item.time)}</span>
          <div><strong>${escapeHtml(item.item)}</strong><p>${escapeHtml(item.detail)}</p></div>
          <span class="owner-tag">${escapeHtml(item.owner)}</span>
        </div>
      `).join("")}
    </div>
    <div class="task-list" style="margin-top:18px">
      ${plan.tasks.map((item) => `
        <div class="task-item"><span>${escapeHtml(item.due)} · ${escapeHtml(item.state)}</span><p>${escapeHtml(item.label)}</p></div>
      `).join("")}
    </div>
  `;

  const budgetPanel = document.querySelector('[data-result-panel="budget"]');
  budgetPanel.innerHTML = `
    <div class="budget-grid">
      <table class="budget-table">
        <thead><tr><th>预算项</th><th>用途</th><th>金额</th></tr></thead>
        <tbody>${plan.budget.map((item) => `
          <tr><td>${escapeHtml(item.name)}</td><td>${escapeHtml(item.basis)}</td><td>¥${item.amount.toLocaleString("zh-CN")}</td></tr>
        `).join("")}</tbody>
        <tfoot><tr><td colspan="2">合计</td><td>¥${plan.budget_total.toLocaleString("zh-CN")}</td></tr></tfoot>
      </table>
      <div class="staff-summary">
        <strong>${plan.staffing.count} 人</strong>
        <span>建议现场协作人数</span>
        <p>${plan.staffing.roles.map(escapeHtml).join("<br>")}</p>
        <p>${escapeHtml(plan.staffing.note)}</p>
      </div>
    </div>
  `;

  const copyPanel = document.querySelector('[data-result-panel="copy"]');
  copyPanel.innerHTML = `
    <div class="copy-block"><strong>海报主文案</strong><p class="copy-title">${escapeHtml(plan.copy.hook)}</p></div>
    <div class="copy-block"><strong>公开发布文案</strong><p>${escapeHtml(plan.copy.body)}</p></div>
    <div class="copy-block"><strong>报名行动提示</strong><p>${escapeHtml(plan.copy.call_to_action)}</p></div>
    <div class="copy-block"><strong>参与支持与隐私说明</strong><p>${escapeHtml(plan.copy.accessibility)}\n${escapeHtml(plan.copy.privacy)}</p></div>
  `;

  const risksPanel = document.querySelector('[data-result-panel="risks"]');
  risksPanel.innerHTML = `
    <strong style="color:var(--lake)">现场物料</strong>
    <ul class="bullet-list" style="margin-top:6px">${plan.materials.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>
    <strong style="display:block;margin-top:20px;color:var(--lake)">风险预案</strong>
    <ul class="bullet-list" style="margin-top:6px">${plan.risks.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>
    <strong style="display:block;margin-top:20px;color:var(--lake)">验收指标</strong>
    <ul class="bullet-list" style="margin-top:6px">${plan.success_metrics.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>
  `;
}

function setActiveResultTab(name) {
  all("[data-result-tab]").forEach((button) => {
    button.setAttribute("aria-selected", button.dataset.resultTab === name ? "true" : "false");
  });
  all("[data-result-panel]").forEach((panel) => {
    panel.hidden = panel.dataset.resultPanel !== name;
  });
}

async function loadJoinEvent(slug) {
  try {
    const result = await api(`/api/join/${encodeURIComponent(slug)}`);
    updateJoinPage(result.event);
  } catch (error) {
    setError(byId("joinError"), error.message);
    showToast(error.message, true);
  }
}

function updateJoinPage(event) {
  if (!event) return;
  if (appState.joinEvent?.slug !== event.slug) {
    resetReceipt();
    byId("recoveryToken").value = "";
    byId("registrationCard").hidden = false;
    byId("joinForm").reset();
  }
  byId("cancelRecovery").hidden = false;
  appState.joinEvent = event;
  byId("joinTitle").textContent = event.title;
  byId("joinLed").textContent = event.plan.copy.hook;
  byId("joinTime").textContent = event.start_label;
  byId("joinVenue").textContent = event.venue;
  byId("joinCapacity").textContent = `${event.metrics.seats_left} 个剩余名额 / 共 ${event.metrics.capacity} 个`;
  byId("joinAccessibility").textContent = event.plan.copy.accessibility;
  byId("joinStatus").textContent = event.status;
  const closed = !event.registration_open;
  byId("joinSubmit").disabled = closed;
  byId("joinSubmit").innerHTML = closed
    ? `<span>${escapeHtml(event.status)}</span><span aria-hidden="true">—</span>`
    : `<span>提交报名</span><span aria-hidden="true">→</span>`;
}

function resetReceipt() {
  appState.pendingCancelKey = "";
  byId("receiptCard").hidden = true;
  byId("cancelToken").textContent = "";
  byId("myReminder").textContent = "此页将在活动前 24 小时和 2 小时显示提醒。";
}

async function checkInbox(restore = false) {
  const token = restore ? byId("recoveryToken").value.trim() : appState.pendingCancelKey;
  const slug = appState.joinEvent?.slug;
  if (!slug || document.hidden || (!restore && !token)) return;
  const url = "/api/join/" + encodeURIComponent(slug) + "/inbox";
  const output = byId("myReminder");
  try {
    const result = await api(url, {method: "POST", body: {token}});
    if (slug !== appState.joinEvent?.slug || (!restore && token !== appState.pendingCancelKey)) return;
    if (result.status === "cancelled") {
      resetReceipt();
      byId("registrationCard").hidden = false;
      showToast("这条报名已经取消。");
      return;
    }
    if (restore) {
      setError(byId("recoveryError"), "");
      byId("receiptText").textContent = "已找回本场报名。";
      byId("cancelToken").textContent = token;
      byId("registrationCard").hidden = true;
      byId("receiptCard").hidden = false;
      byId("recoveryToken").value = "";
      appState.pendingCancelKey = token;
    }
    byId("cancelMine").hidden = result.status !== "registered";
    if (result.status === "checked_in") {
      output.textContent = "已签到。祝你活动愉快！";
      return;
    }
    const notice = result.reminder;
    output.textContent = notice?.message || "当前没有开场提醒。活动前 24 小时和 2 小时可在本页查收。";
    if (notice?.delivery_state === "queued" && !byId("join").hidden) {
      showToast(notice.message);
      await api(url, {method: "POST", body: {token, read_id: notice.id}});
    }
  } catch (error) {
    if (restore) setError(byId("recoveryError"), error.message);
    else output.textContent = "稍后将重新检查活动提醒。";
  }
}

async function submitRegistration(event) {
  event.preventDefault();
  const form = byId("joinForm");
  const button = byId("joinSubmit");
  clearInvalidFields(form);
  setError(byId("joinError"), "");
  if (!appState.event) {
    setError(byId("joinError"), "请先生成或载入一场活动。");
    return;
  }
  const payload = Object.fromEntries(new FormData(form).entries());
  payload.consent = byId("guestConsent").checked;
  if (!payload.name || payload.name.trim().length < 2) {
    markInvalid(byId("guestName"));
    setError(byId("joinError"), "称呼至少需要 2 个字符。");
    return;
  }
  if (!payload.contact || payload.contact.trim().length < 6) {
    markInvalid(byId("guestContact"));
    setError(byId("joinError"), "请填写有效的手机号或邮箱。");
    return;
  }
  if (!payload.consent) {
    markInvalid(byId("guestConsent"));
    setError(byId("joinError"), "请确认报名信息仅用于本活动。");
    return;
  }
  if (!form.reportValidity()) {
    setError(byId("joinError"), "请检查标出的报名信息后重试。");
    return;
  }
  setBusy(button, true, "正在锁定名额…");
  try {
    const joinEvent = appState.joinEvent || appState.event;
    const result = await api(`/api/join/${encodeURIComponent(joinEvent.slug)}`, {
      method: "POST",
      body: payload,
    });
    setCurrentEvent(result.event);
    byId("registrationCard").hidden = true;
    byId("cancelRecovery").hidden = false;
    byId("receiptCard").hidden = false;
    byId("receiptText").textContent = result.receipt;
    byId("cancelToken").textContent = result.cancel_token;
    appState.pendingCancelKey = result.cancel_token;
    checkInbox();
    showToast("报名成功，名额已锁定。");
    form.reset();
  } catch (error) {
    if (error.field) markInvalid(byId(error.field));
    setError(byId("joinError"), error.message);
    showToast(error.message, true);
  } finally {
    setBusy(button, false);
    if (appState.joinEvent) updateJoinPage(appState.joinEvent);
  }
}

async function copyCancelToken() {
  const token = byId("cancelToken").textContent;
  if (!token) return;
  try {
    await navigator.clipboard.writeText(token);
    showToast("取消凭证已复制。");
  } catch {
    showToast("当前浏览器未开放剪贴板，请手动选择凭证保存。", true);
  }
}

async function cancelRegistration(token, errorElement) {
  const joinEvent = appState.joinEvent || appState.event;
  if (!joinEvent) {
    setError(errorElement, "请先生成或打开一场活动。");
    return;
  }
  setError(errorElement, "");
  try {
    const result = await api(`/api/join/${encodeURIComponent(joinEvent.slug)}/cancel`, {
      method: "POST",
      body: { token },
    });
    showToast(result.message);
    const refreshed = await api(`/api/join/${encodeURIComponent(joinEvent.slug)}`);
    updateJoinPage(refreshed.event);
    resetReceipt();
    byId("registrationCard").hidden = false;
    byId("recoveryToken").value = "";
  } catch (error) {
    setError(errorElement, error.message);
    showToast(error.message, true);
  }
}

async function cancelMine() {
  const token = byId("cancelToken").textContent;
  if (!token) return;
  await cancelRegistration(token, byId("joinError"));
}

async function recoveryCancel() {
  const token = byId("recoveryToken").value.trim();
  if (!token) {
    setError(byId("recoveryError"), "请粘贴报名时得到的取消凭证。");
    return;
  }
  await cancelRegistration(token, byId("recoveryError"));
}

async function refreshManagement() {
  if (!appState.event) return;
  byId("rosterHeading").textContent = "正在读取…";
  try {
    await refreshManagementData();
  } catch (error) {
    byId("attendeeList").innerHTML = `<div class="empty-list">${escapeHtml(error.message)}</div>`;
    byId("rosterHeading").textContent = "读取失败";
    showToast(error.message, true);
  }
}

async function refreshManagementData() {
  if (!appState.event) return;
  const result = await api(`/api/events/${encodeURIComponent(appState.event.id)}/attendees`);
  appState.event = result.event;
  appState.attendees = result.attendees;
  appState.reminders = result.reminders;
  updateCurrentEventSnapshot(result.event);
  renderManagement();
  renderSummaryPreview(result.event, result.reminders);
}

function renderManagement() {
  if (!appState.event) return;
  const metrics = appState.event.metrics;
  byId("manageMetrics").innerHTML = [
    [metrics.active, "有效报名"],
    [metrics.awaiting_checkin, "待签到"],
    [metrics.checked_in, "已签到"],
    [metrics.cancelled, "已取消"],
  ].map(([value, label]) => `<div class="metric"><b>${value}</b><span>${label}</span></div>`).join("");
  renderAttendees();
  const reminders24 = appState.reminders.filter((item) => item.kind === "24h");
  const reminders2 = appState.reminders.filter((item) => item.kind === "2h");
  byId("reminder24").textContent = reminders24.length ? `${reminders24.length} 条已入队` : "等待扫描";
  byId("reminder2").textContent = reminders2.length ? `${reminders2.length} 条已入队` : "等待扫描";
  const logs = appState.reminders.slice(0, 4);
  byId("reminderLog").innerHTML = logs.length
    ? logs.map((item) => `<div>${escapeHtml(item.created_at.replace("T", " ").slice(5, 16))} · ${escapeHtml(item.name)} · ${item.kind === "2h" ? "活动前 2 小时" : "活动前 24 小时"}提醒 ${escapeHtml(item.delivery_state === "queued" ? "已入队" : item.delivery_state)}</div>`).join("")
    : `<div>尚无提醒记录。提醒会按活动时间扫描生成。</div>`;
}

function statusLabel(status) {
  return { registered: "待签到", checked_in: "已签到", cancelled: "已取消" }[status] || status;
}

function statusClass(status) {
  return status === "checked_in" ? "checked" : status === "cancelled" ? "cancelled" : "";
}

function renderAttendees() {
  const query = appState.attendeeSearch.trim().toLowerCase();
  const filtered = appState.attendees.filter((item) => {
    const statusMatch = appState.attendeeFilter === "all" || item.status === appState.attendeeFilter;
    const queryMatch = !query || item.name.toLowerCase().includes(query) || item.contact_masked.toLowerCase().includes(query);
    return statusMatch && queryMatch;
  });
  byId("rosterHeading").textContent = `${filtered.length} 条记录 · 共 ${appState.attendees.length} 条`;
  if (!filtered.length) {
    byId("attendeeList").innerHTML = `<div class="empty-list">没有符合当前筛选的记录。报名提交后会自动出现在这里。</div>`;
    return;
  }
  byId("attendeeList").innerHTML = filtered.map((item) => {
    const activityTime = item.checked_in_at || item.cancelled_at || item.registered_at;
    const action = item.status === "registered"
      ? `<button class="small-action" data-action="checkin" data-id="${escapeHtml(item.id)}" type="button">签到</button>
         <button class="small-action danger" data-action="cancel" data-id="${escapeHtml(item.id)}" type="button">取消</button>`
      : "";
    return `
      <div class="attendee-row">
        <div>
          <div class="attendee-name">
            <strong>${escapeHtml(item.name)}</strong>
            <span class="status-pill ${statusClass(item.status)}">${statusLabel(item.status)}</span>
            <span>${escapeHtml(item.contact_masked)}</span>
          </div>
          <div class="attendee-detail">${escapeHtml(activityTime.replace("T", " ").slice(0, 16))}</div>
          ${item.needs ? `<p class="attendee-note">参与需求：${escapeHtml(item.needs)}</p>` : ""}
        </div>
        <div class="attendee-actions">${action}</div>
      </div>
    `;
  }).join("");
  all("[data-action]", byId("attendeeList")).forEach((button) => {
    button.addEventListener("click", () => handleAttendeeAction(button.dataset.action, button.dataset.id));
  });
}

async function handleAttendeeAction(action, attendeeId) {
  if (!appState.event || !attendeeId) return;
  try {
    if (action === "checkin") {
      const result = await api(`/api/events/${encodeURIComponent(appState.event.id)}/attendees/${encodeURIComponent(attendeeId)}/check-in`, {
        method: "POST",
        body: { attendee_id: attendeeId },
      });
      showToast(result.message);
    } else if (action === "cancel") {
      const result = await api(`/api/events/${encodeURIComponent(appState.event.id)}/attendees/${encodeURIComponent(attendeeId)}/cancel`, {
        method: "POST",
        body: {},
      });
      showToast(result.message);
    }
    await refreshManagement();
  } catch (error) {
    showToast(error.message, true);
    if (error.code === "already_checked_in") await refreshManagement();
  }
}

async function runReminders() {
  if (!appState.event) return;
  const button = byId("runReminders");
  setError(byId("reminderError"), "");
  setBusy(button, true, "正在扫描…");
  try {
    const result = await api(`/api/events/${encodeURIComponent(appState.event.id)}/reminders`, {
      method: "POST",
      body: {},
    });
    showToast(result.message);
    await refreshManagement();
  } catch (error) {
    setError(byId("reminderError"), error.message);
    showToast(error.message, true);
  } finally {
    setBusy(button, false);
  }
}

async function updateSummary() {
  if (!appState.event) return;
  try {
    const result = await api(`/api/events/${encodeURIComponent(appState.event.id)}/attendees`);
    updateCurrentEventSnapshot(result.event);
    renderSummaryPreview(result.event, result.reminders);
  } catch (error) {
    byId("summaryPreview").innerHTML = `<p class="card-label">预览 · 实时数据</p><h2>暂无法读取</h2><p>${escapeHtml(error.message)}</p>`;
  }
}

function renderSummaryPreview(event, reminders) {
  const metrics = event.metrics;
  const fillPercent = Math.round(metrics.fill_rate * 100);
  byId("summaryPreview").innerHTML = `
    <div class="summary-preview-head">
      <div>
        <p class="card-label">预览 · 实时数据</p>
        <h2>${escapeHtml(event.title)}</h2>
      </div>
      <span class="summary-stamp">${escapeHtml(event.status)}</span>
    </div>
    <div class="summary-stats">
      <div><b>${metrics.active}</b><span>有效报名</span></div>
      <div><b>${metrics.checked_in}</b><span>已签到</span></div>
      <div><b>${fillPercent}%</b><span>报名使用率</span></div>
      <div><b>${reminders.length}</b><span>提醒记录</span></div>
    </div>
    <h3>从记录里读出下一步</h3>
    <ul>
      <li>${metrics.checked_in === 0 ? "还没有签到记录；活动当天在“名单与现场”逐条签到后，小结会同步变化。" : `当前已有 ${metrics.checked_in} 人签到，到场率 ${Math.round(metrics.attendance_rate * 100)}%。`}</li>
      <li>${metrics.seats_left > 0 ? `还有 ${metrics.seats_left} 个名额可用，页面和报名接口实时共用同一份容量记录。` : "名额已满，新的报名会被名额事务拒绝，不会出现超额记录。"}</li>
      <li>${metrics.cancelled ? `已有 ${metrics.cancelled} 人取消，释放出的名额可被后续报名使用。` : "暂无取消记录；取消凭证只在当前活动有效。"}</li>
    </ul>
  `;
}

function updateCurrentEventSnapshot(event) {
  appState.event = event;
  byId("currentTitle").textContent = event.title;
  byId("currentMeta").textContent = `${event.start_label} · ${event.venue}`;
  byId("currentSeats").textContent = `${event.metrics.active} / ${event.metrics.capacity}`;
  byId("currentFill").style.width = `${Math.min(100, event.metrics.fill_rate * 100)}%`;
  byId("formStep").textContent = event.status;
  if (!appState.joinEvent || appState.joinEvent.id === event.id) {
    updateJoinPage(event);
  }
}

function openSummary() {
  if (!appState.event) {
    showToast("请先生成或载入一场活动。", true);
    return;
  }
  window.open(appState.event.summary_url, "_blank", "noopener");
}

function wireEvents() {
  byId("todayLabel").textContent = todayLabel();
  byId("eventForm").addEventListener("submit", createEvent);
  byId("loadDemo").addEventListener("click", loadDemo);
  byId("joinForm").addEventListener("submit", submitRegistration);
  byId("copyToken").addEventListener("click", copyCancelToken);
  byId("cancelMine").addEventListener("click", cancelMine);
  byId("recoveryCancel").addEventListener("click", recoveryCancel);
  byId("recoverInbox").addEventListener("click", () => checkInbox(true));
  setInterval(() => checkInbox(), 15000);
  document.addEventListener("visibilitychange", () => checkInbox());
  byId("refreshManage").addEventListener("click", refreshManagement);
  byId("runReminders").addEventListener("click", runReminders);
  byId("openSummary").addEventListener("click", openSummary);
  all("[data-result-tab]").forEach((button) => {
    button.addEventListener("click", () => setActiveResultTab(button.dataset.resultTab));
  });
  all("[data-nav]").forEach((link) => {
    link.addEventListener("click", (event) => {
      event.preventDefault();
      selectView(link.dataset.nav);
    });
  });
  all("[data-attendee-filter]").forEach((button) => {
    button.addEventListener("click", () => {
      appState.attendeeFilter = button.dataset.attendeeFilter;
      all("[data-attendee-filter]").forEach((item) => item.setAttribute("aria-pressed", item === button ? "true" : "false"));
      renderAttendees();
    });
  });
  byId("attendeeSearch").addEventListener("input", (event) => {
    appState.attendeeSearch = event.target.value;
    renderAttendees();
  });
  window.addEventListener("hashchange", routeFromLocation);
  window.addEventListener("popstate", routeFromLocation);
  [byId("start_at"), byId("end_at")].forEach((field) => field.addEventListener("change", () => {
    const start = byId("start_at").value;
    if (start && !byId("registration_deadline").value) byId("registration_deadline").value = start;
  }));
}

async function boot() {
  defaultSchedule();
  wireEvents();
  await loadCurrentEvent();
  routeFromLocation();
}

boot();
