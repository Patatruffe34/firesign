# Firesign web app

React, TypeScript and Vite frontend for Firesign. Start with the [project README](../README.md) and [contributing guide](../CONTRIBUTING.md).

Use Node 22.23.4 or a newer 22.x release. Install with `npm ci --engine-strict` in this directory. Development mode connects only to the local Firebase emulators; production reads the variables described in `.env.production.example`.

- `npm run dev`: local UI on port 5180.
- `npm run lint`: lint with warnings treated as failures.
- `npm test`: unit tests.
- `npm run build`: typecheck and production build.
- `npm run e2e`: start emulators, seed synthetic accounts and run Playwright. Stop any existing emulator/Vite processes first; test data is reset.

Install the browser with `npx playwright install chromium`. The repository-level `npm run test:emulators` runs rules, integration and browser tests together.
