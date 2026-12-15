"use strict";

const PREMIUM_PRICE_INR = 49;
const PREMIUM_TRIAL_DAYS = 30;
const DAY_IN_MS = 24 * 60 * 60 * 1000;

function createPremiumSchedule(now = Date.now()) {
  const trialEndsAt = new Date(now + PREMIUM_TRIAL_DAYS * DAY_IN_MS);
  return {
    trialDays: PREMIUM_TRIAL_DAYS,
    trialEndsAt: trialEndsAt.toISOString(),
    startAt: Math.floor(trialEndsAt.getTime() / 1000)
  };
}

module.exports = {
  PREMIUM_PRICE_INR,
  PREMIUM_TRIAL_DAYS,
  createPremiumSchedule
};
