import nodemailer from "nodemailer";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { GMAIL_APP_PASSWORD, GMAIL_USER, OWNER_EMAIL } from "../../params.js";

export interface MailAttachment { filename: string; content: Buffer }
export interface MailContent { subject: string; text: string; html: string; attachments?: MailAttachment[] }
export interface MailMessage extends MailContent { to: string[]; fromName: string }
export interface Mailer { send(msg: MailMessage): Promise<void> }

/** Emulator/test mailer: records messages in the `_outbox` collection instead of sending. */
export class OutboxMailer implements Mailer {
  async send(msg: MailMessage) {
    await getFirestore().collection("_outbox").add({
      ...msg,
      attachments: (msg.attachments ?? []).map((a) => ({ filename: a.filename, size: a.content.length })),
      createdAt: FieldValue.serverTimestamp(),
    });
  }
}

export class GmailMailer implements Mailer {
  private transport = nodemailer.createTransport({
    host: "smtp.gmail.com", port: 465, secure: true,
    auth: { user: GMAIL_USER.value(), pass: GMAIL_APP_PASSWORD.value() },
  });
  async send(msg: MailMessage) {
    await this.transport.sendMail({
      from: { name: `${msg.fromName} via Firesign`, address: GMAIL_USER.value() },
      replyTo: OWNER_EMAIL.value(),
      to: msg.to, subject: msg.subject, text: msg.text, html: msg.html,
      attachments: msg.attachments?.map((a) => ({ filename: a.filename, content: a.content, contentType: "application/pdf" })),
    });
  }
}

export function getMailer(): Mailer {
  return process.env.FUNCTIONS_EMULATOR === "true" ? new OutboxMailer() : new GmailMailer();
}
