# Circle Spin & Voting System

This is a Firebase-hosted web app for a rotating savings circle. It includes:

- an admin panel at `/admin`
- a member app at `/member`
- a secure backend spin function
- Firestore-backed participant entries and spin results
- Firebase Auth for admin sign-in

## Stack

- HTML
- CSS
- JavaScript
- Firebase Hosting
- Firebase Firestore
- Firebase Functions
- Firebase Authentication

## Project Structure

- `public/index.html`: landing page
- `public/admin.html`: admin panel
- `public/member.html`: member app
- `public/scripts/`: shared and page scripts
- `functions/index.js`: secure backend spin logic
- `firestore.rules`: Firestore security rules
- `firebase.json`: hosting and Firestore config

## Before You Run

1. Create a Firebase project in the Firebase console.
2. Enable `Authentication` and turn on `Email/Password`.
3. Create one admin user in Authentication.
4. Create a web app in Firebase and copy its config.
5. Duplicate `public/scripts/firebase-config.example.js` as `public/scripts/firebase-config.js`.
6. Paste your real Firebase config into `public/scripts/firebase-config.js`.
7. Replace the project id inside `.firebaserc`.

## Firestore Setup

Deploy these files:

- `firestore.rules`
- `firestore.indexes.json`

You will use these collections:

- `settings/currentCycle`
- `entries/{LOGIN_CODE}`
- `numbers/{NUMBER}`
- `publicResults/{LOGIN_CODE}`
- `auditLogs/{AUTO_ID}`

## Security Model

- Admin users sign in with Firebase Auth email/password.
- Members do not sign in with email/password. They use their generated login code on the member page.
- Members no longer write spin results directly to Firestore.
- The final spin assignment is done in `functions/index.js` through a callable Firebase Function.
- Firestore writes for entries, numbers, and public results are admin-only from the client side.

## Hosting Routes

- `/` landing page
- `/admin` admin panel
- `/member` member app

## Deploy

If the Firebase CLI is already installed:

```bash
npm run deploy
```

To deploy only the secure backend function:

```bash
npm run deploy:functions
```

Or deploy only hosting:

```bash
npm run deploy:hosting
```

## Suggested Next Steps

1. Add edit/delete actions for entries in the admin table.
2. Add CSV export for results.
3. Add audit logging for admin overrides.
4. Add a cycle history archive.
5. Add App Check before wider rollout.
