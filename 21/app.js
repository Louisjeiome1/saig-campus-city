(function () {
  "use strict";

  const api = window.RepurchaseCore;
  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => [...document.querySelectorAll(selector)];
  const views = ["customers", "reminders", "records", "export"];
  let state = null;
  let selectedMemberId = null;
  let currentView = "customers";
  let brokenRawData = "";
  let operationSequence = 0;

  function byId(id) {
    return document.getElementById(id);
  }

  function setFieldError(fieldId, message) {
    const error = byId(`${fieldId}Error`);
    const input = byId(fieldId);
    if (!error || !input) {
      return;
    }
    error.textContent = message || "";
    error.hidden = !message;
    input.setAttribute("aria-invalid", message ? "true" : "false");
  }

  function clearJoinErrors() {
    ["joinNickname", "joinPhone", "joinBirthday"].forEach((fieldId) => {
      setFieldError(fieldId, "");
    });
    byId("joinError").hidden = true;
    byId("joinError").textContent = "";
  }

  function showMessage(message, isError = false) {
    const region = byId("toastRegion");
    region.innerHTML = "";
    const toast = document.createElement("div");
    toast.className = `toast${isError ? " is-error" : ""}`;
    toast.textContent = message;
    region.appendChild(toast);
    window.setTimeout(() => toast.remove(), 3800);
  }

  function formatDateTime(timestamp) {
    return new Intl.DateTimeFormat("zh-CN", {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date(timestamp));
  }

  function formatBirthday(birthday) {
    const [, month, day] = birthday.split("-");
    return `${Number(month)} 月 ${Number(day)} 日`;
  }

  function parseAmountToCents(value) {
    const normalized = String(value ?? "").trim();
    if (!/^\d+(\.\d{1,2})?$/.test(normalized)) {
      throw new api.BusinessError("INVALID_AMOUNT", "请输入有效金额，最多保留两位小数");
    }
    const [whole, fraction = ""] = normalized.split(".");
    return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  }

  function selectedMember() {
    return state ? api.getMember(state, selectedMemberId) : null;
  }

  function ensureOrderOperationId() {
    const field = byId("orderOperationId");
    if (!field.value) {
      field.value = newOperationId("order");
    }
    return field.value;
  }

  function commit(nextState) {
    api.saveState(localStorage, nextState);
    state = nextState;
    render();
  }

  function newOperationId(kind) {
    operationSequence += 1;
    const random = Math.random().toString(36).slice(2, 8);
    return `${kind}_${Date.now().toString(36)}_${operationSequence.toString(36)}_${random}`;
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function renderMemberList() {
    const query = byId("memberSearch").value.trim().toLowerCase();
    const list = byId("memberList");
    list.innerHTML = "";
    const members = state.members.filter(
      (member) =>
        member.nickname.toLowerCase().includes(query) || member.phone.includes(query)
    );
    members.forEach((member) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `member-option${member.id === selectedMemberId ? " is-selected" : ""}`;
      button.dataset.memberId = member.id;
      button.setAttribute("role", "option");
      button.setAttribute("aria-selected", member.id === selectedMemberId ? "true" : "false");
      const consentLabel = member.consent.status === "granted" ? "已授权" : "未授权";
      button.innerHTML = `
        <span class="member-avatar" aria-hidden="true">${escapeHtml(member.nickname.slice(0, 1))}</span>
        <span class="member-option-text">
          <strong>${escapeHtml(member.nickname)}</strong>
          <small>${escapeHtml(api.maskPhone(member.phone))}</small>
        </span>
        <span class="member-option-tag${member.consent.status === "granted" ? "" : " is-muted"}">${consentLabel}</span>`;
      list.appendChild(button);
    });
    byId("memberEmpty").hidden = members.length > 0;
  }

  function renderProfile() {
    const profile = byId("memberProfile");
    const member = selectedMember();
    if (!member) {
      profile.innerHTML = '<p class="empty-state">请选择一位顾客，或办理新顾客入会。</p>';
      return;
    }
    const stats = api.getMemberWindowStats(state, member.id, {
      now: Date.now(),
      days: Number(byId("rangeSelect").value),
    });
    const consent = member.consent;
    const consentBadge = `<span class="consent-badge${consent.status === "granted" ? "" : " is-off"}">${
      consent.status === "granted" ? "已授权提醒" : "未授权提醒"
    }</span>`;
    const unsubscribeButton =
      consent.status === "granted"
        ? '<button class="text-button" id="quickUnsubscribe" type="button">一步退订</button>'
        : "";
    profile.innerHTML = `
      <div class="profile-main">
        <span class="profile-avatar" aria-hidden="true">${escapeHtml(member.nickname.slice(0, 1))}</span>
        <div>
          <div class="profile-name-line">
            <h2>${escapeHtml(member.nickname)}</h2>
            ${consentBadge}
            ${unsubscribeButton}
          </div>
          <p class="profile-meta">
            <span>${escapeHtml(api.maskPhone(member.phone))}</span>
            <span>生日 ${escapeHtml(formatBirthday(member.birthday))}</span>
            <span>${stats.orderCount ? `本期消费 ${stats.orderCount} 次` : "本期暂无消费"}</span>
          </p>
        </div>
      </div>
      <div class="profile-stats">
        <div class="profile-stat"><span>当前积分</span><strong>${api.getPointsBalance(state, member.id)}</strong></div>
        <div class="profile-stat"><span>可用生日券</span><strong>${api.getAvailableCoupons(state, member.id).length}</strong></div>
      </div>`;
    const quickUnsubscribe = byId("quickUnsubscribe");
    if (quickUnsubscribe) {
      quickUnsubscribe.addEventListener("click", toggleConsent);
    }
  }

  function renderOrderForm() {
    const member = selectedMember();
    const form = byId("orderForm");
    const controls = form.querySelectorAll("input, select, button");
    if (!member) {
      controls.forEach((control) => {
        control.disabled = true;
      });
      byId("orderCouponId").value = "";
      byId("couponSelect").innerHTML = '<option value="">不使用生日券</option>';
      updateOrderTotal();
      return;
    }
    controls.forEach((control) => {
      control.disabled = false;
    });
    byId("orderMemberId").value = member.id;
    const coupons = api.getAvailableCoupons(state, member.id);
    byId("couponSelect").innerHTML =
      '<option value="">不使用生日券</option>' +
      coupons
        .map(
          (coupon) =>
            `<option value="${escapeHtml(coupon.id)}">${escapeHtml(coupon.title)} · ${api.formatYuan(
              coupon.faceValueCents
            )} 元</option>`
        )
        .join("");
    const previousCouponId = byId("orderCouponId").value;
    if (previousCouponId && coupons.some((coupon) => coupon.id === previousCouponId)) {
      byId("couponSelect").value = previousCouponId;
    }
    byId("couponHint").textContent = coupons.length
      ? `当前有 ${coupons.length} 张可用生日券，核销后订单实付相应减少。`
      : "当前没有可用生日券，可先领取今年生日券。";
    updateOrderTotal();
  }

  function renderCoupon() {
    const member = selectedMember();
    const detail = byId("couponDetail");
    const button = byId("claimCoupon");
    if (!member) {
      detail.innerHTML = '<div class="empty-coupon">选择顾客后查看生日券</div>';
      button.disabled = true;
      return;
    }
    const year = api.getBenefitYear(Date.now());
    const coupon = state.coupons.find(
      (item) => item.memberId === member.id && item.benefitYear === year
    );
    if (!coupon) {
      detail.innerHTML = `<div class="empty-coupon">${year} 年生日券尚未领取<br />到店消费满 8 元可用，按实付金额累计积分</div>`;
      button.disabled = false;
      button.textContent = "领取今年生日券";
      return;
    }
    const redeemed = coupon.status === "redeemed";
    detail.innerHTML = `
      <div class="coupon-ticket${redeemed ? " is-redeemed" : ""}">
        <div class="coupon-ticket-top">
          <strong>${year} 年生日券 · ${redeemed ? "已核销" : "可使用"}</strong>
          <span>¥${api.formatYuan(coupon.faceValueCents)}</span>
        </div>
        <p>${
          redeemed
            ? `于 ${formatDateTime(coupon.redeemedAt)} 在订单中抵扣`
            : "下次记录消费时选择这张券即可抵扣"
        }</p>
      </div>`;
    button.disabled = true;
    button.textContent = "本年度生日券已领取";
  }

  function renderRecords() {
    const member = selectedMember();
    if (!member) {
      byId("pointsBalance").textContent = "0";
      byId("ledgerTable").innerHTML = '<tr><td colspan="3" class="table-empty">请选择顾客</td></tr>';
      byId("orderHistory").innerHTML = '<p class="empty-state">请选择顾客</p>';
      return;
    }
    byId("pointsBalance").textContent = String(api.getPointsBalance(state, member.id));
    const ledger = api.getMemberLedger(state, member.id);
    byId("ledgerTable").innerHTML = ledger.length
      ? ledger
          .map(
            (entry) => `<tr>
              <td>${formatDateTime(entry.createdAt)}</td>
              <td class="points-delta">${entry.pointsDelta >= 0 ? "+" : ""}${entry.pointsDelta}</td>
              <td>${escapeHtml(entry.memo)}</td>
            </tr>`
          )
          .join("")
      : '<tr><td colspan="3" class="table-empty">暂无积分记录，完成消费后会自动入账</td></tr>';
    const orders = api.getMemberOrders(state, member.id);
    byId("orderHistory").innerHTML = orders.length
      ? orders
          .map(
            (order) => `<div class="history-order">
              <div class="history-order-top"><strong>¥${api.formatYuan(order.paidCents)}</strong><span>+${order.pointsEarned} 积分</span></div>
              <p>${formatDateTime(order.occurredAt)}${
                order.discountCents ? ` · 生日券抵扣 ¥${api.formatYuan(order.discountCents)}` : ""
              }</p>
            </div>`
          )
          .join("")
      : '<p class="empty-state">暂无消费记录</p>';
  }

  function getConsentText(consent) {
    if (consent.status === "granted") {
      return `已于 ${formatDateTime(consent.grantedAt)} 自愿授权。只在本机生成提醒预览，可随时一步撤回。`;
    }
    if (consent.status === "withdrawn") {
      return `已于 ${formatDateTime(consent.withdrawnAt)} 退订。未重新授权前，不会生成任何提醒。`;
    }
    return "尚未授权到店提醒。未授权期间不会生成任何提醒。";
  }

  function renderReminders() {
    const member = selectedMember();
    const card = byId("consentCard");
    const eligible = state.members.filter(
      (item) => item.status === "active" && item.consent.status === "granted"
    );
    byId("eligibleCount").textContent = String(eligible.length);
    if (!member) {
      card.innerHTML = '<p class="empty-state">请先选择顾客</p>';
      byId("consentLog").innerHTML = "";
      return;
    }
    const consent = member.consent;
    const action =
      consent.status === "granted"
        ? '<button class="button button-danger-quiet" id="toggleConsent" type="button">一步退订提醒</button>'
        : '<button class="button button-primary" id="toggleConsent" type="button">重新授权提醒</button>';
    card.innerHTML = `
      <div class="consent-card">
        <h3>${escapeHtml(member.nickname)}</h3>
        <p>${getConsentText(consent)}</p>
        ${action}
      </div>`;
    byId("toggleConsent").addEventListener("click", toggleConsent);
    const history = state.audit
      .filter(
        (entry) =>
          entry.memberId === member.id &&
          ["join", "consent_withdrawn", "consent_renewed"].includes(entry.type)
      )
      .sort((left, right) => right.createdAt - left.createdAt);
    byId("consentLog").innerHTML = history.length
      ? history
          .map(
            (entry) =>
              `<li class="${entry.type === "consent_withdrawn" ? "is-off" : ""}"><strong>${formatDateTime(
                entry.createdAt
              )}</strong>${escapeHtml(entry.detail)}</li>`
          )
          .join("")
      : "<li><strong>暂无记录</strong>授权变更会显示在这里</li>";
  }

  function renderNotifications() {
    const notifications = [...state.notifications].sort(
      (left, right) => right.createdAt - left.createdAt
    );
    byId("notificationLog").innerHTML = notifications.length
      ? notifications
          .slice(0, 8)
          .map((notification) => {
            const member = api.getMember(state, notification.memberId);
            return `<tr>
              <td>${formatDateTime(notification.createdAt)}</td>
              <td>${escapeHtml(member ? member.nickname : "顾客已移除")}</td>
              <td>本机预览 · 未发送</td>
            </tr>`;
          })
          .join("")
      : '<tr><td colspan="3" class="table-empty">还没有生成过本机提醒</td></tr>';
  }

  function renderReminderPreview() {
    const dateKey = api.localDateKey(Date.now());
    const todaysNotifications = state.notifications.filter(
      (notification) =>
        notification.operationId === `reminder_preview:${dateKey}:${notification.memberId}`
    );
    const preview = byId("reminderPreview");
    if (!todaysNotifications.length) {
      preview.innerHTML = `<div class="reminder-empty">
        <span aria-hidden="true">✉</span>
        <p>点击“预览今日提醒”生成本地通知，列表只显示已授权顾客。</p>
      </div>`;
      return;
    }
    preview.innerHTML = `<div class="reminder-preview-card">
      <strong>今日已为 ${todaysNotifications.length} 位授权顾客生成提醒</strong>
      <p>陶仙居会员提醒：您的积分可在下次到店时使用。</p>
      <small>仅保存在本机，不会发送短信、微信或电话</small>
    </div>`;
  }

  function renderBackupStats() {
    const granted = state.members.filter((member) => member.consent.status === "granted").length;
    byId("backupStats").innerHTML = `
      <div class="backup-stat"><span>顾客</span><strong>${state.members.length}</strong></div>
      <div class="backup-stat"><span>消费订单</span><strong>${state.orders.length}</strong></div>
      <div class="backup-stat"><span>授权提醒</span><strong>${granted}</strong></div>
      <div class="backup-stat"><span>积分流水</span><strong>${state.ledger.length}</strong></div>`;
  }

  function renderSummary() {
    const days = Number(byId("rangeSelect").value);
    const summary = api.getRepurchaseSummary(state, { now: Date.now(), days });
    byId("repurchaseRate").textContent = summary.rate.toFixed(1);
    byId("windowOrders").textContent = String(summary.orderCount);
    byId("buyingMembers").textContent = String(summary.buyingMemberCount);
    byId("repeatMembers").textContent = String(summary.repeatMemberCount);
    byId("rateExplanation").textContent = summary.buyingMemberCount
      ? `${summary.repeatMemberCount} 位复购会员 ÷ ${summary.buyingMemberCount} 位有消费会员，共 ${summary.orderCount} 笔订单`
      : "这个时间范围内还没有消费，记录一笔到店消费后自动计算";
    byId("rateExplanation").title = `订单口径复购率：${summary.repeatOrderRate.toFixed(
      1
    )}%（${summary.repeatOrderCount} 笔再次消费 ÷ ${summary.orderCount} 笔窗口内订单）`;
  }

  function updateOrderTotal() {
    const payable = byId("orderPayable");
    try {
      const amountCents = parseAmountToCents(byId("orderAmount").value);
      const coupon = state.coupons.find((item) => item.id === byId("couponSelect").value);
      const payableCents = amountCents - (coupon ? coupon.faceValueCents : 0);
      payable.textContent = (payableCents / 100).toFixed(2);
    } catch (error) {
      payable.textContent = "0.00";
    }
  }

  function render() {
    if (!state) {
      return;
    }
    if (selectedMemberId && !api.getMember(state, selectedMemberId)) {
      selectedMemberId = null;
    }
    renderMemberList();
    renderProfile();
    renderOrderForm();
    renderCoupon();
    renderRecords();
    renderReminders();
    renderNotifications();
    renderReminderPreview();
    renderBackupStats();
    renderSummary();
    $$(".view-tab").forEach((tab) => {
      const active = tab.dataset.view === currentView;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", active ? "true" : "false");
    });
    $$("[data-view-panel]").forEach((panel) => {
      panel.hidden = panel.dataset.viewPanel !== currentView;
    });
  }

  function switchView(view) {
    if (!views.includes(view)) {
      return;
    }
    currentView = view;
    if (!selectedMemberId) {
      selectedMemberId = state.members[0] ? state.members[0].id : null;
    }
    render();
  }

  function selectMember(memberId) {
    if (!api.getMember(state, memberId)) {
      return;
    }
    selectedMemberId = memberId;
    byId("orderCouponId").value = "";
    byId("orderOperationId").value = "";
    render();
  }

  function toggleConsent() {
    const member = selectedMember();
    if (!member) {
      return;
    }
    if (member.consent.status === "granted") {
      const result = api.withdrawConsent(state, { memberId: member.id, now: Date.now() });
      if (result.duplicate) {
        render();
        return;
      }
      commit(result.state);
      showMessage(`已为 ${member.nickname} 一步退订，提醒授权已撤回`);
      return;
    }
    const result = api.renewConsent(state, { memberId: member.id, now: Date.now() });
    if (result.duplicate) {
      render();
      return;
    }
    commit(result.state);
    showMessage(`已为 ${member.nickname} 重新授权提醒`);
  }

  function openJoin() {
    byId("joinForm").reset();
    clearJoinErrors();
    byId("joinDialog").showModal();
  }

  function closeJoin() {
    byId("joinDialog").close();
  }

  function handleJoin(event) {
    event.preventDefault();
    clearJoinErrors();
    const nickname = byId("joinNickname").value.trim();
    const phone = byId("joinPhone").value;
    const birthday = byId("joinBirthday").value;
    const consent = byId("joinConsent").checked;
    let hasError = false;
    if (!nickname) {
      setFieldError("joinNickname", "请填写昵称");
      hasError = true;
    }
    if (!phone) {
      setFieldError("joinPhone", "请填写手机号");
      hasError = true;
    }
    if (!birthday) {
      setFieldError("joinBirthday", "请选择生日");
      hasError = true;
    }
    if (hasError) {
      byId("joinError").textContent = "请补全必填信息，提醒授权可以不勾选。";
      byId("joinError").hidden = false;
      return;
    }
    try {
      const result = api.joinMember(state, {
        nickname,
        phone,
        birthday,
        consent,
        now: Date.now(),
      });
      commit(result.state);
      selectedMemberId = result.member.id;
      render();
      byId("joinDialog").close();
      byId("memberSearch").value = "";
      showMessage(
        consent
          ? `${nickname} 已一步入会，并自愿授权提醒`
          : `${nickname} 已一步入会，未授权提醒，不会生成提醒`
      );
    } catch (error) {
      handleBusinessError(error, "joinError");
    }
  }

  function handleBusinessError(error, errorId) {
    const message =
      error instanceof api.BusinessError
        ? error.message
        : "操作没有完成，请重试；若仍失败，请导出数据备份";
    const target = errorId ? byId(errorId) : null;
    if (target) {
      target.textContent = message;
      target.hidden = false;
    } else {
      showMessage(message, true);
    }
  }

  function handleOrder(event) {
    event.preventDefault();
    const member = selectedMember();
    if (!member) {
      return;
    }
    byId("orderError").hidden = true;
    setFieldError("orderAmount", "");
    let amountCents;
    try {
      amountCents = parseAmountToCents(byId("orderAmount").value);
    } catch (error) {
      setFieldError("orderAmount", error.message);
      byId("orderAmount").focus();
      return;
    }
    const couponId = byId("couponSelect").value || null;
    byId("orderCouponId").value = couponId || "";
    try {
      const result = api.recordOrder(state, {
        memberId: member.id,
        amountCents,
        couponId,
        operationId: ensureOrderOperationId(),
      });
      if (result.duplicate) {
        showMessage("这笔消费已经入账，没有重复记账");
        return;
      }
      commit(result.state);
      byId("orderAmount").value = "";
      byId("orderCouponId").value = "";
      byId("orderOperationId").value = "";
      byId("couponSelect").value = "";
      updateOrderTotal();
      showMessage(
        couponId
          ? `消费已入账，生日券核销成功，实付 ${api.formatYuan(result.order.paidCents)} 元`
          : `消费已入账，实付 ${api.formatYuan(result.order.paidCents)} 元`
      );
    } catch (error) {
      handleBusinessError(error, "orderError");
    }
  }

  function handleCoupon() {
    const member = selectedMember();
    if (!member) {
      return;
    }
    byId("couponError").hidden = true;
    try {
      const result = api.claimBirthdayCoupon(state, {
        memberId: member.id,
        operationId: newOperationId("claim"),
        now: Date.now(),
      });
      if (!result.duplicate) {
        commit(result.state);
        showMessage(`${member.nickname} 的今年生日券已领取，可在记消费时抵扣 8 元`);
      }
    } catch (error) {
      handleBusinessError(error, "couponError");
    }
  }

  function downloadJson(name, content) {
    const anchor = document.createElement("a");
    anchor.href = URL.createObjectURL(
      new Blob([content], { type: "application/json;charset=utf-8" })
    );
    anchor.download = name;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(anchor.href), 1000);
  }

  function exportData() {
    downloadJson(
      `taoxianju-members-${api.localDateKey(Date.now())}.json`,
      api.exportState(state)
    );
  }

  function clearLocalData() {
    if (!window.confirm("确定清空本机数据吗？清空前请确认已经导出备份。")) {
      return;
    }
    try {
      api.clearState(localStorage);
      window.location.reload();
    } catch (error) {
      showMessage("清除失败，请检查浏览器存储权限后重试", true);
    }
  }

  function resetDemo() {
    if (!window.confirm("重置会覆盖当前顾客、订单和提醒记录，确定继续吗？")) {
      return;
    }
    try {
      api.saveState(localStorage, api.createDemoState());
      window.location.reload();
    } catch (error) {
      showMessage("重置失败，请检查浏览器存储权限后重试", true);
    }
  }

  function handleBrokenStorage() {
    byId("storageNotice").hidden = false;
    $$("main .shop-panel, main .view-tabs, main [data-view-panel]").forEach((element) => {
      element.style.pointerEvents = "none";
      element.style.opacity = "0.45";
    });
  }

  function initialize() {
    try {
      const loaded = api.loadState(localStorage);
      if (!loaded.ok) {
        brokenRawData = localStorage.getItem(api.STORAGE_KEY) || "";
        handleBrokenStorage();
        return;
      }
      if (!loaded.state) {
        state = api.createDemoState();
        api.saveState(localStorage, state);
      } else {
        state = loaded.state;
      }
      selectedMemberId = state.members[0] ? state.members[0].id : null;
      render();
    } catch (error) {
      brokenRawData = localStorage.getItem(api.STORAGE_KEY) || "";
      handleBrokenStorage();
    }
  }

  byId("joinForm").addEventListener("submit", handleJoin);
  byId("orderForm").addEventListener("submit", handleOrder);
  byId("claimCoupon").addEventListener("click", handleCoupon);
  byId("openJoin").addEventListener("click", openJoin);
  byId("openJoinSecondary").addEventListener("click", openJoin);
  byId("closeJoin").addEventListener("click", closeJoin);
  byId("cancelJoin").addEventListener("click", closeJoin);
  byId("joinDialog").addEventListener("click", (event) => {
    if (event.target === byId("joinDialog")) {
      closeJoin();
    }
  });
  byId("memberList").addEventListener("click", (event) => {
    const option = event.target.closest("[data-member-id]");
    if (option) {
      selectMember(option.dataset.memberId);
    }
  });
  byId("memberSearch").addEventListener("input", renderMemberList);
  $$(".view-tab").forEach((tab) => {
    tab.addEventListener("click", () => switchView(tab.dataset.view));
  });
  byId("rangeSelect").addEventListener("change", render);
  byId("orderAmount").addEventListener("input", () => {
    setFieldError("orderAmount", "");
    byId("orderOperationId").value = "";
    updateOrderTotal();
  });
  byId("couponSelect").addEventListener("change", () => {
    byId("orderCouponId").value = byId("couponSelect").value;
    byId("orderOperationId").value = "";
    updateOrderTotal();
  });
  byId("previewReminders").addEventListener("click", () => {
    try {
      const result = api.previewNotifications(state, { now: Date.now() });
      if (!result.created.length) {
        renderReminderPreview();
        showMessage("当前没有新的授权顾客可生成提醒");
        return;
      }
      commit(result.state);
      renderReminderPreview();
      showMessage(`已在本机生成 ${result.created.length} 条提醒预览，未向任何外部渠道发送`);
    } catch (error) {
      handleBusinessError(error);
    }
  });
  byId("resetDemo").addEventListener("click", resetDemo);
  byId("exportData").addEventListener("click", exportData);
  byId("clearData").addEventListener("click", clearLocalData);
  byId("exportBroken").addEventListener("click", () => {
    downloadJson("taoxianju-broken-data.json", brokenRawData || "{}");
  });
  byId("discardBroken").addEventListener("click", () => {
    if (!window.confirm("确定丢弃损坏的本机数据并重新开始吗？建议先导出原始数据。")) {
      return;
    }
    try {
      api.clearState(localStorage);
      window.location.reload();
    } catch (error) {
      showMessage("清除失败，请检查浏览器存储权限后重试", true);
    }
  });

  initialize();
})();
