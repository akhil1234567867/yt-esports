"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { hasPlatformAdminClaim } = require("../authorization");

test("platform admin access requires an exact trusted custom claim", () => {
  assert.equal(hasPlatformAdminClaim(null), false);
  assert.equal(hasPlatformAdminClaim({}), false);
  assert.equal(hasPlatformAdminClaim({ token: { platformAdmin: "true" } }), false);
  assert.equal(hasPlatformAdminClaim({ token: { platformAdmin: false } }), false);
  assert.equal(hasPlatformAdminClaim({ token: { platformAdmin: true } }), true);
});
