# YT Tech Hub

YT Tech Hub is an India-first esports talent hub prototype backed by Firebase.

## Current implementation

- Email/password Firebase Authentication
- Email verification and password reset controls
- Permanent YT Gamer IDs assigned by trusted Cloud Functions and stored in Firestore
- Public gamer profiles use the allowlisted `publicProfiles` collection; private account fields remain owner-only
- QR profile cards encode only the canonical public profile URL, with profile privacy controls and camera scanning
- Firebase-backed user profiles
- Achievement Proof submissions with server-side image normalization
- Reviewer-only achievement verification through callable Cloud Functions
- Sponsor organization, campaign, collaboration, agreement, reporting, and captain-managed team workflows are backed by callable Cloud Functions
- Least-privilege Firestore and Storage rules for the implemented features

Discovery, community, tournament, messaging, and analytics screens still contain sample or local-only behavior. The Sponsor Network and QR identity features require the documented Firebase configuration, rules/indexes, and Functions deployment before they are available on the live site; they have not been deployed or verified against production data.

## Local checks

Run the backend checks from the repository root:

```powershell
npm --prefix functions install
npm --prefix functions test
npm --prefix functions run check
```

The browser loads Firebase SDK modules from the official Firebase CDN. The Firebase web configuration in `index.html` identifies the public web app; never add service-account keys or other private credentials to the frontend.

## YT Gamer ID

See [FIREBASE_ACHIEVEMENTS.md](./FIREBASE_ACHIEVEMENTS.md) for the existing achievement Functions, Storage, reviewer-claim, CORS, and deployment requirements. Deploy rules and Functions only after reviewing the diff and testing against the intended Firebase project.

Gamer IDs and QR actions are described in [GAMER_ID.md](./GAMER_ID.md).

## Sponsor Network

The Sponsor Dashboard uses the existing Firebase Authentication accounts with the `Sponsor` role. Organization creation requires a verified business email whose domain matches the official website. Verification remains pending until an administrator reviews submitted documents; the UI does not create verification badges. Sponsor callables require Firebase App Check, so configure the reCAPTCHA v3 site key in the `firebase-app-check-site-key` meta tag in `index.html` and enable the matching App Check provider for the Firebase project before deployment.

The backend uses `sponsorOrganizations`, private organization records, membership records, campaigns, collaborations, agreements, reports, blocks, and audit-log collections; client writes are denied by Firestore rules. Public organization and team discovery is projected through callables. Teams are captain-managed records, not imported from an external team provider. Sponsor file access is controlled by Storage rules and organization/participant membership.

Before deploying, configure App Check and the platform-admin custom claim, validate the Firestore and Storage rules in Firebase emulators, and deploy the Functions, rules, and indexes together:

```powershell
npx firebase-tools deploy --only functions,firestore:rules,firestore:indexes,storage --project yt-esports-ad314
```

Hosting must also be deployed for canonical QR profile links to resolve:

```powershell
npx firebase-tools deploy --only hosting --project yt-esports-ad314
```

No deployment or production workflow verification has been performed as part of this change.
