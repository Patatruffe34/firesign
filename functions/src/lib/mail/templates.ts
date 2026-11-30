import type { MailContent } from "./mailer.js";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export const frDate = (iso: string) =>
  new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(iso));

export const slug = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "document";

function layout(body: string) {
  return `<!doctype html><html><body style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;color:#1e293b;max-width:560px;margin:0 auto;padding:24px">${body}<p style="color:#94a3b8;font-size:12px;margin-top:32px">Envoyé via Firesign</p></body></html>`;
}

export function inviteEmail(p: { ownerName: string; signerName: string; title: string; link: string; expiresAt: string }): MailContent {
  const subject = `${p.ownerName} vous invite à signer « ${p.title} »`;
  const text = `Bonjour ${p.signerName},

${p.ownerName} vous invite à signer le document « ${p.title} ».

Pour le consulter et le signer, ouvrez ce lien :
${p.link}

Ce lien est personnel et valable jusqu'au ${frDate(p.expiresAt)}.`;
  const html = layout(`<p>Bonjour ${esc(p.signerName)},</p>
<p>${esc(p.ownerName)} vous invite à signer le document <strong>« ${esc(p.title)} »</strong>.</p>
<p style="margin:28px 0"><a href="${esc(p.link)}" style="background:#4f46e5;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:600">Consulter et signer</a></p>
<p style="color:#64748b;font-size:14px">Ce lien est personnel et valable jusqu'au ${frDate(p.expiresAt)}. Ne le transférez pas.</p>`);
  return { subject, text, html };
}

export function declinedEmail(p: { signerName: string; title: string; reason?: string }): MailContent {
  const subject = `${p.signerName} a refusé de signer « ${p.title} »`;
  const reason = p.reason?.trim();
  const text = `${p.signerName} a refusé de signer « ${p.title} ».${reason ? `\n\nMotif : ${reason}` : ""}`;
  const html = layout(`<p><strong>${esc(p.signerName)}</strong> a refusé de signer « ${esc(p.title)} ».</p>${reason ? `<p>Motif : ${esc(reason)}</p>` : ""}`);
  return { subject, text, html };
}

export function completedEmail(p: { title: string; finalSha256: string; pdf: Buffer }): MailContent {
  const subject = `Document signé : « ${p.title} »`;
  const text = `Le document « ${p.title} » a été signé par toutes les parties. Vous le trouverez en pièce jointe.

Empreinte SHA-256 du PDF signé (conservez-la pour vérifier son intégrité) :
${p.finalSha256}`;
  const html = layout(`<p>Le document <strong>« ${esc(p.title)} »</strong> a été signé par toutes les parties. Vous le trouverez en pièce jointe.</p>
<p style="color:#64748b;font-size:14px">Empreinte SHA-256 du PDF signé (conservez-la pour vérifier son intégrité) :<br><code style="font-size:12px;word-break:break-all">${p.finalSha256}</code></p>`);
  return { subject, text, html, attachments: [{ filename: `${slug(p.title)}-signe.pdf`, content: p.pdf }] };
}
