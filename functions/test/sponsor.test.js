"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
require("firebase-admin/app").initializeApp({
  projectId: "yt-esports-test",
  storageBucket: "yt-esports-test.appspot.com"
});
const {
  INDUSTRIES,
  ORG_ROLES,
  emailDomain,
  validateCampaign,
  validateProposal,
  validateSponsorProfile
} = require("../sponsor");

test("validates organization profiles against a verified business email domain", () => {
  const profile = validateSponsorProfile({
    name: "Nova Esports",
    website: "https://nova.example",
    industry: "Gaming",
    description: "An esports organization supporting competitive players."
  }, "verified@nova.example");

  assert.equal(profile.name, "Nova Esports");
  assert.equal(profile.website, "https://nova.example/");
  assert.equal(profile.logoPath, "");
  assert.throws(() => validateSponsorProfile({
    name: "Nova Esports",
    website: "https://unrelated.example",
    industry: "Gaming",
    description: "An esports organization supporting competitive players."
  }, "verified@nova.example"), /must match/);
  assert.throws(() => validateSponsorProfile({
    name: "Nova Esports",
    website: "https://example",
    industry: "Gaming",
    description: "An esports organization supporting competitive players."
  }, "verified@nova.example"), /must match/);
  assert.throws(() => validateSponsorProfile({
    name: "Nova Esports",
    website: "https://nova.example",
    industry: "Gaming",
    description: "An esports organization supporting competitive players."
  }, "player@gmail.com"), /free email/);
});

test("rejects unsafe URLs, unsupported industries and malformed logo paths", () => {
  const base = {
    name: "Nova Esports",
    website: "https://nova.example",
    industry: "Gaming",
    description: "An esports organization supporting competitive players."
  };
  assert.throws(() => validateSponsorProfile({ ...base, website: "http://nova.example" }, "verified@nova.example"), /HTTPS/);
  assert.throws(() => validateSponsorProfile({ ...base, industry: "Unlisted" }, "verified@nova.example"), /industry/);
  assert.throws(() => validateSponsorProfile({
    ...base,
    logoPath: "sponsor-org-assets/../other-org/logo/owner/logo.png"
  }, "verified@nova.example"), /logo path/);
});

test("validates campaign schedules, deliverables and bounded budgets", () => {
  const campaign = validateCampaign({
    title: "Regional qualifier",
    description: "Support players competing in a verified regional tournament.",
    game: "BGMI",
    deliverables: ["Team jerseys", "Social post"],
    startsAt: "2027-01-01",
    endsAt: "2027-02-01",
    budgetInr: 250000
  });
  assert.equal(campaign.budgetInr, 250000);
  assert.throws(() => validateCampaign({
    title: "Qualifier",
    description: "Support players competing in a verified regional tournament.",
    game: "BGMI",
    deliverables: ["Team jerseys"],
    startsAt: "2027-02-02",
    endsAt: "2027-02-01"
  }), /dates/);
  assert.throws(() => validateCampaign({
    title: "Qualifier",
    description: "Support players competing in a verified regional tournament.",
    game: "BGMI",
    deliverables: [],
    startsAt: "2027-01-01",
    endsAt: "2027-02-01"
  }), /deliverables/);
});

test("validates partnership proposal terms and email domains", () => {
  const proposal = validateProposal({
    title: "Season sponsorship",
    message: "We would like to discuss a sponsorship for the next competitive season.",
    deliverables: ["Social post"],
    durationMonths: 6,
    budgetInr: 150000
  });
  assert.equal(proposal.durationMonths, 6);
  assert.equal(emailDomain("Owner@Nova.Example"), "nova.example");
  assert.throws(() => validateProposal({
    title: "Short",
    message: "too short",
    durationMonths: 0
  }), /duration/);
  assert.throws(() => validateProposal({
    title: "Season sponsorship",
    message: "We would like to discuss a sponsorship for the next competitive season.",
    durationMonths: 6,
    deliverables: Array(9).fill("Social post")
  }), /no more than eight/);
});

test("exports a constrained role and industry vocabulary", () => {
  assert.ok(INDUSTRIES.includes("Gaming"));
  assert.deepEqual(ORG_ROLES, ["owner", "admin", "editor", "viewer"]);
});