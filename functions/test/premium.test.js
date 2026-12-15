"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  PREMIUM_PRICE_INR,
  PREMIUM_TRIAL_DAYS,
  createPremiumSchedule
} = require("../premium");

test("premium schedule starts billing after a 30-day free trial", () => {
  const schedule = createPremiumSchedule(Date.UTC(2026, 0, 15, 10, 30, 0));

  assert.equal(PREMIUM_PRICE_INR, 49);
  assert.equal(PREMIUM_TRIAL_DAYS, 30);
  assert.equal(schedule.trialEndsAt, "2026-02-14T10:30:00.000Z");
  assert.equal(schedule.startAt, 1771065000);
});
