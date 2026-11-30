import { describe, it, expect, afterEach } from "vitest";
import { inviteEmail, declinedEmail, completedEmail } from "../../src/lib/mail/templates.js";
import { getMailer, OutboxMailer } from "../../src/lib/mail/mailer.js";

describe("templates", () => {
  it("inviteEmail subject and link", () => {
    const m = inviteEmail({ ownerName: "Alex Martin", signerName: "Bob", title: "Contrat", link: "https://x.test/s/d1#t=abc", expiresAt: "2026-12-29T10:00:00.000Z" });
    expect(m.subject).toBe("Alex Martin vous invite à signer « Contrat »");
    expect(m.html).toContain('href="https://x.test/s/d1#t=abc"');
    expect(m.text).toContain("https://x.test/s/d1#t=abc");
    expect(m.text).toContain("29/12/2026");
  });
  it("html escapes title and reason", () => {
    const inv = inviteEmail({ ownerName: "R", signerName: "B", title: "<script>x</script>", link: "https://x.test", expiresAt: "2026-12-29T10:00:00.000Z" });
    expect(inv.html).not.toContain("<script>");
    expect(inv.html).toContain("&lt;script&gt;");
    const dec = declinedEmail({ signerName: "B", title: "T", reason: "<b>non</b>" });
    expect(dec.html).not.toContain("<b>non</b>");
  });
  it("completedEmail contains hash and one pdf attachment", () => {
    const m = completedEmail({ title: "Contrat été", finalSha256: "f".repeat(64), pdf: Buffer.from("%PDF") });
    expect(m.text).toContain("f".repeat(64));
    expect(m.attachments).toHaveLength(1);
    expect(m.attachments![0].filename).toBe("contrat-ete-signe.pdf");
  });
});

describe("getMailer", () => {
  const prev = process.env.FUNCTIONS_EMULATOR;
  afterEach(() => { process.env.FUNCTIONS_EMULATOR = prev; });
  it("returns outbox mailer under emulator", () => {
    process.env.FUNCTIONS_EMULATOR = "true";
    expect(getMailer()).toBeInstanceOf(OutboxMailer);
  });
});
