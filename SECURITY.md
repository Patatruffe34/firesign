# Security

Firesign is an early beta for one sender and one external signer per document. Only the latest revision on the default branch receives fixes. It has not undergone an independent security audit.

## Reporting a vulnerability

Use **Security → Advisories → Report a vulnerability** on this repository to send a private report. Include the affected revision, reproduction steps with synthetic documents, the expected behavior and the impact. Do not attach real contracts, signing tokens, private keys or credentials.

If private reporting is unavailable, open an issue asking the maintainer to enable a private reporting channel, without disclosing the vulnerability. Do not publish exploit details or personal data in a public issue.

## Deployment boundaries

- The Firebase project administrator is trusted. They control the database, files and deployment. The certificate is an application-generated audit record, not an independently signed or trusted timestamped certificate.
- A signing link is a bearer credential: anyone holding it can act as the recipient until it expires or is used. Forwarding the email transfers that ability. There is no identity-document verification or second authentication factor for the signer.
- Firestore and Storage access is restricted by the `owner` claim. Configure production rules and grant that claim only to the intended owner. Frontend Firebase configuration is public; service account credentials and the Gmail app password are not.
- Signer calls share a transactional limit of 300 requests per minute across all instances, including invalid links. Valid links additionally allow 30 previews, 6 signature submissions and 6 refusals per document per minute. These are fixed windows, not a network-level DDoS defense. Rejected calls still invoke a function and read Firestore; an attacker can exhaust the shared allowance. Use billing alerts and additional infrastructure protections for larger deployments.
- Counters contain document IDs, counts and timestamps, not raw tokens or IP addresses. They are inaccessible to clients and cleaned daily after 24 hours of inactivity. Completed contracts and audit records remain until the owner deletes them.
- App Check is not enabled by default. Operators can add it alongside their chosen web attestation provider; it does not replace token validation or security rules.
- Invitation failures return the document to draft. Completion and refusal notification failures are logged; committed signatures/refusals are preserved. There is no automatic email retry. The owner can download and send the stored PDF if delivery fails.

## Before publishing or deploying

Run `npm run check`, `npm run audit` and `npm run test:emulators`. Keep secrets outside Git and review the history being pushed, not only the latest files. Enable GitHub private vulnerability reporting and secret scanning where available. See [the publication guide](docs/PUBLISHING.md).
