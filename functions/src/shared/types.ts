export type Role = "owner" | "signer";
export type FieldType = "signature" | "date" | "text";
export type DocStatus = "draft" | "pending" | "signed" | "declined" | "cancelled" | "expired";
export interface Field { id: string; page: number; x: number; y: number; width: number; height: number; type: FieldType; role: Role; }
export type FieldValue = { kind: "image"; pngBase64: string } | { kind: "text"; text: string };
export interface SignerInfo { role: Role; name: string; email: string; signedAt?: string; openedAt?: string; ip?: string; userAgent?: string; }
export interface DocRecord {
  title: string; status: DocStatus; createdAt: string; sentAt?: string; completedAt?: string; expiresAt?: string;
  originalPath: string; finalPath?: string; originalSha256?: string; finalSha256?: string;
  signers: [SignerInfo, SignerInfo]; // [owner, signer]
  fields: Field[];
  values?: Record<string, FieldValue>; // written only by Functions
  tokenHash?: string; // written only by Functions
  declineReason?: string;
}
export type EventType = "created" | "sent" | "resent" | "opened" | "signed" | "declined" | "cancelled" | "expired" | "finalized";
