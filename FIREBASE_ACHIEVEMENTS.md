# Achievement proof and verification setup

The browser UI uses Firebase Storage for temporary evidence uploads and calls the `submitAchievement` and `reviewAchievement` Cloud Functions in `us-central1`. A submission can include any combination of a player photo, certificate image, tournament photo, and points/leaderboard screenshot, or a public certificate/results link. Each uploaded image is validated and normalized on the server. Images remain private to the submitting player and authorized reviewers; the callable creates the pending Firestore record and is the only path that can update a review status. The browser does not contain reviewer credentials or an admin flag.

## Deploy to `yt-esports-ad314`

1. In Firebase Console, enable Cloud Storage and create/select the configured project bucket. Enable Cloud Firestore and Firebase Authentication (email/password, as already used by the site). Cloud Functions deployment requires the Blaze billing plan.
2. Install the Firebase CLI and authenticate with an account authorized to deploy Functions, Firestore rules, and Storage rules.
3. From the repository root, install function dependencies and deploy:

   ```powershell
   npm --prefix functions install
   firebase deploy --project yt-esports-ad314 --only functions,firestore:rules,storage
   ```

   This deploys `firestore.rules`, `storage.rules`, and the two callable functions. Configure the website's deployed hostname as an Authentication authorized domain. Serve the site over HTTPS.
4. Evidence previews use authenticated Storage reads (`getBlob`), not long-lived download-token URLs. Add your exact production hostname to `storage.cors.json`, then apply the bucket CORS policy (the default bucket name from this project's web config is shown):

   ```powershell
   gcloud storage buckets update gs://yt-esports-ad314.firebasestorage.app --cors-file=storage.cors.json
   ```

   Reapply this command after editing the allowed origins. CORS is not authorization; the Storage rules still enforce owner/reviewer access.
5. Test a submission with a real signed-in test user. Check that each selected temporary image is normalized to a JPEG under `achievement-proofs/{uid}/{submissionId}/{proof-type}.jpg`, and the matching `achievementSubmissions/{submissionId}` record starts with `status: "pending"`. Confirm the owner sees the proof and a different ordinary user cannot read it.

## Grant reviewer access

Reviewer access is a Firebase Authentication custom claim set only by a trusted operator with Firebase Admin IAM permissions. Never add a reviewer switch or claim-setting endpoint to the browser.

Use Application Default Credentials from a trusted administrator workstation or server. Do not commit credentials or service-account keys:

```powershell
gcloud auth application-default login
node functions/scripts/set-reviewer.js grant FIREBASE_USER_UID
```

To revoke access:

```powershell
node functions/scripts/set-reviewer.js revoke FIREBASE_USER_UID
```

The reviewer must refresh their ID token by signing out and back in. The reviewer queue is visible only when the ID token has `achievementReviewer: true`; the callable independently checks that claim, rejects self-review, and only transitions pending records to `verified` or `rejected`. Rejections require a reviewer note.

## Enable live tournaments

Tournament listings are public Firestore records; organizer publishing, registration, and stage changes are validated by Cloud Functions. Registration records are private to the player and the event's organizer. No seeded demo event is presented as a real tournament.

1. Grant tournament-management access only to a trusted organizer account using administrator Application Default Credentials:

   ```powershell
   gcloud auth application-default login
   node functions/scripts/set-tournament-organizer.js grant FIREBASE_USER_UID
   ```

   Revoke access with `node functions/scripts/set-tournament-organizer.js revoke FIREBASE_USER_UID`. The organizer must sign out and back in to refresh the custom claim.
2. Deploy the callable functions, Firestore rules, indexes, and website:

   ```powershell
   firebase deploy --project yt-esports-ad314 --only functions,firestore:rules,firestore:indexes,hosting
   ```

3. Sign in with an organizer account to publish an event. Players must sign in and complete an account profile confirming they are at least 16 to register. The event stage must be advanced by its organizer.

## Configure AI help

The AI help mode uses the provider-neutral `askEsportsAssistant` callable when the site is not running inside Claude. It requires a signed-in user and is limited to 10 requests per minute per user. Configure a public HTTPS OpenAI-compatible chat-completions endpoint and model; the endpoint value should include its complete path (for example, `/v1/chat/completions`).

1. Set the API key as a Firebase Functions secret. Do not put it in website code, source control, or client-side configuration:

   ```powershell
   firebase functions:secrets:set AI_API_KEY --project yt-esports-ad314
   ```

2. Deploy Functions and provide the `AI_API_URL` and `AI_MODEL` string parameter values when prompted:

   ```powershell
   firebase deploy --project yt-esports-ad314 --only functions
   ```

   Use an HTTPS URL for `AI_API_URL`. `AI_MODEL` must be a model supported by the configured endpoint. Deploy again whenever these parameter values change. The UI displays an explicit setup message if configuration is incomplete.

Users should not include passwords, contact details, identity documents, or other private information in AI prompts. For tournament proof, uploaded images and optional certificate/results links are submitted as claims; only an authorized reviewer can mark an achievement verified.

## Local checks

Run `npm --prefix functions test` for input, date, file metadata, image dimension, and review-decision validation. Run `npm --prefix functions run check` for backend JavaScript syntax. These checks do not replace deploying the rules/functions or a live Storage/Firestore permission test.
