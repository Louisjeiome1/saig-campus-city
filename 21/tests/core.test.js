const test = require("node:test");
const assert = require("node:assert/strict");
const core = require("../core.js");

function freshState() {
  return core.createDemoState(new Date("2026-12-21T04:00:00Z").getTime());
}

function joinTestMember(state, overrides = {}) {
  return core.joinMember(state, {
    nickname: "测试顾客",
    phone: "13900001234",
    birthday: "1996-04-12",
    consent: false,
    now: new Date("2026-12-21T04:01:00Z").getTime(),
    ...overrides,
  });
}

test("自愿入会允许不授权提醒，且同手机号不能重复入会", () => {
  let state = freshState();
  const joined = core.joinMember(state, {
    nickname: "周小雨",
    phone: "138-1234-5678",
    birthday: "1998-06-18",
    consent: false,
    now: state.updatedAt,
  });
  assert.equal(joined.member.consent.status, "not_granted");
  assert.equal(joined.state.notifications.length, 0);
  state = joined.state;
  assert.throws(
    () =>
      core.joinMember(state, {
        nickname: "另一个人",
        phone: "13812345678",
        birthday: "1990-01-01",
        consent: true,
        now: state.updatedAt,
      }),
    /已办理会员/
  );
});

test("入会、生日和手机号输入必须有效", () => {
  const state = freshState();
  assert.throws(
    () => core.joinMember(state, { nickname: "甲", phone: "123", birthday: "2000-01-01", consent: false }),
    /11 位/
  );
  assert.throws(
    () =>
      core.joinMember(state, {
        nickname: "甲",
        phone: "13911112222",
        birthday: "2027-01-01",
        consent: false,
        now: new Date("2026-12-21T04:00:00Z").getTime(),
      }),
    /生日/
  );
  assert.throws(
    () => core.joinMember(state, { nickname: "", phone: "13911112222", birthday: "2000-01-01", consent: false }),
    /昵称/
  );
});

test("退订一步完成，移除本机提醒，且未授权顾客不产生提醒", () => {
  let state = freshState();
  const lin = core.getMember(state, "m_demo_01");
  const preview = core.previewNotifications(state, {
    now: new Date("2026-12-21T04:10:00Z").getTime(),
  });
  state = preview.state;
  const linNotifications = state.notifications.filter((item) => item.memberId === lin.id);
  assert.equal(linNotifications.length, 1);

  const withdrawn = core.withdrawConsent(state, {
    memberId: lin.id,
    now: new Date("2026-12-21T04:11:00Z").getTime(),
  });
  state = withdrawn.state;
  assert.equal(state.notifications.some((item) => item.memberId === lin.id), false);
  assert.equal(withdrawn.member.consent.status, "withdrawn");

  const beforeUnsubscribed = state.notifications.length;
  const repeated = core.previewNotifications(state, {
    now: new Date("2026-12-21T04:12:00Z").getTime(),
  });
  assert.equal(repeated.created.length, 0);
  assert.equal(repeated.state.notifications.length, beforeUnsubscribed);

  const joined = core.joinMember(state, {
    nickname: "未授权顾客",
    phone: "13700009999",
    birthday: "1991-01-01",
    consent: false,
    now: new Date("2026-12-21T04:13:00Z").getTime(),
  });
  const previewWithNewMember = core.previewNotifications(joined.state, {
    now: new Date("2026-12-21T04:14:00Z").getTime(),
  });
  assert.equal(
    previewWithNewMember.created.some((item) => item.memberId === joined.member.id),
    false
  );
  assert.equal(joined.member.consent.status, "not_granted");
});

test("提醒预览只包含已授权顾客，同一天重复生成保持幂等", () => {
  const now = new Date("2026-12-21T04:00:00Z").getTime();
  const state = freshState();
  const eligible = state.members.filter(
    (member) => member.status === "active" && member.consent.status === "granted"
  );
  const first = core.previewNotifications(state, { now });
  const second = core.previewNotifications(first.state, { now: now + 1000 });
  assert.equal(first.created.length, eligible.length);
  assert.equal(second.created.length, 0);
  assert.equal(second.state.notifications.length, first.state.notifications.length);
  for (const notification of first.created) {
    const member = core.getMember(first.state, notification.memberId);
    assert.equal(member.consent.status, "granted");
  }
});

test("订单按实付金额入账积分，生日券核销后立即失效且不能重复使用", () => {
  const now = new Date("2026-12-21T04:20:00Z").getTime();
  let state = freshState();
  const member = core.getMember(state, "m_demo_01");
  const coupon = state.coupons.find(
    (item) => item.memberId === member.id && item.status === "issued"
  );
  assert.ok(coupon);

  const beforePoints = core.getPointsBalance(state, member.id);
  const order = core.recordOrder(state, {
    memberId: member.id,
    amountCents: 2800,
    couponId: coupon.id,
    operationId: "order-with-coupon-1",
    now,
  });
  state = order.state;
  assert.equal(order.order.paidCents, 2000);
  assert.equal(order.order.pointsEarned, 20);
  assert.equal(core.getPointsBalance(state, member.id), beforePoints + 20);
  assert.equal(
    state.coupons.find((item) => item.id === coupon.id).status,
    "redeemed"
  );
  assert.equal(core.getAvailableCoupons(state, member.id).length, 0);

  assert.throws(
    () =>
      core.recordOrder(state, {
        memberId: member.id,
        amountCents: 2800,
        couponId: coupon.id,
        operationId: "order-with-coupon-2",
        now: now + 1000,
      }),
    /已经核销/
  );
});

test("生日券最低消费按券后实付和券面共同校验", () => {
  const state = freshState();
  const member = core.getMember(state, "m_demo_01");
  const coupon = state.coupons.find(
    (item) => item.memberId === member.id && item.status === "issued"
  );
  assert.ok(coupon);
  assert.equal(coupon.faceValueCents, 800);
  assert.throws(
    () =>
      core.recordOrder(state, {
        memberId: member.id,
        amountCents: 700,
        couponId: coupon.id,
        operationId: "order-below-coupon-value",
        now: state.updatedAt,
      }),
    /券面/
  );
  const order = core.recordOrder(state, {
    memberId: member.id,
    amountCents: 800,
    couponId: coupon.id,
    operationId: "order-equal-coupon-value",
    now: state.updatedAt,
  });
  assert.equal(order.order.paidCents, 0);
  assert.equal(order.order.pointsEarned, 0);
});

test("积分流水与订单同笔幂等，不同请求复用操作标识会被拒绝", () => {
  const now = new Date("2026-12-21T04:30:00Z").getTime();
  let state = freshState();
  const member = core.getMember(state, "m_demo_02");
  const beforePoints = core.getPointsBalance(state, member.id);
  const beforeOrders = state.orders.length;
  const first = core.recordOrder(state, {
    memberId: member.id,
    amountCents: 3650,
    operationId: "order-idempotent-1",
    now,
  });
  state = first.state;
  const repeated = core.recordOrder(state, {
    memberId: member.id,
    amountCents: 3650,
    operationId: "order-idempotent-1",
    now: now + 5000,
  });
  assert.equal(repeated.duplicate, true);
  assert.equal(repeated.state.orders.length, beforeOrders + 1);
  assert.equal(core.getPointsBalance(state, member.id), beforePoints + 36);
  assert.equal(state.ledger.filter((entry) => entry.operationId === "order-idempotent-1").length, 1);
  assert.throws(
    () =>
      core.recordOrder(state, {
        memberId: member.id,
        amountCents: 9999,
        operationId: "order-idempotent-1",
        now: now + 6000,
      }),
    /另一笔消费/
  );
});

test("券领取与订单核销共用操作标识时也保持幂等", () => {
  const now = new Date("2026-12-21T04:40:00Z").getTime();
  let state = freshState();
  const member = core.getMember(state, "m_demo_03");
  const first = core.claimBirthdayCoupon(state, {
    memberId: member.id,
    operationId: "claim-shared-1",
    now,
  });
  state = first.state;
  const repeated = core.claimBirthdayCoupon(state, {
    memberId: member.id,
    operationId: "claim-shared-1",
    now: now + 1000,
  });
  assert.equal(repeated.duplicate, true);
  assert.equal(
    state.coupons.filter((coupon) => coupon.memberId === member.id && coupon.benefitYear === 2026).length,
    1
  );
  assert.throws(
    () =>
      core.claimBirthdayCoupon(state, {
        memberId: member.id,
        operationId: "claim-different-2",
        now: now + 2000,
      }),
    /限领一张/
  );
});

test("复购率按窗口内消费两次及以上的会员实算", () => {
  const now = new Date("2026-12-21T04:00:00Z").getTime();
  const state = freshState();
  const summary = core.getRepurchaseSummary(state, { now, days: 30 });
  assert.equal(summary.orderCount, 12);
  assert.equal(summary.buyingMemberCount, 6);
  assert.equal(summary.repeatMemberCount, 4);
  assert.equal(summary.rate.toFixed(4), "66.6667");
  assert.equal(summary.repeatOrderCount, 6);
  assert.equal(summary.repeatOrderRate, 50);

  const sevenDay = core.getRepurchaseSummary(state, { now, days: 7 });
  assert.equal(sevenDay.orderCount, 6);
  assert.equal(sevenDay.buyingMemberCount, 6);
  assert.equal(sevenDay.repeatMemberCount, 0);
  assert.equal(sevenDay.rate, 0);
});

test("新增消费会改变复购率，空窗口返回零", () => {
  const now = new Date("2026-12-21T04:00:00Z").getTime();
  let state = freshState();
  const member = core.getMember(state, "m_demo_04");
  const before = core.getRepurchaseSummary(state, { now, days: 30 });
  const order = core.recordOrder(state, {
    memberId: member.id,
    amountCents: 2000,
    operationId: "new-order-for-rate",
    now: now - 1000,
  });
  state = order.state;
  const summary = core.getRepurchaseSummary(state, { now, days: 30 });
  assert.equal(summary.buyingMemberCount, before.buyingMemberCount + 1);
  assert.equal(summary.repeatMemberCount, 4);
  assert.equal(summary.rate.toFixed(4), "57.1429");

  const empty = core.getRepurchaseSummary(
    { ...state, orders: [] },
    { now, days: 30 }
  );
  assert.equal(empty.rate, 0);
  assert.equal(empty.buyingMemberCount, 0);
});

test("存储异常保留原始数据并拒绝覆盖", () => {
  let storedValue = "{broken-json";
  const storage = {
    getItem() {
      return storedValue;
    },
    setItem(key, value) {
      storedValue = value;
    },
    removeItem() {
      storedValue = null;
    },
  };
  const loaded = core.loadState(storage);
  assert.equal(loaded.ok, false);
  assert.equal(storedValue, "{broken-json");
  core.clearState(storage);
  assert.equal(storedValue, null);
});

test("损坏状态写入被拒绝，合法状态保存后可恢复", () => {
  let storedValue = null;
  const storage = {
    getItem() {
      return storedValue;
    },
    setItem(key, value) {
      storedValue = value;
    },
    removeItem() {
      storedValue = null;
    },
  };
  const state = freshState();
  core.saveState(storage, state);
  const loaded = core.loadState(storage);
  assert.equal(loaded.ok, true);
  assert.equal(loaded.state.members.length, state.members.length);
  assert.equal(loaded.state.orders.length, state.orders.length);
  assert.throws(
    () => core.saveState(storage, { ...state, members: "broken" }),
    /会员数据缺失/
  );
  assert.equal(JSON.parse(storedValue).members.length, state.members.length);
});

test("券核销金额不足、跨顾客核销和零元订单会被拒绝", () => {
  const now = new Date("2026-12-21T04:50:00Z").getTime();
  let state = freshState();
  const owner = core.getMember(state, "m_demo_01");
  const other = core.getMember(state, "m_demo_02");
  const coupon = state.coupons.find(
    (item) => item.memberId === owner.id && item.status === "issued"
  );
  assert.ok(coupon);
  assert.throws(
    () =>
      core.recordOrder(state, {
        memberId: owner.id,
        amountCents: 700,
        couponId: coupon.id,
        operationId: "order-too-small",
        now,
      }),
    /券面/
  );
  const validOrder = core.recordOrder(state, {
    memberId: owner.id,
    amountCents: 700,
    operationId: "order-small-without-coupon",
    now,
  });
  assert.equal(validOrder.order.paidCents, 700);
  assert.throws(
    () =>
      core.recordOrder(state, {
        memberId: other.id,
        amountCents: 2800,
        couponId: coupon.id,
        operationId: "order-cross-owner",
        now,
      }),
    /不属于当前顾客/
  );
  assert.throws(
    () =>
      core.recordOrder(state, {
        memberId: owner.id,
        amountCents: 0,
        operationId: "order-zero",
        now,
      }),
    /大于 0/
  );
});

test("手机号中间带空格或横线时按同一号码查重", () => {
  const state = freshState();
  assert.throws(
    () =>
      core.joinMember(state, {
        nickname: "重复顾客",
        phone: "138 0000 0101",
        birthday: "1990-01-01",
        consent: true,
        now: state.updatedAt,
      }),
    /已办理会员/
  );
});

test("订单快照与积分流水不依赖后续修改", () => {
  const now = new Date("2026-12-21T04:00:00Z").getTime();
  let state = freshState();
  const member = core.getMember(state, "m_demo_02");
  const result = core.recordOrder(state, {
    memberId: member.id,
    amountCents: 1999,
    operationId: "order-snapshot-1",
    now,
  });
  state = result.state;
  const snapshot = JSON.parse(JSON.stringify(state));
  const repeated = core.recordOrder(state, {
    memberId: member.id,
    amountCents: 1999,
    operationId: "order-snapshot-1",
    now: now + 5000,
  });
  assert.equal(repeated.state, state);
  assert.deepEqual(JSON.parse(JSON.stringify(state)), snapshot);
  assert.equal(repeated.order.paidCents, 1999);
  assert.equal(repeated.order.pointsEarned, 19);
});

test("退订不影响消费和积分，重复退订保持幂等", () => {
  const now = new Date("2026-12-21T04:00:00Z").getTime();
  const state = freshState();
  const member = core.getMember(state, "m_demo_01");
  const beforePoints = core.getPointsBalance(state, member.id);
  const beforeOrders = state.orders.length;
  const first = core.withdrawConsent(state, { memberId: member.id, now });
  assert.equal(first.member.consent.status, "withdrawn");
  assert.equal(core.getPointsBalance(first.state, member.id), beforePoints);
  assert.equal(first.state.orders.length, beforeOrders);
  const second = core.withdrawConsent(first.state, { memberId: member.id, now: now + 1000 });
  assert.equal(second.duplicate, true);
  assert.equal(second.state, first.state);
});

test("存储版本不支持时拒绝读取，避免误写新结构", () => {
  let storedValue = JSON.stringify({ ...freshState(), schemaVersion: 999 });
  const storage = {
    getItem() {
      return storedValue;
    },
    setItem(key, value) {
      storedValue = value;
    },
    removeItem() {
      storedValue = null;
    },
  };
  const loaded = core.loadState(storage);
  assert.equal(loaded.ok, false);
  assert.match(loaded.error.message, /版本/);
  assert.equal(JSON.parse(storedValue).schemaVersion, 999);
});
