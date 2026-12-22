(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.RepurchaseCore = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const SCHEMA_VERSION = 1;
  const STORAGE_KEY = "saig21.repurchase.v1";
  const DAY_MS = 24 * 60 * 60 * 1000;
  const COUPON_FACE_VALUE_CENTS = 800;
  const MAX_ORDER_CENTS = 1000000;

  class BusinessError extends Error {
    constructor(code, message) {
      super(message);
      this.name = "BusinessError";
      this.code = code;
    }
  }

  function assert(condition, code, message) {
    if (!condition) {
      throw new BusinessError(code, message);
    }
  }

  function isNonNegativeInteger(value) {
    return Number.isSafeInteger(value) && value >= 0;
  }

  function localDateKey(timestamp) {
    const date = new Date(timestamp);
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  function makeIdFactory(now) {
    let sequence = 0;
    const prefix = now.toString(36);
    return function nextId(kind) {
      sequence += 1;
      const random = Math.random().toString(36).slice(2, 8);
      return `${kind}_${prefix}_${sequence.toString(36)}_${random}`;
    };
  }

  function createId(kind) {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return `${kind}_${crypto.randomUUID().replace(/-/g, "")}`;
    }
    return `${kind}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  }

  function normalizePhone(value) {
    return String(value ?? "").replace(/[\s-]/g, "");
  }

  function validatePhone(phone) {
    assert(/^1[3-9]\d{9}$/.test(phone), "INVALID_PHONE", "请输入 11 位中国大陆手机号");
  }

  function validateNickname(nickname) {
    const value = String(nickname ?? "").trim();
    assert(value.length >= 1 && value.length <= 20, "INVALID_NICKNAME", "昵称需为 1 至 20 个字符");
    assert(!/[\u0000-\u001f\u007f]/.test(value), "INVALID_NICKNAME", "昵称不能包含控制字符");
    return value;
  }

  function isValidBirthday(value, now) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value ?? ""))) {
      return false;
    }
    const birthday = new Date(`${value}T00:00:00`);
    if (Number.isNaN(birthday.getTime())) {
      return false;
    }
    const today = new Date(now);
    birthday.setHours(0, 0, 0, 0);
    today.setHours(0, 0, 0, 0);
    return birthday.getFullYear() >= 1900 && birthday.getTime() <= today.getTime();
  }

  function createConsent(granted, now, source) {
    return granted
      ? {
          status: "granted",
          grantedAt: now,
          withdrawnAt: null,
          source,
        }
      : {
          status: "not_granted",
          grantedAt: null,
          withdrawnAt: null,
          source,
        };
  }

  function createDemoState(now = Date.now()) {
    const idFactory = makeIdFactory(now);
    const members = [];
    const orders = [];
    const ledger = [];
    const coupons = [];

    function addMember({ suffix, nickname, phone, birthday, joinedDaysAgo, consent, points }) {
      const member = {
        id: `m_demo_${suffix}`,
        nickname,
        phone,
        birthday,
        joinedAt: now - joinedDaysAgo * DAY_MS,
        status: "active",
        consent,
      };
      members.push(member);
      return member;
    }

    function addOrder(member, { daysAgo, amountCents, couponId = null, discountCents = 0 }) {
      const orderId = `o_demo_${member.id.slice(-2)}_${orders.length + 1}`;
      const paidCents = amountCents - discountCents;
      const pointsEarned = Math.floor(paidCents / 100);
      orders.push({
        id: orderId,
        memberId: member.id,
        amountCents,
        discountCents,
        paidCents,
        pointsEarned,
        couponId,
        occurredAt: now - daysAgo * DAY_MS,
        operationId: `seed_order_${orderId}`,
        createdAt: now - daysAgo * DAY_MS,
      });
      ledger.push({
        id: `l_demo_${orders.length}`,
        memberId: member.id,
        type: "earn",
        pointsDelta: pointsEarned,
        orderId,
        operationId: `seed_order_${orderId}`,
        memo: discountCents ? "消费入账，生日券已抵扣" : "消费入账",
        createdAt: now - daysAgo * DAY_MS,
      });
      return pointsEarned;
    }

    const lin = addMember({
      suffix: "01",
      nickname: "林阿姨",
      phone: "13800000101",
      birthday: "1968-03-18",
      joinedDaysAgo: 62,
      consent: createConsent(true, now - 61 * DAY_MS, "sample_history"),
      points: 0,
    });
    addOrder(lin, { daysAgo: 25, amountCents: 2800 });
    addOrder(lin, { daysAgo: 12, amountCents: 3500 });
    addOrder(lin, { daysAgo: 2, amountCents: 4200 });
    coupons.push({
      id: "c_demo_lin",
      memberId: lin.id,
      type: "birthday",
      title: "生日券",
      faceValueCents: COUPON_FACE_VALUE_CENTS,
      benefitYear: new Date(now).getFullYear(),
      status: "issued",
      claimedAt: now - 3 * DAY_MS,
      claimOperationId: "seed_coupon_lin",
      redeemedAt: null,
      orderId: null,
    });

    const zhou = addMember({
      suffix: "02",
      nickname: "小周",
      phone: "13800000102",
      birthday: "1994-11-02",
      joinedDaysAgo: 18,
      consent: createConsent(true, now - 17 * DAY_MS, "sample_history"),
      points: 0,
    });
    addOrder(zhou, { daysAgo: 3, amountCents: 2800 });

    const chen = addMember({
      suffix: "03",
      nickname: "陈叔",
      phone: "13800000103",
      birthday: "1959-08-26",
      joinedDaysAgo: 70,
      consent: {
        status: "withdrawn",
        grantedAt: now - 69 * DAY_MS,
        withdrawnAt: now - 4 * DAY_MS,
        source: "sample_history",
      },
      points: 0,
    });
    addOrder(chen, { daysAgo: 8, amountCents: 3200 });
    addOrder(chen, { daysAgo: 1, amountCents: 2600 });

    addMember({
      suffix: "04",
      nickname: "王女士",
      phone: "13800000104",
      birthday: "1983-05-06",
      joinedDaysAgo: 10,
      consent: createConsent(true, now - 9 * DAY_MS, "sample_history"),
      points: 0,
    });

    const jie = addMember({
      suffix: "05",
      nickname: "阿杰",
      phone: "13800000105",
      birthday: "1990-07-21",
      joinedDaysAgo: 45,
      consent: createConsent(true, now - 44 * DAY_MS, "sample_history"),
      points: 0,
    });
    addOrder(jie, { daysAgo: 20, amountCents: 3500 });
    const jieCouponOrder = addOrder(jie, {
      daysAgo: 9,
      amountCents: 3600,
      couponId: "c_demo_jie",
      discountCents: COUPON_FACE_VALUE_CENTS,
    });
    addOrder(jie, { daysAgo: 5, amountCents: 4200 });
    coupons.push({
      id: "c_demo_jie",
      memberId: jie.id,
      type: "birthday",
      title: "生日券",
      faceValueCents: COUPON_FACE_VALUE_CENTS,
      benefitYear: new Date(now).getFullYear(),
      status: "redeemed",
      claimedAt: now - 12 * DAY_MS,
      claimOperationId: "seed_coupon_jie",
      redeemedAt: now - 9 * DAY_MS,
      orderId: "o_demo_05_2",
    });

    const liu = addMember({
      suffix: "06",
      nickname: "刘奶奶",
      phone: "13800000106",
      birthday: "1946-01-12",
      joinedDaysAgo: 88,
      consent: createConsent(false, now, "sample_history"),
      points: 0,
    });
    addOrder(liu, { daysAgo: 40, amountCents: 3000 });

    const man = addMember({
      suffix: "07",
      nickname: "小满",
      phone: "13800000107",
      birthday: "1999-09-09",
      joinedDaysAgo: 30,
      consent: createConsent(true, now - 29 * DAY_MS, "sample_history"),
      points: 0,
    });
    addOrder(man, { daysAgo: 15, amountCents: 2800 });
    addOrder(man, { daysAgo: 6, amountCents: 3200 });

    const zhao = addMember({
      suffix: "08",
      nickname: "老赵",
      phone: "13800000108",
      birthday: "1972-12-08",
      joinedDaysAgo: 8,
      consent: createConsent(false, now, "sample_history"),
      points: 0,
    });
    addOrder(zhao, { daysAgo: 2, amountCents: 2500 });

    return {
      schemaVersion: SCHEMA_VERSION,
      revision: 0,
      createdAt: now,
      updatedAt: now,
      members,
      orders,
      ledger,
      coupons,
      notifications: [],
      audit: [],
    };
  }

  function cloneState(state) {
    return JSON.parse(JSON.stringify(state));
  }

  function bump(state) {
    state.revision += 1;
    state.updatedAt = Date.now();
    return state;
  }

  function pushAudit(state, now, type, memberId, detail) {
    state.audit.push({
      id: createId("audit"),
      type,
      memberId,
      detail,
      createdAt: now,
    });
  }

  function getMember(state, memberId) {
    return state.members.find((member) => member.id === memberId) || null;
  }

  function requireMember(state, memberId) {
    const member = getMember(state, memberId);
    assert(member, "MEMBER_NOT_FOUND", "没有找到这位顾客");
    assert(member.status === "active", "MEMBER_INACTIVE", "这位顾客的会员账户已停用");
    return member;
  }

  function joinMember(state, input) {
    const now = input.now ?? Date.now();
    const nickname = validateNickname(input.nickname);
    const phone = normalizePhone(input.phone);
    validatePhone(phone);
    assert(isValidBirthday(input.birthday, now), "INVALID_BIRTHDAY", "请选择有效的生日日期");
    assert(typeof input.consent === "boolean", "INVALID_CONSENT", "请明确是否接收提醒");
    assert(
      !state.members.some((member) => member.phone === phone),
      "DUPLICATE_PHONE",
      "这个手机号已办理会员，请直接选择该顾客"
    );

    const member = {
      id: createId("member"),
      nickname,
      phone,
      birthday: input.birthday,
      joinedAt: now,
      status: "active",
      consent: createConsent(input.consent, now, "join"),
    };
    const next = cloneState(state);
    next.members.unshift(member);
    pushAudit(next, now, "join", member.id, input.consent ? "入会并自愿授权提醒" : "入会，未授权提醒");
    next.revision += 1;
    next.updatedAt = now;
    return { state: next, member };
  }

  function withdrawConsent(state, input) {
    const now = input.now ?? Date.now();
    const member = requireMember(state, input.memberId);
    if (member.consent.status === "withdrawn") {
      return { state, member, duplicate: true };
    }
    const next = cloneState(state);
    const nextMember = getMember(next, member.id);
    nextMember.consent = {
      status: "withdrawn",
      grantedAt: nextMember.consent.grantedAt,
      withdrawnAt: now,
      source: nextMember.consent.source,
    };
    const removed = next.notifications.filter((notification) => notification.memberId === member.id).length;
    next.notifications = next.notifications.filter((notification) => notification.memberId !== member.id);
    pushAudit(next, now, "consent_withdrawn", member.id, "顾客一步退订，撤回提醒授权");
    next.revision += 1;
    next.updatedAt = now;
    return { state: next, member: nextMember, removedNotifications: removed };
  }

  function renewConsent(state, input) {
    const now = input.now ?? Date.now();
    const member = requireMember(state, input.memberId);
    if (member.consent.status === "granted") {
      return { state, member, duplicate: true };
    }
    const next = cloneState(state);
    const nextMember = getMember(next, member.id);
    nextMember.consent = {
      status: "granted",
      grantedAt: now,
      withdrawnAt: null,
      source: "renew",
    };
    pushAudit(next, now, "consent_renewed", member.id, "顾客明确重新授权提醒");
    next.revision += 1;
    next.updatedAt = now;
    return { state: next, member: nextMember };
  }

  function getPointsBalance(state, memberId) {
    return state.ledger
      .filter((entry) => entry.memberId === memberId)
      .reduce((total, entry) => total + entry.pointsDelta, 0);
  }

  function getMemberOrders(state, memberId) {
    return state.orders
      .filter((order) => order.memberId === memberId)
      .sort((left, right) => right.occurredAt - left.occurredAt);
  }

  function getMemberLedger(state, memberId) {
    return state.ledger
      .filter((entry) => entry.memberId === memberId)
      .sort((left, right) => right.createdAt - left.createdAt);
  }

  function getAvailableCoupons(state, memberId) {
    return state.coupons.filter(
      (coupon) => coupon.memberId === memberId && coupon.status === "issued"
    );
  }

  function getBenefitYear(now) {
    return new Date(now).getFullYear();
  }

  function hasBirthdayCouponForYear(state, memberId, year) {
    return state.coupons.some(
      (coupon) => coupon.memberId === memberId && coupon.benefitYear === year
    );
  }

  function claimBirthdayCoupon(state, input) {
    const now = input.now ?? Date.now();
    const member = requireMember(state, input.memberId);
    const operationId = String(input.operationId || "").trim();
    assert(operationId.length > 0, "INVALID_OPERATION", "缺少领取操作标识，请重试");
    const existingClaim = state.coupons.find(
      (coupon) => coupon.memberId === member.id && coupon.claimOperationId === operationId
    );
    if (existingClaim) {
      return { state, coupon: existingClaim, duplicate: true };
    }
    const year = getBenefitYear(now);
    const existingYearCoupon = state.coupons.find(
      (coupon) => coupon.memberId === member.id && coupon.benefitYear === year
    );
    assert(
      !existingYearCoupon || existingYearCoupon.claimOperationId === operationId,
      "COUPON_ALREADY_CLAIMED",
      `${year} 年生日券已经领取，每位会员每年限领一张`
    );

    const next = cloneState(state);
    const coupon = {
      id: createId("coupon"),
      memberId: member.id,
      type: "birthday",
      title: "生日券",
      faceValueCents: COUPON_FACE_VALUE_CENTS,
      benefitYear: year,
      status: "issued",
      claimedAt: now,
      claimOperationId: operationId,
      redeemedAt: null,
      orderId: null,
    };
    next.coupons.push(coupon);
    pushAudit(next, now, "coupon_claimed", member.id, `领取 ${year} 年 8 元生日券`);
    next.revision += 1;
    next.updatedAt = now;
    return { state: next, coupon };
  }

  function recordOrder(state, input) {
    const now = input.now ?? Date.now();
    const member = requireMember(state, input.memberId);
    const operationId = String(input.operationId || "").trim();
    assert(operationId.length > 0, "INVALID_OPERATION", "缺少订单操作标识，请重试");
    assert(isNonNegativeInteger(input.amountCents), "INVALID_AMOUNT", "订单金额必须是整数分");
    assert(input.amountCents > 0, "INVALID_AMOUNT", "订单金额需大于 0 元");
    assert(input.amountCents <= MAX_ORDER_CENTS, "INVALID_AMOUNT", "单笔订单不能超过 10000 元");

    const existingOrder = state.orders.find((order) => order.operationId === operationId);
    if (existingOrder) {
      const sameRequest =
        existingOrder.memberId === member.id &&
        existingOrder.amountCents === input.amountCents &&
        existingOrder.couponId === (input.couponId || null);
      assert(
        sameRequest,
        "IDEMPOTENCY_CONFLICT",
        "这个订单操作标识已用于另一笔消费，请刷新后重试"
      );
      return { state, order: existingOrder, duplicate: true };
    }

    let coupon = null;
    if (input.couponId) {
      coupon = state.coupons.find((item) => item.id === input.couponId) || null;
      assert(coupon, "COUPON_NOT_FOUND", "没有找到这张生日券");
      assert(coupon.memberId === member.id, "COUPON_NOT_OWNED", "这张生日券不属于当前顾客");
      assert(coupon.status === "issued", "COUPON_ALREADY_REDEEMED", "这张生日券已经核销");
      assert(
        input.amountCents >= coupon.faceValueCents,
        "COUPON_EXCEEDS_ORDER",
        `订单金额需不少于券面 ${formatYuan(coupon.faceValueCents)} 元`
      );
    }

    const discountCents = coupon ? coupon.faceValueCents : 0;
    const paidCents = input.amountCents - discountCents;
    const pointsEarned = Math.floor(paidCents / 100);
    const next = cloneState(state);
    const order = {
      id: createId("order"),
      memberId: member.id,
      amountCents: input.amountCents,
      discountCents,
      paidCents,
      pointsEarned,
      couponId: coupon ? coupon.id : null,
      occurredAt: now,
      operationId,
      createdAt: now,
    };
    next.orders.unshift(order);
    next.ledger.push({
      id: createId("ledger"),
      memberId: member.id,
      type: "earn",
      pointsDelta: pointsEarned,
      orderId: order.id,
      operationId,
      memo: coupon ? "消费入账，生日券已抵扣" : "消费入账",
      createdAt: now,
    });
    if (coupon) {
      const nextCoupon = next.coupons.find((item) => item.id === coupon.id);
      nextCoupon.status = "redeemed";
      nextCoupon.redeemedAt = now;
      nextCoupon.orderId = order.id;
    }
    pushAudit(next, now, "order", member.id, `消费 ${formatYuan(order.paidCents)} 元，入账 ${pointsEarned} 积分`);
    next.revision += 1;
    next.updatedAt = now;
    return { state: next, order, coupon };
  }

  function previewNotifications(state, input) {
    const now = input.now ?? Date.now();
    const dateKey = input.dateKey || localDateKey(now);
    const next = cloneState(state);
    const created = [];

    for (const member of next.members) {
      if (member.status !== "active" || member.consent.status !== "granted") {
        continue;
      }
      const operationId = `reminder_preview:${dateKey}:${member.id}`;
      if (next.notifications.some((notification) => notification.operationId === operationId)) {
        continue;
      }
      const notification = {
        id: createId("notification"),
        memberId: member.id,
        operationId,
        channel: "local_demo",
        status: "ready",
        content: "陶仙居会员提醒：您的积分可在下次到店时使用。",
        createdAt: now,
      };
      next.notifications.unshift(notification);
      created.push(notification);
    }

    if (created.length === 0) {
      return { state, created: [] };
    }
    pushAudit(next, now, "notification_preview", null, `在本机生成 ${created.length} 条提醒预览，未发送`);
    next.revision += 1;
    next.updatedAt = now;
    return { state: next, created };
  }

  function getRepurchaseSummary(state, input) {
    const now = input.now ?? Date.now();
    const days = input.days ?? 30;
    assert([7, 30, 90].includes(days), "INVALID_RANGE", "统计范围需为 7、30 或 90 天");
    const start = now - days * DAY_MS;
    const orders = state.orders.filter((order) => order.occurredAt >= start && order.occurredAt <= now);
    const countsByMember = new Map();
    const spendByMember = new Map();
    for (const order of orders) {
      countsByMember.set(order.memberId, (countsByMember.get(order.memberId) || 0) + 1);
      spendByMember.set(
        order.memberId,
        (spendByMember.get(order.memberId) || 0) + order.paidCents
      );
    }
    const buyingMemberIds = [...countsByMember.keys()];
    const repeatMemberIds = buyingMemberIds.filter((memberId) => countsByMember.get(memberId) >= 2);
    const rate = buyingMemberIds.length
      ? (repeatMemberIds.length / buyingMemberIds.length) * 100
      : 0;
    const repeatOrderCount = Math.max(0, orders.length - buyingMemberIds.length);
    const repeatOrderRate = orders.length ? (repeatOrderCount / orders.length) * 100 : 0;

    return {
      days,
      start,
      end: now,
      orderCount: orders.length,
      buyingMemberCount: buyingMemberIds.length,
      repeatMemberCount: repeatMemberIds.length,
      repeatOrderCount,
      rate,
      repeatOrderRate,
      memberIds: buyingMemberIds,
      countsByMember,
      spendByMember,
      orders,
    };
  }

  function getMemberWindowStats(state, memberId, input) {
    const summary = getRepurchaseSummary(state, input);
    return {
      orderCount: summary.countsByMember.get(memberId) || 0,
      spendCents: summary.spendByMember.get(memberId) || 0,
      isRepeat: (summary.countsByMember.get(memberId) || 0) >= 2,
    };
  }

  function formatYuan(cents) {
    const value = cents / 100;
    return Number.isInteger(value) ? String(value) : value.toFixed(2);
  }

  function maskPhone(phone) {
    return `${phone.slice(0, 3)}****${phone.slice(-4)}`;
  }

  function validateState(state) {
    try {
      assert(state && typeof state === "object", "INVALID_STATE", "数据格式不正确");
      assert(state.schemaVersion === SCHEMA_VERSION, "INVALID_STATE", "数据版本不受支持");
      assert(Array.isArray(state.members), "INVALID_STATE", "会员数据缺失");
      assert(Array.isArray(state.orders), "INVALID_STATE", "订单数据缺失");
      assert(Array.isArray(state.ledger), "INVALID_STATE", "积分流水缺失");
      assert(Array.isArray(state.coupons), "INVALID_STATE", "券数据缺失");
      assert(Array.isArray(state.notifications), "INVALID_STATE", "提醒数据缺失");
      assert(Number.isSafeInteger(state.revision), "INVALID_STATE", "数据修订号不正确");

      const memberIds = new Set();
      const phones = new Set();
      for (const member of state.members) {
        assert(typeof member.id === "string" && member.id, "INVALID_STATE", "会员编号缺失");
        assert(!memberIds.has(member.id), "INVALID_STATE", "会员编号重复");
        memberIds.add(member.id);
        assert(typeof member.phone === "string", "INVALID_STATE", "会员手机号缺失");
        assert(!phones.has(member.phone), "INVALID_STATE", "会员手机号重复");
        phones.add(member.phone);
        assert(
          ["granted", "withdrawn", "not_granted"].includes(member.consent?.status),
          "INVALID_STATE",
          "会员授权状态不正确"
        );
      }

      const orderIds = new Set();
      for (const order of state.orders) {
        assert(memberIds.has(order.memberId), "INVALID_STATE", "订单关联了不存在的会员");
        assert(!orderIds.has(order.id), "INVALID_STATE", "订单编号重复");
        orderIds.add(order.id);
        assert(isNonNegativeInteger(order.amountCents), "INVALID_STATE", "订单金额不正确");
        assert(isNonNegativeInteger(order.paidCents), "INVALID_STATE", "订单实付金额不正确");
      }
      for (const entry of state.ledger) {
        assert(memberIds.has(entry.memberId), "INVALID_STATE", "积分流水关联了不存在的会员");
        assert(Number.isSafeInteger(entry.pointsDelta), "INVALID_STATE", "积分变动不正确");
      }
      for (const coupon of state.coupons) {
        assert(memberIds.has(coupon.memberId), "INVALID_STATE", "券关联了不存在的会员");
        assert(["issued", "redeemed"].includes(coupon.status), "INVALID_STATE", "券状态不正确");
      }
      for (const notification of state.notifications) {
        assert(memberIds.has(notification.memberId), "INVALID_STATE", "提醒关联了不存在的会员");
      }
      return { ok: true, state };
    } catch (error) {
      if (error instanceof BusinessError) {
        return { ok: false, error };
      }
      return { ok: false, error: new BusinessError("INVALID_STATE", "本机数据损坏或格式不受支持") };
    }
  }

  function loadState(storage) {
    try {
      const raw = storage.getItem(STORAGE_KEY);
      if (!raw) {
        return { ok: true, state: null };
      }
      const parsed = JSON.parse(raw);
      return validateState(parsed);
    } catch (error) {
      return {
        ok: false,
        error: new BusinessError("STORAGE_READ", "本机数据无法读取，原始内容未被覆盖"),
      };
    }
  }

  function saveState(storage, state) {
    const validation = validateState(state);
    if (!validation.ok) {
      throw validation.error;
    }
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (error) {
      throw new BusinessError("STORAGE_WRITE", "本机存储写入失败，请导出数据或检查浏览器存储权限");
    }
  }

  function clearState(storage) {
    try {
      storage.removeItem(STORAGE_KEY);
    } catch (error) {
      throw new BusinessError("STORAGE_WRITE", "本机数据清理失败");
    }
  }

  function exportState(state) {
    return JSON.stringify(state, null, 2);
  }

  return {
    SCHEMA_VERSION,
    STORAGE_KEY,
    DAY_MS,
    COUPON_FACE_VALUE_CENTS,
    BusinessError,
    createDemoState,
    joinMember,
    withdrawConsent,
    renewConsent,
    claimBirthdayCoupon,
    recordOrder,
    previewNotifications,
    getRepurchaseSummary,
    getMemberWindowStats,
    getPointsBalance,
    getMemberOrders,
    getMemberLedger,
    getAvailableCoupons,
    hasBirthdayCouponForYear,
    getBenefitYear,
    getMember,
    validateState,
    loadState,
    saveState,
    clearState,
    exportState,
    formatYuan,
    maskPhone,
    localDateKey,
    isValidBirthday,
    normalizePhone,
  };
});
