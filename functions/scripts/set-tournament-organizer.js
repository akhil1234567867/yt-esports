"use strict";

const { initializeApp } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
const { getFirestore } = require("firebase-admin/firestore");

async function main() {
  const [action, uid] = process.argv.slice(2);
  if (!["grant", "revoke"].includes(action) || !uid || process.argv.length !== 4) {
    throw new Error("Usage: node scripts/set-tournament-organizer.js <grant|revoke> <firebase-user-uid>");
  }
  const projectId = process.env.FIREBASE_PROJECT_ID || "yt-esports-ad314";
  initializeApp({ projectId });
  const auth = getAuth();
  const user = await auth.getUser(uid);
  const claims = { ...(user.customClaims || {}) };
  const userRef = getFirestore().collection("users").doc(uid);
  const userSnapshot = await userRef.get();
  if (!userSnapshot.exists) throw new Error("The Firebase user profile does not exist.");

  if (action === "grant") {
    claims.tournamentOrganizer = true;
    await userRef.set({ role: "Organizer" }, { merge: true });
  } else {
    delete claims.tournamentOrganizer;
    if (userSnapshot.data().role === "Organizer") await userRef.set({ role: "Player" }, { merge: true });
  }
  await auth.setCustomUserClaims(uid, claims);
  console.log(`Tournament organizer permission ${action} for ${uid} in ${projectId}.`);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
