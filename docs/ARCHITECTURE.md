# Firesign — Architecture

This document explains how Firesign is built, so you can pick the project up, change it and deploy it.

## Scope

- **One owner** (the person who deploys the app) sends PDFs and is always one of the two signers.
- **One external signer** per document. They have no account: they sign through a unique link sent by email.
- **Simple electronic signature** (eIDAS "SES"): the evidence is an email-verified link, timestamps, IP address, user agent and SHA-256 fingerprints, written on a certificate page appended to the signed PDF.

Out of scope: multiple senders or teams, more than two signers, advanced or qualified signatures (X.509 / PAdES, identity verification), templates and reminders.

## Stack

| Layer | Choice |
|---|---|
| Front end | React 19, Vite, TypeScript, Tailwind CSS 4, react-pdf (pdf.js), signature_pad |
| Back end | Cloud Functions for Firebase (2nd gen, Node 22), region `europe-west1` |
| Data | Firestore (documents, events), Cloud Storage (PDFs) |
| Auth | Firebase Auth (Google), owner identified by the custom claim `owner: true` |
| PDF | pdf-lib + @pdf-lib/fontkit, Noto Sans embedded in full (OFL) |
| Email | nodemailer through Gmail SMTP with an app password (behind a `Mailer` interface) |
| Tests | Vitest (unit, rules, integration on the emulators), Playwright (end to end) |

The interface and the emails are in French.

## Repository layout

```
firebase.json              Hosting, Functions, rules and emulator configuration
firestore.rules            Owner-only access; server-only fields cannot be written by clients
storage.rules              Owner-only; originals writable only while the document is a draft
firestore.indexes.json     (status, expiresAt) index used by the expiry job
*.example                  Templates for the local, untracked deployment config

functions/
  src/shared/              Types and constants shared with the web app (imported through @shared)
  src/params.ts            OWNER_EMAIL, GMAIL_USER, APP_URL params; GMAIL_APP_PASSWORD secret
  src/setup.ts             initializeApp + region; imported first by index.ts
  src/lib/                 crypto, client info, auth guard, Firestore/Storage helpers, value validation
  src/lib/pdf/stamp.ts     Draws field values into the PDF (rotation- and MediaBox-aware)
  src/lib/pdf/certificate.ts  Appends the certificate page
  src/lib/mail/            Mailer (Gmail or emulator outbox) and email templates
  src/owner/               sendDocument, resendInvitation, cancelDocument, duplicateDocument, deleteDocument
  src/signer/              getSigningSession, declineDocument, submitSignature
  src/finalize.ts          Integrity check of the original + in-memory build of the final PDF
  src/scheduled.ts         Daily expiry of pending documents
  scripts/                 Owner setup, emulator accounts/secrets and build asset copying
  test/unit|rules|int/     Vitest suites

web/
  src/lib/                 Firebase init, typed callables, coordinate mapping, PDF checks, hashing
  src/components/          Shell, PdfPages, FieldBox, SignatureInput (dialog), DocActions, StatusPill
  src/pages/               Login, Dashboard, NewDocument, Editor, DocumentDetail, Sign
  e2e/                     Playwright flow and the PDF fixture generator
```

## Data model

`documents/{docId}`, see `functions/src/shared/types.ts`:

- `title`, `status`: `draft | pending | signed | declined | cancelled | expired`.
- `signers`: `[owner, signer]`, each with `name` and `email`. The server adds `signedAt`, `openedAt`, `ip` and `userAgent`.
- `fields[]`: `{ id, page, x, y, width, height, type: signature|date|text, role: owner|signer }`. Coordinates are in **PDF points, absolute user space** (bottom-left origin, MediaBox offset included, unrotated page).
- Server-only: `values` (PNG base64 or text per field), `tokenHash`, `originalSha256`, `finalSha256`, `sentAt`, `expiresAt`, `completedAt`, `finalPath`, `declineReason`.

`documents/{docId}/events/{id}`: `{ type, at, ...}` audit trail (sent, resent, opened, signed, declined, cancelled, expired, finalized).

Storage: `documents/{docId}/original.pdf` and `documents/{docId}/final-<hex>.pdf`. Each finalization attempt writes its own file name, and `finalPath` points to the one that was committed.

Server-only `_rateLimits/{key}` counters enforce request budgets across all function instances. Counter records contain counts, window start times and cleanup timestamps. The scheduled job deletes counters after 24 hours of inactivity.

## Flows

**Owner (authenticated, `owner` claim)**
1. Creates a `draft` document in Firestore, then uploads `original.pdf`. Storage rules check that the document is still a draft.
2. Places fields in the editor. The layout autosaves while the document is a draft.
3. Calls `sendDocument` with the values for their own fields. The server:
   - re-reads and validates the PDF and the fields;
   - decodes every PNG, with a pixel cap;
   - computes `originalSha256`;
   - rebuilds `signers` from name and email only;
   - stores the hash of a 32-byte random token;
   - sets `status = pending` and `expiresAt = +30 days`;
   - emails the link `APP_URL/s/{docId}#t={token}`. The token is in the URL fragment, so it is never sent to the hosting server.
4. If the invitation got lost (spam, deleted), `resendInvitation` emails a new link for a `pending`, unexpired document. Only the token hash is stored, so the server mints a new token and the previous link stops working. The deadline is unchanged. If the email fails, the previous token hash is restored.

**Signer (no account)**
1. `getSigningSession` resolves the token. Unknown, tampered, cancelled, expired or used links all get the same `not-found` error. It returns the original PDF with the owner's values already stamped, plus the signer's fields. The first call records `openedAt`.
2. `submitSignature`:
   - validates the values and decodes the PNGs;
   - checks the original's hash;
   - builds the final PDF (stamped fields and certificate) **in memory**, then uploads it;
   - commits `status = signed` and its audit events in a transaction that checks the token and expiration again, then emails the PDF to both parties.

   A failure before the commit leaves the document `pending` with a working link. When two submissions race, the one that loses deletes its file.
3. `declineDocument` records a refusal (with an optional reason) and notifies the owner.

**Expiry:** `expireDocuments` runs daily at 03:00 Europe/Paris. `resolveSigner` also expires a document lazily when its link is opened after the deadline. Both paths re-read the current status and expiration in a transaction and write the audit event atomically. A stale query cannot overwrite a completed signature, cancellation or refusal; concurrent expiry runs produce one event.

## Security model

- Firestore and Storage are readable only by users with the `owner` claim. Clients cannot write the server-only fields, and the owner can only edit drafts.
- Signer requests are limited transactionally to 300 per minute across all instances, including invalid links. After token validation, each document allows 30 previews, 6 submissions and 6 refusals per minute. Limits are shared across instances and do not rely on spoofable forwarding headers. See [SECURITY.md](../SECURITY.md) for costs and remaining denial-of-service limitations.
- Every callable checks its caller: owner callables assert the claim; signer callables require the token. Tokens are compared in constant time against the stored SHA-256.
- The certificate's integrity story:
  - the certificate page contains the original's SHA-256;
  - the final PDF's SHA-256 is in the completion email and in Firestore;
  - the dashboard's "Vérifier un PDF" hashes a file locally and looks it up.

## PDF details

- The web editor converts screen rectangles with pdf.js `viewport.convertToPdfPoint`. That handles rotation and MediaBox offsets, so the server draws at the stored coordinates as they are.
- `stamp.ts` compensates for `/Rotate` so stamps appear upright, and centers content in its field.
- Noto Sans is embedded **in full**: pdf-lib's font subsetting drops glyph outlines (digits rendered blank). Characters the font lacks (CJK, emoji) are replaced with `?`.
- Date fields are filled server-side with each role's signing date (`dd/MM/yyyy`, Europe/Paris).

## Local development

Prerequisites: Node 22.23.4 or a newer 22.x release, Firebase CLI 15.35.0, and Java 21+. Browser tests use Playwright Chromium (`cd web && npx playwright install chromium`). Set `PLAYWRIGHT_CHANNEL=chrome` to use an installed Google Chrome instead.

```bash
npm --prefix functions ci --engine-strict && npm --prefix web ci --engine-strict
npm --prefix functions run build
node functions/scripts/prepare-emulators.mjs # local dummy secret; never reads the production Gmail secret
firebase emulators:start --project demo-firesign --only auth,firestore,storage,functions
node functions/scripts/dev-seed.mjs            # in another terminal: creates the test accounts
npm --prefix web run dev                       # http://localhost:5180
```

In development the login page shows an emulator-only form (`owner@example.test`). Emails are not sent: they are written to the `_outbox` collection, which you can browse in the Emulator UI. The emulators read `functions/.env.demo-firesign`.

Tests (stop the development emulators and Vite first; tests reset emulator data):

```bash
npm run check                         # typecheck, build, lint, unit tests
npm run audit                         # includes development dependencies
npm run test:emulators                # rules + integration + browser flow, one emulator session

# Individual suites:
npm --prefix functions test            # unit
npm --prefix functions run test:rules  # security rules (starts emulators)
npm --prefix functions run test:int    # callables on the emulators
npm --prefix web test                  # web unit tests
npm --prefix web run e2e               # Playwright end-to-end flow (starts emulators)
```

## Deployment notes and gotchas

See the README for the step-by-step setup. Things that are easy to miss:

- **Blaze plan** is required (Cloud Functions, Secret Manager, Cloud Scheduler).
- **Storage rules call `firestore.get`**. The Storage service agent needs `roles/firebaserules.firestoreServiceAgent`, or every upload is rejected.
- **CORS on the bucket**: the editor reads PDFs with `getBytes`, so the bucket needs a GET-only CORS rule for your hosting domains (`storage.cors.example.json`).
- **Public invoker**: callables must be invokable by `allUsers`, because authorization happens inside the function. All signer callables declare `invoker: "public"` explicitly. Owner callables still enforce the owner claim.
- **Artifact cleanup**: run `firebase functions:artifacts:setpolicy` once to avoid accumulating container images.

## Known limitations

- CJK and emoji render as `?` in the PDF (no fallback font).
- App Check is not configured. Application rate limits do not prevent all network-level attacks or invocation/Firestore charges.
- Email notifications have no automatic retry. A completion or refusal stays committed even if its notification fails; the error is logged. The signer is not told that delivery is guaranteed.
- If the PDF upload fails right after a draft is created, an empty draft remains.
- Only 90° rotation was checked visually; 180°, 270° and CropBox ≠ MediaBox rely on the placement math.
