# Contributing to Firesign

Firesign is a small, self-hosted tool for one sender and two signers per PDF. Read [the architecture](docs/ARCHITECTURE.md) before changing the signing flow, data model or security rules.

## Set up

Use Node **22.23.4 or a newer 22.x release** (`nvm install && nvm use`), Java 21+, and Firebase CLI 15.35.0. Then, from the repository root:

```bash
npm install --global firebase-tools@15.35.0
npm --prefix functions ci --engine-strict
npm --prefix web ci --engine-strict
cd web && npx playwright install chromium && cd ..
```

See [local development](docs/ARCHITECTURE.md#local-development) for starting the app. No production project, Gmail account or service account is required for tests.

## Before opening a pull request

```bash
npm run check
npm run audit
npm run test:emulators
```

Stop your development emulators and web server before the last command. It starts fresh emulator processes on the configured ports and resets the `demo-firesign` database and bucket. Do not point tests at an emulator session containing data you want to keep. The browser suite starts its own Vite server and does not reuse an existing one.

Keep changes focused. Explain the problem, resulting behavior and validation in your pull request. Add regression coverage for changes to authorization, expiration, rate limiting, PDF integrity or concurrent signing. Use synthetic PDFs and `example.test` email addresses. Never include deployment configuration, signing links or real contracts.

The Firebase web SDK is pinned to 12.19.0 to keep the toolchain on Node 22. Its app/app-compat overrides keep peer dependencies on the corresponding SDK versions. Both packages override `@grpc/grpc-js` to 1.14.7 to avoid vulnerable transitive versions. When updating these pins, check engine compatibility, run the full emulator suite, and audit development dependencies too.

Report normal bugs through GitHub Issues with reproduction steps, expected/actual results and software versions. For vulnerabilities, follow [SECURITY.md](SECURITY.md) instead. Contributions are provided under the project's MIT license.
