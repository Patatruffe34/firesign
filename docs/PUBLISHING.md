# Publishing and release checks

## Publish a reviewed branch

Review the complete reachable history of the branch you intend to publish. Removing a file in the latest commit does not remove earlier copies. Check both source files and binary assets such as screenshots and PDFs. Never commit production `.env` files, service account credentials, real signing links or contracts.

This project's prepared `public` branch has a clean initial snapshot and the publication fixes. When publishing that local branch to a new, empty GitHub repository:

```bash
git status --short
git log --oneline public
git ls-tree -r --name-only public
git remote add origin YOUR_GITHUB_REPOSITORY_URL
git push -u origin public:main
```

Push only the reviewed branch. Do not use `--all`, `--mirror`, or push unrelated tags; other local branches can retain earlier deployment settings or internal notes. If the repository already has an `origin`, inspect it instead of adding another one. If the remote contains commits, reconcile them rather than force-pushing.

## Repository settings

- Set `main` as the default branch.
- Enable private vulnerability reporting under **Settings → Code security** (the label may vary).
- Enable secret scanning and push protection where available.
- Require the `verify` CI check for changes to the default branch. CI runs build, type checks, lint, unit tests, dependency audit, emulator rules/integration tests and browser flows without production credentials.
- Dependabot is configured for both npm packages and GitHub Actions.

## Release validation

Run the commands in [CONTRIBUTING.md](../CONTRIBUTING.md) from a clean clone. A GitHub Actions run verifies the Linux environment after publication; a local run cannot confirm repository settings or hosted CI execution.

Before calling a release production-ready, deploy to a dedicated Firebase project using the README, grant the owner claim, and exercise the full flow with a synthetic PDF and two mailboxes. Check invitation delivery, signing and refusal, the final PDF and its hash, download, cancellation, expiration and deletion. Emulator tests do not validate production IAM, Gmail delivery, billing settings or a real project's configuration. Record the date and outcome in the release notes.
