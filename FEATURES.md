# Features and User Stories

This document converts the provided feature list into actionable user stories with acceptance criteria.

## 1. Notifications (Follow, Likes, Comments, Team Invites)

User Story:
- As a user, I want to receive in-app notifications for follows, likes, comments, and team invites so that I can stay informed about activity relevant to me.

Acceptance Criteria:
- Notifications appear in a notifications center accessible from the header.
- Each notification shows type (follow, like, comment, invite), source user/team, timestamp, and a short message.
- Unread notifications are visually distinct and count is shown on the notifications icon.
- Clicking a notification navigates to the relevant content (profile, post, or team page) and marks it read.
- Users can mark all notifications as read or clear individual notifications.

## 2. In-app Messaging (Player and Team Chat)

User Story:
- As a user, I want to send and receive messages with players and teams so I can coordinate and chat.

Acceptance Criteria:
- Real-time 1:1 messaging between players.
- Team chat rooms where members can send messages visible to the team.
- Message list shows sender, timestamp, read receipts, and message text.
- Users can start a conversation from a profile or team page.

## 3. Groups / Clubs

User Story:
- As a user, I want to create and join groups (by game, city, college, or community) so I can connect with people who share interests.

Acceptance Criteria:
- Users can create groups with a name, description, and privacy setting (public/private).
- Groups have pages with member lists, posts, and events.
- Group admins can moderate posts and manage membership.

## 4. Search (Gamers, Teams, Posts, Tournaments)

User Story:
- As a user, I want to search for gamers, teams, posts, and tournaments so I can discover content and people.

Acceptance Criteria:
- A search input is available in the header.
- Results are categorized (players, teams, posts, tournaments) with quick filters.
- Search supports partial matches and sorting by relevance or recency.

## 5. Saved Posts

User Story:
- As a user, I want to save favourite clips and posts so I can view them later.

Acceptance Criteria:
- Each post/clip has a `Save` action.
- Saved items are accessible via a `Saved` page in the user profile.
- Users can remove items from saved list.

## 6. Content Moderation (Reports, Blocks, Admin Review)

User Story:
- As a user, I want to report abusive content and block users, and as an admin, I want to review reports so the community stays safe.

Acceptance Criteria:
- Users can report posts, comments, or users with predefined reason categories and optional text.
- Users can block other users; blocked users cannot message or interact with the blocker.
- Admin dashboard lists reports with context, reporter, timestamp, and status (new/in-review/resolved).
- Admins can take actions: remove content, warn, suspend, or ban user.

## 7. Profile Privacy

User Story:
- As a user, I want to control what profile data is public so I can protect my privacy.

Acceptance Criteria:
- Users can set profile visibility: Public / Friends-only / Private.
- Privacy settings affect who can see posts, activity, and profile details.
- Privacy changes are effective immediately and reflected in API responses.

## 8. Player Progression

User Story:
- As a player, I want to set practice goals, track my streak, and earn milestones so I can see my improvement over time.

Acceptance Criteria:
- Players can set a weekly practice goal and log practice sessions.
- The dashboard shows consecutive-day streaks, weekly goal progress, total practice time, and session count.
- Milestones unlock for practice consistency and Firebase-verified achievements.
- Progress is stored per signed-in account on the current device and is clearly identified as self-reported local data.
- Practice logs never change official achievement verification or leaderboard results.

## 9. Cross-game Gamer Identity

User Story:
- As a player, I want one permanent YT Gamer ID with separate handles for each game so teams can find my gaming identity across titles.

Acceptance Criteria:
- Each player receives one account-linked YT Gamer ID that does not change when their gamer tag changes.
- Players can select up to five games and add a distinct in-game handle for each.
- Public profiles show the selected games and their corresponding handles without exposing private account information.
- Search can find public profiles by a game-specific handle.

## 10. Achievement Proof and Verification

User Story:
- As a player, I want to submit tournament results with supporting proof so authorized reviewers can verify my achievements.

Acceptance Criteria:
- A submission includes tournament details, an evidence image, and an optional public certificate or results URL.
- PDF files are not uploaded; players can provide an HTTPS link to the organizer's certificate or results page.
- Submissions remain pending until an authorized reviewer approves or rejects them.
- Only reviewer-approved achievements appear as verified; submitted proof links are not treated as verification by themselves.

## 11. AI Player Help

User Story:
- As a player, I want an AI helper to answer platform questions and provide practical esports guidance.

Acceptance Criteria:
- The helper has a dedicated User help mode alongside player analysis and tournament-planning modes.
- Users can ask follow-up questions; the assistant must not claim to verify results or invent player data.
- The AI provider is configured server-side, requests require sign-in, and user prompts are sent through a Firebase callable function.
- The interface warns users not to share sensitive information and states that AI answers are advisory.

## 12. Live Tournaments

User Story:
- As a player, I want to find and register for real tournaments, and as an organizer, I want to publish and manage event stages.

Acceptance Criteria:
- Organizer-published tournaments appear on the tournament page and homepage from live Firebase data.
- Players can register once for an open event; registration capacity and age requirements are enforced by the backend.
- Only the tournament's authorized organizer can advance its stages.
- Demo brackets and registrations are not shown as real event data.

## 13. Administrative Audit Foundation

- Achievement decisions, player-verification decisions, tournament creation, and tournament-stage changes write an audit entry in the same Firestore transaction as the change.
- Audit entries contain actor, action, target, status transition, and server timestamp; client-side writes are denied and application flows only append entries.
- Only accounts with the `platformAdmin` Firebase custom claim can read audit entries, through the paginated `listAdminAuditLog` callable or Firestore rules.
- Grant or revoke the claim with `node scripts/set-platform-admin.js <grant|revoke> <firebase-user-uid>` from the `functions` directory, after explicitly setting `FIREBASE_PROJECT_ID` and using trusted Firebase Admin credentials. Existing custom claims are preserved; users may need to refresh their ID token before the claim takes effect.

## 14. Home and Feature Navigation

- Home links to the platform's player, community, team, tournament, achievement, sponsor, ranking, account, and AI sections.
- Feature cards label preview-only or not-yet-connected experiences so they are not mistaken for live data.
- The main menu exposes the available routes on desktop and through an expandable, scrollable menu on mobile.
- Tournament records are not deleted by presentation changes; the page only displays events returned by the Firebase query and shows loading, empty, or error states.

---

Next steps:
- Convert these stories into issues and tasks in the project tracker.
- Optionally scaffold a minimal UI prototype (pick which features to mock first).
