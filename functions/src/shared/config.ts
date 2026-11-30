export const MAX_PDF_BYTES = 10 * 1024 * 1024;
export const TOKEN_TTL_DAYS = 30;
export const REGION = "europe-west1";
export const MAX_PNG_BYTES = 200 * 1024;
export const MAX_TEXT_LENGTH = 200;
export const MAX_DECLINE_REASON = 500;
export const originalPath = (docId: string) => `documents/${docId}/original.pdf`;
/** Each finalization attempt writes its own file; the committed one is referenced by doc.finalPath. */
export const finalPath = (docId: string, suffix: string) => `documents/${docId}/final-${suffix}.pdf`;
export const MAX_PNG_PIXELS = 2_000_000;
