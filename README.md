# Firesign

**Early beta.** Self-hosted, with a deliberately small scope. See [security boundaries](SECURITY.md) before deploying.

A small, self-hosted e-signature tool on Firebase. Upload a PDF, place the signature fields, sign your part, and send it: the other person gets a link by email, signs in their browser without an account, and you both receive the signed PDF with a certificate page.

![Documents](docs/screenshots/dashboard.png)

| Placing fields | Document details |
|---|---|
| ![Editor](docs/screenshots/editor.png) | ![Document](docs/screenshots/document.png) |

## Features

- Drag-and-drop field placement: signature, date (filled automatically) and short text, for you or the other signer
- Draw or type a signature; mobile-friendly signing page
- Signed PDF with a certificate page: names, emails, timestamps, IP addresses, user agents and the SHA-256 of the original
- Final PDF emailed to both parties, with its SHA-256; built-in "verify a PDF" check
- Document list with views, a detail page with an audit trail, and resend, cancel, duplicate and delete actions
- Links expire after 30 days and work once
- Interface in French

Firesign is built for **one sender** (whoever deploys it) and **two signers per document**: you and one other person. Its architecture is described in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

> **Legal note:** Firesign produces a *simple electronic signature* in the sense of the eIDAS regulation. It is suitable for many everyday agreements, but not where an advanced or qualified signature is required. This software comes with no warranty and is not legal advice.

## Deploy your own

You need Node **22.23.4 or a newer 22.x release** (see `.nvmrc`), the [Firebase CLI](https://firebase.google.com/docs/cli) **15.35.0**, the [gcloud CLI](https://cloud.google.com/sdk/docs/install) and a Gmail account with 2-Step Verification.

1. **Create a Firebase project** and switch it to the **Blaze** plan. Configure a budget alert and review Firebase pricing for your usage.
2. In the console:
   - enable **Authentication → Google**;
   - create a **Firestore** database (for example in `europe-west1`);
   - initialize **Storage** in the same location.
3. Clone the repository and install the dependencies:
   ```bash
   npm --prefix functions ci --engine-strict
   npm --prefix web ci --engine-strict
   npm install --global firebase-tools@15.35.0
   firebase login
   ```
4. Configure the project:
   ```bash
   cp .firebaserc.example .firebaserc                # set your project id
   cp functions/.env.example functions/.env          # OWNER_EMAIL, GMAIL_USER, APP_URL
   cp web/.env.production.example web/.env.production
   cp storage.cors.example.json storage.cors.json    # set your hosting domains
   ```
   Fill `web/.env.production` from *Project settings → Your apps → Web app* (create one if needed).
5. Store a [Gmail app password](https://myaccount.google.com/apppasswords) (16 characters, without spaces) as a secret:
   ```bash
   firebase functions:secrets:set GMAIL_APP_PASSWORD
   ```
6. Grant the Storage service agent read access to Firestore (the Storage rules need it), then apply the CORS rule:
   ```bash
   gcloud projects add-iam-policy-binding YOUR_PROJECT_ID \
     --member="serviceAccount:service-YOUR_PROJECT_NUMBER@gcp-sa-firebasestorage.iam.gserviceaccount.com" \
     --role="roles/firebaserules.firestoreServiceAgent" --condition=None
   gcloud storage buckets update gs://YOUR_BUCKET --cors-file=storage.cors.json
   ```
7. Build and deploy:
   ```bash
   npm --prefix web run build
   firebase deploy
   firebase functions:artifacts:setpolicy --location europe-west1 --days 7 --force
   ```
8. Sign in once on your site with Google, then make yourself the owner and sign in again:
   ```bash
   gcloud auth application-default login   # if needed
   node functions/scripts/set-owner.mjs you@example.com
   ```

If signing fails with an `internal` error right after the first deploy, check that every function can be invoked publicly. See *Deployment notes* in the architecture doc.

## Development

Everything runs locally on the Firebase emulators, with an emulator-only login and emails captured in Firestore instead of being sent. See [Local development](docs/ARCHITECTURE.md#local-development) for the commands and the test suites (unit, security rules, integration, Playwright end to end).

## Contributing and publishing

See [CONTRIBUTING.md](CONTRIBUTING.md) for the checks to run and [SECURITY.md](SECURITY.md) for private vulnerability reports. GitHub Actions runs the checks on pushes and pull requests. The [publication guide](docs/PUBLISHING.md) covers clean history and the production smoke test.

## License

[MIT](LICENSE). The bundled Noto Sans font is under the [SIL Open Font License](functions/src/lib/fonts/OFL.txt).
