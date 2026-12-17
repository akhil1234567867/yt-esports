"use strict";

const { FieldValue, getFirestore } = require("firebase-admin/firestore");
const { getStorage } = require("firebase-admin/storage");
const { getAuth } = require("firebase-admin/auth");
const { HttpsError, onCall } = require("firebase-functions/v2/https");
const logger = require("firebase-functions/logger");

const db = getFirestore();
const bucket = getStorage().bucket("yt-esports-ad314.firebasestorage.app");
const INDUSTRIES = new Set([
  "Apparel", "Consumer electronics", "Energy", "Food and beverage", "Gaming",
  "Media", "Technology", "Telecommunications", "Other"
]);
const FREE_EMAIL_DOMAINS = new Set([
  "gmail.com", "googlemail.com", "yahoo.com", "yahoo.co.in", "outlook.com",
  "hotmail.com", "live.com", "icloud.com", "aol.com", "proton.me", "protonmail.com"
]);
const ORG_ROLES = new Set(["owner", "admin", "editor", "viewer"]);
const ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

function requiredText(value, label, min, max) {
  if (typeof value !== "string") throw new TypeError(`${label} must be text.`);
  const result = value.trim();
  if (result.length < min || result.length > max) {
    throw new RangeError(`${label} must be between ${min} and ${max} characters.`);
  }
  return result;
}

function optionalText(value, label, max) {
  if (value === undefined || value === null || value === "") return "";
  return requiredText(value, label, 1, max);
}

function safeHttpsUrl(value, label, max = 300) {
  const text = requiredText(value, label, 8, max);
  let url;
  try {
    url = new URL(text);
  } catch {
    throw new TypeError(`${label} must be a valid HTTPS URL.`);
  }
  if (url.protocol !== "https:" || url.username || url.password) {
    throw new TypeError(`${label} must be a public HTTPS URL.`);
  }
  return url;
}

function emailDomain(email) {
  if (typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new HttpsError("failed-precondition", "A verified business email is required.");
  }
  return email.split("@").pop().toLowerCase();
}

function validateSponsorProfile(input, verifiedEmail) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new TypeError("Organization profile must be an object.");
  }
  const name = requiredText(input.name, "Organization name", 2, 100);
  if (!INDUSTRIES.has(input.industry)) throw new TypeError("Choose a supported industry.");
  const website = safeHttpsUrl(input.website, "Official website");
  const domain = emailDomain(verifiedEmail);
  if (FREE_EMAIL_DOMAINS.has(domain)) {
    throw new TypeError("Use a verified business email address, not a free email provider.");
  }
  const websiteHost = website.hostname.toLowerCase().replace(/^www\./, "");
  const emailHost = domain.replace(/^www\./, "");
  if (websiteHost !== emailHost && !websiteHost.endsWith(`.${emailHost}`)) {
    throw new TypeError("The official website must match your business email domain.");
  }
  const logoPath = optionalText(input.logoPath, "Logo path", 300);
  if (logoPath && !/^sponsor-org-assets\/[A-Za-z0-9_-]{1,128}\/logo\/[A-Za-z0-9_.-]{1,100}$/.test(logoPath)) {
    throw new TypeError("Organization logo path is invalid.");
  }
  return {
    name,
    website: website.toString(),
    industry: input.industry,
    description: requiredText(input.description, "Organization description", 20, 2000),
    logoPath,
    publicPartnershipHistory: input.publicPartnershipHistory === true
  };
}

function validateCampaign(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new TypeError("Campaign data must be an object.");
  }
  const title = requiredText(input.title, "Campaign title", 3, 120);
  const description = requiredText(input.description, "Campaign description", 20, 2000);
  const game = requiredText(input.game, "Game", 2, 60);
  const deliverables = input.deliverables;
  if (!Array.isArray(deliverables) || deliverables.length < 1 || deliverables.length > 8) {
    throw new RangeError("Choose between 1 and 8 campaign deliverables.");
  }
  const cleanDeliverables = [...new Set(deliverables.map((item) => requiredText(item, "Deliverable", 2, 100)))];
  if (cleanDeliverables.length !== deliverables.length) throw new TypeError("Campaign deliverables must be unique.");
  const startsAt = requiredText(input.startsAt, "Campaign start date", 10, 10);
  const endsAt = requiredText(input.endsAt, "Campaign end date", 10, 10);
  const datePattern = /^\d{4}-\d{2}-\d{2}$/;
  const start = new Date(`${startsAt}T00:00:00.000Z`);
  const end = new Date(`${endsAt}T00:00:00.000Z`);
  if (!datePattern.test(startsAt) || !datePattern.test(endsAt) ||
      Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) ||
      start.toISOString().slice(0, 10) !== startsAt || end.toISOString().slice(0, 10) !== endsAt ||
      endsAt < startsAt) {
    throw new TypeError("Campaign dates must be valid and end on or after the start date.");
  }
  const budgetInr = input.budgetInr === "" || input.budgetInr == null ? null : Number(input.budgetInr);
  if (budgetInr !== null && (!Number.isSafeInteger(budgetInr) || budgetInr < 0 || budgetInr > 1_000_000_000)) {
    throw new RangeError("Campaign budget must be between 0 and 1,000,000,000 INR.");
  }
  return { title, description, game, deliverables: cleanDeliverables, startsAt, endsAt, budgetInr };
}

function validateProposal(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new TypeError("Partnership proposal must be an object.");
  }
  const durationMonths = Number(input.durationMonths);
  if (!Number.isInteger(durationMonths) || durationMonths < 1 || durationMonths > 24) {
    throw new RangeError("Partnership duration must be between 1 and 24 months.");
  }
  const budgetInr = input.budgetInr === "" || input.budgetInr == null ? null : Number(input.budgetInr);
  if (budgetInr !== null && (!Number.isSafeInteger(budgetInr) || budgetInr < 0 || budgetInr > 1_000_000_000)) {
    throw new RangeError("Proposal budget must be between 0 and 1,000,000,000 INR.");
  }
  const rawDeliverables = input.deliverables === undefined ? [] : input.deliverables;
  if (!Array.isArray(rawDeliverables) || rawDeliverables.length > 8) {
    throw new RangeError("Proposal deliverables must contain no more than eight items.");
  }
  const deliverables = [...new Set(rawDeliverables.map((item) => requiredText(item, "Deliverable", 2, 100)))];
  if (deliverables.length !== rawDeliverables.length) {
    throw new TypeError("Proposal deliverables must be unique.");
  }
  return {
    title: requiredText(input.title, "Proposal title", 3, 120),
    message: requiredText(input.message, "Proposal details", 20, 2000),
    deliverables,
    durationMonths,
    budgetInr
  };
}

function sponsorCallable(handler) {
  return onCall({ region: "us-central1", maxInstances: 20, enforceAppCheck: true }, async (request) => {
    try {
      return await handler(request);
    } catch (error) {
      if (error instanceof HttpsError) throw error;
      if (error instanceof TypeError || error instanceof RangeError) {
        throw new HttpsError("invalid-argument", error.message);
      }
      logger.error("Sponsor network operation failed", error);
      throw new HttpsError("internal", "The sponsor network operation failed.");
    }
  });
}

function requireUid(request) {
  if (!request.auth) throw new HttpsError("unauthenticated", "Sign in to continue.");
  return request.auth.uid;
}

async function requireSponsorAccount(request, uid) {
  const user = await db.collection("users").doc(uid).get();
  if (!user.exists || user.data().role !== "Sponsor") {
    throw new HttpsError("permission-denied", "Use a Sponsor organization account to continue.");
  }
  if (request.auth.token.email_verified !== true) {
    throw new HttpsError("failed-precondition", "Verify your business email before continuing.");
  }
  return emailDomain(request.auth.token.email);
}

async function membership(orgId, uid) {
  if (!ID_PATTERN.test(orgId || "")) throw new HttpsError("invalid-argument", "Organization ID is invalid.");
  const snapshot = await db.collection("sponsorOrganizationMembers").doc(`${orgId}__${uid}`).get();
  return snapshot.exists ? snapshot.data() : null;
}

async function requireOrgMember(orgId, uid, allowedRoles) {
  const member = await membership(orgId, uid);
  if (!member || (allowedRoles && !allowedRoles.includes(member.role))) {
    throw new HttpsError("permission-denied", "You do not have permission to manage this organization.");
  }
  return member;
}

async function requireVerifiedOrg(orgId) {
  const snapshot = await db.collection("sponsorOrganizations").doc(orgId).get();
  if (!snapshot.exists || snapshot.data().verificationStatus !== "verified" || snapshot.data().status !== "active") {
    throw new HttpsError("failed-precondition", "Organization verification is required for public partnerships.");
  }
  return snapshot.data();
}

function auditRecord(actorUid, action, orgIds, targetType, targetId, fromStatus, toStatus) {
  return db.collection("sponsorAuditLog").add({
    actorUid,
    action,
    orgId: orgIds[0] || null,
    orgIds: [...new Set(orgIds.filter(Boolean))],
    targetType,
    targetId: targetId || null,
    fromStatus: fromStatus || null,
    toStatus: toStatus || null,
    createdAt: FieldValue.serverTimestamp()
  });
}

async function findOrgOwnerUid(orgId) {
  const snapshot = await db.collection("sponsorOrganizationMembers")
    .where("orgId", "==", orgId).where("role", "==", "owner").limit(1).get();
  return snapshot.empty ? "" : snapshot.docs[0].data().userUid;
}

exports.createSponsorOrganization = sponsorCallable(async (request) => {
  const uid = requireUid(request);
  const domain = await requireSponsorAccount(request, uid);
  const profile = validateSponsorProfile({ ...request.data?.profile, logoPath: "" }, request.auth.token.email);
  const orgRef = db.collection("sponsorOrganizations").doc();
  const now = FieldValue.serverTimestamp();
  const batch = db.batch();
  batch.create(orgRef, {
    name: profile.name,
    website: profile.website,
    industry: profile.industry,
    description: profile.description,
    logoPath: profile.logoPath,
    publicPartnershipHistory: profile.publicPartnershipHistory,
    verificationStatus: "unverified",
    status: "active",
    domainVerified: true,
    createdAt: now,
    updatedAt: now
  });
  batch.create(db.collection("sponsorOrganizationPrivate").doc(orgRef.id), {
    businessEmail: request.auth.token.email,
    emailDomain: domain,
    emailVerified: true,
    verificationDocuments: [],
    createdAt: now,
    updatedAt: now
  });
  batch.create(db.collection("sponsorOrganizationMembers").doc(`${orgRef.id}__${uid}`), {
    orgId: orgRef.id, userUid: uid, role: "owner", createdAt: now
  });
  await batch.commit();
  await auditRecord(uid, "organization.created", [orgRef.id], "organization", orgRef.id, null, "unverified");
  return { orgId: orgRef.id, verificationStatus: "unverified" };
});

exports.updateSponsorOrganization = sponsorCallable(async (request) => {
  const uid = requireUid(request);
  await requireSponsorAccount(request, uid);
  const orgId = requiredText(request.data?.orgId, "Organization ID", 1, 128);
  const member = await requireOrgMember(orgId, uid, ["owner", "admin", "editor"]);
  const profile = validateSponsorProfile(request.data?.profile, request.auth.token.email);
  if (member.role === "editor" && profile.publicPartnershipHistory) {
    throw new HttpsError("permission-denied", "Only an organization owner or administrator can publish partnership history.");
  }
  const logoPath = profile.logoPath;
  if (logoPath && !logoPath.startsWith(`sponsor-org-assets/${orgId}/logo/`)) {
    throw new HttpsError("invalid-argument", "Organization logo must belong to this organization.");
  }
  if (logoPath) {
    const [exists] = await bucket.file(logoPath).exists();
    if (!exists) throw new HttpsError("failed-precondition", "Organization logo upload was not found.");
  }
  await db.collection("sponsorOrganizations").doc(orgId).update({
    name: profile.name,
    website: profile.website,
    industry: profile.industry,
    description: profile.description,
    logoPath,
    publicPartnershipHistory: profile.publicPartnershipHistory,
    domainVerified: true,
    updatedAt: FieldValue.serverTimestamp()
  });
  await auditRecord(uid, "organization.updated", [orgId], "organization", orgId, null, null);
  return { status: "saved" };
});

exports.getSponsorWorkspace = sponsorCallable(async (request) => {
  const uid = requireUid(request);
  const memberSnapshot = await db.collection("sponsorOrganizationMembers").where("userUid", "==", uid).limit(20).get();
  const orgIds = memberSnapshot.docs.map((item) => item.data().orgId);
  const organizations = [];
  const campaigns = [];
  const collaborations = [];
  const agreements = [];
  for (const orgId of orgIds) {
    const [org, privateOrg, campaignSnapshot, collaborationSnapshot, agreementSnapshot] = await Promise.all([
      db.collection("sponsorOrganizations").doc(orgId).get(),
      db.collection("sponsorOrganizationPrivate").doc(orgId).get(),
      db.collection("sponsorCampaigns").where("orgId", "==", orgId).limit(50).get(),
      db.collection("sponsorCollaborations").where("orgIds", "array-contains", orgId).limit(50).get(),
      db.collection("sponsorAgreements").where("orgIds", "array-contains", orgId).limit(50).get()
    ]);
    if (org.exists) {
      const currentMembership = memberSnapshot.docs.find((item) => item.data().orgId === orgId);
      const canViewPrivate = currentMembership && ["owner", "admin"].includes(currentMembership.data().role);
      organizations.push({
        id: org.id, ...org.data(),
        memberRole: currentMembership ? currentMembership.data().role : "viewer",
        businessEmail: canViewPrivate && privateOrg.exists ? privateOrg.data().businessEmail : "",
        verificationDocuments: canViewPrivate && privateOrg.exists ? privateOrg.data().verificationDocuments || [] : []
      });
    }
    campaigns.push(...campaignSnapshot.docs.map((item) => ({ id: item.id, ...item.data() })));
    collaborations.push(...collaborationSnapshot.docs.map((item) => ({ id: item.id, ...item.data() })));
    agreements.push(...agreementSnapshot.docs.map((item) => ({ id: item.id, ...item.data() })));
  }
  const [teamSnapshot, playerCollaborationSnapshot, directAgreementSnapshot] = await Promise.all([
    db.collection("teams").where("captainUid", "==", uid).limit(20).get(),
    db.collection("sponsorCollaborations").where("targetUid", "==", uid).limit(50).get(),
    db.collection("sponsorAgreements").where("participantUids", "array-contains", uid).limit(50).get()
  ]);
  const allCollabs = new Map(collaborations.map((item) => [item.id, item]));
  playerCollaborationSnapshot.docs.forEach((item) => allCollabs.set(item.id, { id: item.id, ...item.data() }));
  const allAgreements = new Map(agreements.map((item) => [item.id, item]));
  directAgreementSnapshot.docs.forEach((item) => allAgreements.set(item.id, { id: item.id, ...item.data() }));
  return {
    organizations, campaigns,
    collaborations: [...allCollabs.values()],
    agreements: [...allAgreements.values()],
    teams: teamSnapshot.docs.map((item) => ({ id: item.id, ...item.data() }))
  };
});

exports.submitSponsorVerification = sponsorCallable(async (request) => {
  const uid = requireUid(request);
  await requireSponsorAccount(request, uid);
  const orgId = requiredText(request.data?.orgId, "Organization ID", 1, 128);
  await requireOrgMember(orgId, uid, ["owner", "admin"]);
  const documents = request.data?.documents;
  if (!Array.isArray(documents) || documents.length < 1 || documents.length > 5) {
    throw new RangeError("Upload between 1 and 5 verification documents.");
  }
  const cleanDocuments = [...new Set(documents.map((path) => {
    const safePath = requiredText(path, "Verification document path", 1, 500);
    if (!safePath.startsWith(`sponsor-verification/${orgId}/${uid}/`) || safePath.includes("..")) {
      throw new TypeError("Verification document path is invalid.");
    }
    return safePath;
  }))];
  for (const path of cleanDocuments) {
    const [exists] = await bucket.file(path).exists();
    if (!exists) throw new HttpsError("failed-precondition", "A submitted verification document is missing.");
  }
  const privateRef = db.collection("sponsorOrganizationPrivate").doc(orgId);
  const orgRef = db.collection("sponsorOrganizations").doc(orgId);
  const [privateSnapshot, orgSnapshot] = await Promise.all([privateRef.get(), orgRef.get()]);
  if (!orgSnapshot.exists || !privateSnapshot.exists) throw new HttpsError("not-found", "Organization was not found.");
  if (orgSnapshot.data().verificationStatus === "verified") {
    throw new HttpsError("failed-precondition", "This organization is already verified.");
  }
  await privateRef.update({
    verificationDocuments: cleanDocuments,
    verificationSubmittedBy: uid,
    verificationSubmittedAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp()
  });
  await orgRef.update({ verificationStatus: "pending", updatedAt: FieldValue.serverTimestamp() });
  await auditRecord(uid, "organization.verification_submitted", [orgId], "organization", orgId, "unverified", "pending");
  return { verificationStatus: "pending" };
});

exports.reviewSponsorOrganization = sponsorCallable(async (request) => {
  const uid = requireUid(request);
  if (request.auth.token.platformAdmin !== true) {
    throw new HttpsError("permission-denied", "Only a platform administrator can review organizations.");
  }
  const orgId = requiredText(request.data?.orgId, "Organization ID", 1, 128);
  const decision = request.data?.decision;
  if (!["verified", "rejected"].includes(decision)) throw new HttpsError("invalid-argument", "Review decision is invalid.");
  const note = decision === "rejected" ? requiredText(request.data?.note, "Review note", 5, 1000) : "";
  const orgRef = db.collection("sponsorOrganizations").doc(orgId);
  const privateRef = db.collection("sponsorOrganizationPrivate").doc(orgId);
  const [orgSnapshot, privateSnapshot] = await Promise.all([orgRef.get(), privateRef.get()]);
  if (!orgSnapshot.exists || !privateSnapshot.exists) throw new HttpsError("not-found", "Organization was not found.");
  if (decision === "verified" && (!privateSnapshot.data().emailVerified || !privateSnapshot.data().verificationDocuments?.length)) {
    throw new HttpsError("failed-precondition", "Business email verification and manual document review are required.");
  }
  const fromStatus = orgSnapshot.data().verificationStatus;
  await db.runTransaction(async (transaction) => {
    transaction.update(orgRef, {
      verificationStatus: decision,
      verifiedAt: decision === "verified" ? FieldValue.serverTimestamp() : null,
      updatedAt: FieldValue.serverTimestamp()
    });
    transaction.update(privateRef, {
      reviewNote: note,
      reviewedBy: uid,
      reviewedAt: FieldValue.serverTimestamp()
    });
    const auditRef = db.collection("sponsorAuditLog").doc();
    transaction.create(auditRef, {
      actorUid: uid, action: `organization.${decision}`, orgId, orgIds: [orgId],
      targetType: "organization", targetId: orgId, fromStatus,
      toStatus: decision, createdAt: FieldValue.serverTimestamp()
    });
  });
  return { verificationStatus: decision };
});

exports.listSponsorReviewQueue = sponsorCallable(async (request) => {
  requireUid(request);
  if (request.auth.token.platformAdmin !== true) {
    throw new HttpsError("permission-denied", "Only a platform administrator can view organization reviews.");
  }
  const snapshot = await db.collection("sponsorOrganizations")
    .where("verificationStatus", "==", "pending").limit(50).get();
  const organizations = await Promise.all(snapshot.docs.map(async (item) => {
    const privateOrg = await db.collection("sponsorOrganizationPrivate").doc(item.id).get();
    return {
      id: item.id,
      name: item.data().name,
      website: item.data().website,
      industry: item.data().industry,
      verificationDocuments: privateOrg.exists ? privateOrg.data().verificationDocuments || [] : []
    };
  }));
  return { organizations };
});

exports.listSponsorReports = sponsorCallable(async (request) => {
  requireUid(request);
  if (request.auth.token.platformAdmin !== true) {
    throw new HttpsError("permission-denied", "Only a platform administrator can view safety reports.");
  }
  const snapshot = await db.collection("sponsorReports").where("status", "==", "new").limit(100).get();
  return {
    reports: snapshot.docs.map((item) => {
      const { reporterUid, orgId, reason, details, status, createdAt } = item.data();
      return { id: item.id, reporterUid, orgId, reason, details, status, createdAt };
    })
  };
});

exports.resolveSponsorReport = sponsorCallable(async (request) => {
  const uid = requireUid(request);
  if (request.auth.token.platformAdmin !== true) {
    throw new HttpsError("permission-denied", "Only a platform administrator can resolve safety reports.");
  }
  const reportId = requiredText(request.data?.reportId, "Report ID", 1, 128);
  const status = request.data?.status;
  if (!["actioned", "dismissed"].includes(status)) {
    throw new HttpsError("invalid-argument", "Report resolution is invalid.");
  }
  const ref = db.collection("sponsorReports").doc(reportId);
  const snapshot = await ref.get();
  if (!snapshot.exists || snapshot.data().status !== "new") {
    throw new HttpsError("not-found", "Open report was not found.");
  }
  const orgId = snapshot.data().orgId;
  await ref.update({
    status, reviewerUid: uid,
    reviewedAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp()
  });
  await auditRecord(uid, `report.${status}`, [orgId], "report", reportId, "new", status);
  return { status };
});

exports.setSponsorMember = sponsorCallable(async (request) => {
  const uid = requireUid(request);
  const orgId = requiredText(request.data?.orgId, "Organization ID", 1, 128);
  await requireOrgMember(orgId, uid, ["owner", "admin"]);
  const memberUid = requiredText(request.data?.memberUid, "Member UID", 1, 128);
  const role = request.data?.role;
  if (!["admin", "editor", "viewer"].includes(role)) throw new HttpsError("invalid-argument", "Member role is invalid.");
  const targetUser = await db.collection("users").doc(memberUid).get();
  if (!targetUser.exists || targetUser.data().role !== "Sponsor") {
    throw new HttpsError("failed-precondition", "Organization members must use a Sponsor account.");
  }
  const [targetAuth, privateOrg] = await Promise.all([
    getAuth().getUser(memberUid),
    db.collection("sponsorOrganizationPrivate").doc(orgId).get()
  ]);
  if (!targetAuth.emailVerified || !privateOrg.exists ||
      emailDomain(targetAuth.email) !== privateOrg.data().emailDomain) {
    throw new HttpsError("failed-precondition", "Organization members must verify an email on the business domain.");
  }
  const ref = db.collection("sponsorOrganizationMembers").doc(`${orgId}__${memberUid}`);
  const existing = await ref.get();
  if (existing.exists && existing.data().role === "owner") {
    throw new HttpsError("failed-precondition", "Organization ownership cannot be changed here.");
  }
  await ref.set({ orgId, userUid: memberUid, role, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  await auditRecord(uid, "organization.member_changed", [orgId], "member", memberUid, existing.data()?.role, role);
  return { role };
});

exports.createSponsorCampaign = sponsorCallable(async (request) => {
  const uid = requireUid(request);
  const orgId = requiredText(request.data?.orgId, "Organization ID", 1, 128);
  await requireOrgMember(orgId, uid, ["owner", "admin", "editor"]);
  const campaign = validateCampaign(request.data?.campaign);
  const status = request.data?.status === "active" ? "active" : "draft";
  if (status === "active") await requireVerifiedOrg(orgId);
  const ref = db.collection("sponsorCampaigns").doc();
  await ref.create({
    ...campaign, orgId, status, createdBy: uid, createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp()
  });
  await auditRecord(uid, "campaign.created", [orgId], "campaign", ref.id, null, status);
  return { campaignId: ref.id, status };
});

exports.updateSponsorCampaign = sponsorCallable(async (request) => {
  const uid = requireUid(request);
  const campaignId = requiredText(request.data?.campaignId, "Campaign ID", 1, 128);
  const ref = db.collection("sponsorCampaigns").doc(campaignId);
  const snapshot = await ref.get();
  if (!snapshot.exists) throw new HttpsError("not-found", "Campaign was not found.");
  const current = snapshot.data();
  await requireOrgMember(current.orgId, uid, ["owner", "admin", "editor"]);
  const campaign = validateCampaign(request.data?.campaign);
  const status = request.data?.status;
  if (!["draft", "active", "paused", "completed"].includes(status)) {
    throw new HttpsError("invalid-argument", "Campaign status is invalid.");
  }
  const allowedTransitions = {
    draft: ["active", "paused"],
    active: ["paused", "completed"],
    paused: ["active", "completed"],
    completed: []
  };
  if (status !== current.status && !allowedTransitions[current.status]?.includes(status)) {
    throw new HttpsError("failed-precondition", "Campaign status cannot transition from its current state.");
  }
  if (status === "active") await requireVerifiedOrg(current.orgId);
  await ref.update({ ...campaign, status, updatedAt: FieldValue.serverTimestamp() });
  await auditRecord(uid, "campaign.updated", [current.orgId], "campaign", campaignId, current.status, status);
  return { status };
});

exports.createTeamProfile = sponsorCallable(async (request) => {
  const uid = requireUid(request);
  const user = await db.collection("users").doc(uid).get();
  if (!user.exists || !["Player", "Teammate"].includes(user.data().role) || !user.data().gamerId) {
    throw new HttpsError("failed-precondition", "A Player or Teammate Gamer ID account is required to publish a team.");
  }
  const name = requiredText(request.data?.name, "Team name", 2, 80);
  const game = requiredText(request.data?.game, "Game", 2, 60);
  const description = requiredText(request.data?.description, "Team description", 20, 1000);
  const country = requiredText(request.data?.country, "Country", 2, 80);
  const ref = db.collection("teams").doc();
  await ref.create({
    name, game, description, country, captainUid: uid, captainGamerId: user.data().gamerId,
    status: "active", verificationStatus: "unverified",
    createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp()
  });
  await auditRecord(uid, "team.created", [], "team", ref.id, null, "active");
  return { teamId: ref.id };
});

exports.listSponsorDirectory = sponsorCallable(async (request) => {
  const uid = requireUid(request);
  const term = optionalText(request.data?.term, "Search", 80).toLowerCase();
  const [orgSnapshot, teamSnapshot, playerSnapshot, blockedSnapshot] = await Promise.all([
    db.collection("sponsorOrganizations").where("verificationStatus", "==", "verified").where("status", "==", "active").limit(50).get(),
    db.collection("teams").where("status", "==", "active").limit(50).get(),
    db.collection("publicProfiles").where("profileVisibility", "==", "public").limit(100).get(),
    db.collection("sponsorBlocks").where("ownerUid", "==", uid).limit(100).get()
  ]);
  const blockedOrgIds = new Set(blockedSnapshot.docs.map((item) => item.data().orgId));
  const includes = (record, fields) => !term || fields.some((field) => String(record[field] || "").toLowerCase().includes(term));
  const organizations = await Promise.all(orgSnapshot.docs.filter((item) => !blockedOrgIds.has(item.id)).map(async (item) => {
    const [campaigns, collaborations] = await Promise.all([
      db.collection("sponsorCampaigns").where("orgId", "==", item.id).limit(50).get(),
      item.data().publicPartnershipHistory
        ? db.collection("sponsorCollaborations").where("orgIds", "array-contains", item.id).limit(50).get()
        : Promise.resolve({ docs: [] })
    ]);
    const activeCampaigns = campaigns.docs.filter((campaign) => campaign.data().status === "active").map((campaign) => {
      const { title, description, game, deliverables, startsAt, endsAt } = campaign.data();
      return { id: campaign.id, title, description, game, deliverables, startsAt, endsAt };
    });
    const previousPartnerships = collaborations.docs.filter((collaboration) => collaboration.data().status === "accepted").map((collaboration) => {
      const data = collaboration.data();
      return { name: data.fromOrgId === item.id ? data.targetName : data.fromOrgName || "Partner organization", type: data.targetType };
    }).slice(0, 10);
    return {
      id: item.id,
      name: item.data().name,
      website: item.data().website,
      industry: item.data().industry,
      description: item.data().description,
      logoPath: item.data().logoPath || "",
      activeCampaigns,
      previousPartnerships
    };
  }));
  return {
    organizations: organizations
      .filter((item) => includes(item, ["name", "industry", "description"])).slice(0, 20),
    teams: teamSnapshot.docs.map((item) => {
      const { name, game, description, country, verificationStatus } = item.data();
      return { id: item.id, name, game, description, country, verificationStatus };
    })
      .filter((item) => includes(item, ["name", "game", "country", "description"])).slice(0, 20),
    players: playerSnapshot.docs.map((item) => {
      const { searchTokens, ...profile } = item.data();
      return { id: item.id, ...profile };
    }).filter((item) => includes(item, ["gamerTag", "gamerId", "currentTeam", "country", "playerRole"]) ||
      (item.preferredGames || []).some((game) => game.toLowerCase().includes(term))).slice(0, 20)
  };
});

exports.createSponsorCollaboration = sponsorCallable(async (request) => {
  const uid = requireUid(request);
  const fromOrgId = requiredText(request.data?.fromOrgId, "Organization ID", 1, 128);
  await requireOrgMember(fromOrgId, uid, ["owner", "admin", "editor"]);
  const sourceOrganization = await requireVerifiedOrg(fromOrgId);
  const targetType = request.data?.targetType;
  const targetId = requiredText(request.data?.targetId, "Partner ID", 1, 128);
  if (!["organization", "team", "player"].includes(targetType)) {
    throw new HttpsError("invalid-argument", "Partnership target type is invalid.");
  }
  const proposal = validateProposal(request.data?.proposal);
  let targetOrgId = "";
  let targetUid = "";
  let targetName = "";
  if (targetType === "organization") {
    targetOrgId = targetId;
    if (targetOrgId === fromOrgId) throw new HttpsError("invalid-argument", "Choose another organization.");
    const targetOrg = await requireVerifiedOrg(targetOrgId);
    targetName = targetOrg.name;
    targetUid = await findOrgOwnerUid(targetOrgId);
  } else if (targetType === "team") {
    const target = await db.collection("teams").doc(targetId).get();
    if (!target.exists || target.data().status !== "active") throw new HttpsError("not-found", "Team was not found.");
    targetUid = target.data().captainUid;
    targetName = target.data().name;
  } else {
    const index = await db.collection("gamerIdIndex").doc(targetId.toUpperCase()).get();
    if (!index.exists) throw new HttpsError("not-found", "Public Gamer ID profile was not found.");
    targetUid = index.data().ownerUid;
    const profile = await db.collection("publicProfiles").doc(targetUid).get();
    if (!profile.exists || profile.data().profileVisibility !== "public") {
      throw new HttpsError("not-found", "Public Gamer ID profile was not found.");
    }
    targetName = profile.data().gamerTag;
  }
  if (!targetUid) throw new HttpsError("failed-precondition", "The selected partner cannot receive proposals yet.");
  const orgIds = [...new Set([fromOrgId, targetOrgId].filter(Boolean))];
  if (targetOrgId) {
    const block = await db.collection("sponsorBlocks").doc(`${uid}__${targetOrgId}`).get();
    if (block.exists) throw new HttpsError("permission-denied", "This organization is blocked for your account.");
  }
  const recipientBlock = await db.collection("sponsorBlocks").doc(`${targetUid}__${fromOrgId}`).get();
  if (recipientBlock.exists) throw new HttpsError("permission-denied", "The selected partner has blocked this organization.");
  const ref = db.collection("sponsorCollaborations").doc();
  await ref.create({
    fromOrgId, fromOrgName: sourceOrganization.name,
    targetOrgId: targetOrgId || null, targetType, targetId, targetUid, targetName,
    orgIds, participantUids: [...new Set([uid, targetUid])],
    proposal, status: "pending", createdBy: uid,
    createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp()
  });
  await auditRecord(uid, "collaboration.proposed", orgIds, "collaboration", ref.id, null, "pending");
  return { collaborationId: ref.id, status: "pending" };
});

exports.respondSponsorCollaboration = sponsorCallable(async (request) => {
  const uid = requireUid(request);
  const collaborationId = requiredText(request.data?.collaborationId, "Collaboration ID", 1, 128);
  const decision = request.data?.decision;
  if (!["accepted", "rejected", "withdrawn"].includes(decision)) {
    throw new HttpsError("invalid-argument", "Collaboration response is invalid.");
  }
  const ref = db.collection("sponsorCollaborations").doc(collaborationId);
  const snapshot = await ref.get();
  if (!snapshot.exists) throw new HttpsError("not-found", "Collaboration was not found.");
  const data = snapshot.data();
  await db.runTransaction(async (transaction) => {
    const [currentSnapshot, sourceMember, targetMember] = await Promise.all([
      transaction.get(ref),
      transaction.get(db.collection("sponsorOrganizationMembers").doc(`${data.fromOrgId}__${uid}`)),
      data.targetOrgId
        ? transaction.get(db.collection("sponsorOrganizationMembers").doc(`${data.targetOrgId}__${uid}`))
        : Promise.resolve(null)
    ]);
    if (!currentSnapshot.exists || currentSnapshot.data().status !== "pending") {
      throw new HttpsError("failed-precondition", "This collaboration is no longer awaiting a response.");
    }
    const current = currentSnapshot.data();
    const canManageSource = sourceMember?.exists && ["owner", "admin", "editor"].includes(sourceMember.data().role);
    const canManageTarget = targetMember?.exists && ["owner", "admin", "editor"].includes(targetMember.data().role);
    const isSender = current.createdBy === uid || canManageSource;
    const isRecipient = current.targetUid === uid || (current.targetOrgId && canManageTarget);
    if (decision === "withdrawn" ? !isSender : !isRecipient) {
      throw new HttpsError("permission-denied", "You cannot respond to this collaboration.");
    }
    transaction.update(ref, {
      status: decision, respondedBy: uid,
      respondedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp()
    });
  });
  await auditRecord(uid, `collaboration.${decision}`, data.orgIds || [], "collaboration", collaborationId, "pending", decision);
  return { status: decision };
});

exports.createSponsorAgreement = sponsorCallable(async (request) => {
  const uid = requireUid(request);
  const collaborationId = requiredText(request.data?.collaborationId, "Collaboration ID", 1, 128);
  const collaboration = await db.collection("sponsorCollaborations").doc(collaborationId).get();
  if (!collaboration.exists || collaboration.data().status !== "accepted") {
    throw new HttpsError("failed-precondition", "An accepted partnership is required before creating an agreement.");
  }
  const data = collaboration.data();
  const [fromMember, targetMember] = await Promise.all([
    membership(data.fromOrgId, uid),
    data.targetOrgId ? membership(data.targetOrgId, uid) : Promise.resolve(null)
  ]);
  const canManageFrom = fromMember && ["owner", "admin", "editor"].includes(fromMember.role);
  const canManageTarget = targetMember && ["owner", "admin", "editor"].includes(targetMember.role);
  if (!canManageFrom && !canManageTarget && data.targetUid !== uid) {
    throw new HttpsError("permission-denied", "Only a partnership participant can create an agreement.");
  }
  const title = requiredText(request.data?.title, "Agreement title", 3, 120);
  const terms = requiredText(request.data?.terms, "Agreement terms", 50, 5000);
  const ref = db.collection("sponsorAgreements").doc();
  await ref.create({
    collaborationId,
    title,
    terms,
    fromOrgId: data.fromOrgId,
    targetOrgId: data.targetOrgId || null,
    orgIds: data.orgIds || [data.fromOrgId],
    participantUids: data.participantUids || [data.targetUid],
    partyKeys: [...new Set([`org:${data.fromOrgId}`, data.targetOrgId ? `org:${data.targetOrgId}` : `uid:${data.targetUid}`])],
    approvals: {},
    documentPaths: [],
    status: "pending_approval",
    createdBy: uid,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp()
  });
  await auditRecord(uid, "agreement.created", data.orgIds || [data.fromOrgId], "agreement", ref.id, null, "pending_approval");
  return { agreementId: ref.id, status: "pending_approval" };
});

exports.approveSponsorAgreement = sponsorCallable(async (request) => {
  const uid = requireUid(request);
  const agreementId = requiredText(request.data?.agreementId, "Agreement ID", 1, 128);
  const ref = db.collection("sponsorAgreements").doc(agreementId);
  const snapshot = await ref.get();
  if (!snapshot.exists) throw new HttpsError("not-found", "Agreement was not found.");
  const data = snapshot.data();
  let partyKey = "";
  for (const id of data.orgIds || []) {
    const member = await membership(id, uid);
    if (member && ["owner", "admin"].includes(member.role)) { partyKey = `org:${id}`; break; }
  }
  if (!partyKey && (data.partyKeys || []).includes(`uid:${uid}`) && (data.participantUids || []).includes(uid)) {
    partyKey = `uid:${uid}`;
  }
  if (!partyKey) throw new HttpsError("permission-denied", "You are not a party to this agreement.");
  const status = await db.runTransaction(async (transaction) => {
    const currentSnapshot = await transaction.get(ref);
    if (!currentSnapshot.exists || currentSnapshot.data().status !== "pending_approval") {
      throw new HttpsError("failed-precondition", "This agreement is not awaiting approval.");
    }
    const current = currentSnapshot.data();
    if (partyKey.startsWith("org:")) {
      const orgId = partyKey.slice(4);
      const memberSnapshot = await transaction.get(db.collection("sponsorOrganizationMembers").doc(`${orgId}__${uid}`));
      if (!memberSnapshot.exists || !["owner", "admin"].includes(memberSnapshot.data().role)) {
        throw new HttpsError("permission-denied", "Only an organization owner or administrator can approve this agreement.");
      }
    } else if (!(current.participantUids || []).includes(uid)) {
      throw new HttpsError("permission-denied", "You are not a party to this agreement.");
    }
    const approvals = { ...(current.approvals || {}), [partyKey]: true };
    const isApproved = current.partyKeys.every((key) => approvals[key] === true);
    transaction.update(ref, {
      approvals, status: isApproved ? "approved" : "pending_approval",
      updatedAt: FieldValue.serverTimestamp(),
      ...(isApproved ? { approvedAt: FieldValue.serverTimestamp() } : {})
    });
    return isApproved ? "approved" : "pending_approval";
  });
  await auditRecord(uid, "agreement.approved", data.orgIds || [], "agreement", agreementId, data.status, status);
  return { status };
});

exports.attachSponsorAgreementDocument = sponsorCallable(async (request) => {
  const uid = requireUid(request);
  const agreementId = requiredText(request.data?.agreementId, "Agreement ID", 1, 128);
  const path = requiredText(request.data?.path, "Document path", 1, 500);
  const agreementRef = db.collection("sponsorAgreements").doc(agreementId);
  const agreement = await agreementRef.get();
  if (!agreement.exists) throw new HttpsError("not-found", "Agreement was not found.");
  const data = agreement.data();
  const participant = (data.participantUids || []).includes(uid);
  const memberRoles = await Promise.all((data.orgIds || []).map((id) => membership(id, uid)));
  const canManageAgreement = memberRoles.some((member) => member && ["owner", "admin", "editor"].includes(member.role));
  const isParticipant = participant || canManageAgreement;
  if (!isParticipant || !path.startsWith(`sponsor-agreements/${agreementId}/${uid}/`) || path.includes("..")) {
    throw new HttpsError("permission-denied", "You cannot attach this agreement document.");
  }
  const [exists] = await bucket.file(path).exists();
  if (!exists) throw new HttpsError("failed-precondition", "Uploaded agreement document was not found.");
  await db.runTransaction(async (transaction) => {
    const currentSnapshot = await transaction.get(agreementRef);
    if (!currentSnapshot.exists) throw new HttpsError("not-found", "Agreement was not found.");
    const current = currentSnapshot.data();
    const memberSnapshots = await Promise.all((current.orgIds || []).map((orgId) =>
      transaction.get(db.collection("sponsorOrganizationMembers").doc(`${orgId}__${uid}`))
    ));
    const canManage = memberSnapshots.some((member) => member.exists &&
      ["owner", "admin", "editor"].includes(member.data().role));
    if (!(current.participantUids || []).includes(uid) && !canManage) {
      throw new HttpsError("permission-denied", "You cannot attach this agreement document.");
    }
    if ((current.documentPaths || []).length >= 5) {
      throw new HttpsError("resource-exhausted", "An agreement can contain up to five documents.");
    }
    transaction.update(agreementRef, {
      documentPaths: FieldValue.arrayUnion(path),
      updatedAt: FieldValue.serverTimestamp()
    });
  });
  await auditRecord(uid, "agreement.document_attached", data.orgIds || [], "agreement", agreementId, null, null);
  return { status: "attached" };
});

exports.blockSponsorOrganization = sponsorCallable(async (request) => {
  const uid = requireUid(request);
  const orgId = requiredText(request.data?.orgId, "Organization ID", 1, 128);
  if (request.data?.blocked === false) {
    await db.collection("sponsorBlocks").doc(`${uid}__${orgId}`).delete();
    await auditRecord(uid, "organization.unblocked", [orgId], "organization", orgId, "blocked", "unblocked");
    return { blocked: false };
  }
  const org = await db.collection("sponsorOrganizations").doc(orgId).get();
  if (!org.exists) throw new HttpsError("not-found", "Organization was not found.");
  await db.collection("sponsorBlocks").doc(`${uid}__${orgId}`).set({
    ownerUid: uid, orgId, createdAt: FieldValue.serverTimestamp()
  });
  await auditRecord(uid, "organization.blocked", [orgId], "organization", orgId, null, "blocked");
  return { blocked: true };
});

exports.submitSponsorReport = sponsorCallable(async (request) => {
  const uid = requireUid(request);
  const orgId = requiredText(request.data?.orgId, "Organization ID", 1, 128);
  const reason = requiredText(request.data?.reason, "Report reason", 3, 80);
  const details = optionalText(request.data?.details, "Report details", 1000);
  const org = await db.collection("sponsorOrganizations").doc(orgId).get();
  if (!org.exists) throw new HttpsError("not-found", "Organization was not found.");
  const ref = db.collection("sponsorReports").doc();
  await ref.create({ reporterUid: uid, orgId, reason, details, status: "new", createdAt: FieldValue.serverTimestamp() });
  await auditRecord(uid, "organization.reported", [orgId], "report", ref.id, null, "new");
  return { reportId: ref.id, status: "new" };
});

exports.getSponsorAuditLog = sponsorCallable(async (request) => {
  const uid = requireUid(request);
  const orgId = requiredText(request.data?.orgId, "Organization ID", 1, 128);
  const isAdmin = request.auth.token.platformAdmin === true;
  if (!isAdmin) await requireOrgMember(orgId, uid);
  const snapshot = await db.collection("sponsorAuditLog").where("orgIds", "array-contains", orgId).limit(100).get();
  return { events: snapshot.docs.map((item) => ({ id: item.id, ...item.data() })) };
});

module.exports = Object.assign(module.exports, {
  INDUSTRIES: [...INDUSTRIES],
  ORG_ROLES: [...ORG_ROLES],
  validateSponsorProfile,
  validateCampaign,
  validateProposal,
  emailDomain
});