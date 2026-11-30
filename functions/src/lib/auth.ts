import { HttpsError, type CallableRequest } from "firebase-functions/v2/https";

export function assertOwner(req: CallableRequest): void {
  if (req.auth?.token?.owner !== true) throw new HttpsError("permission-denied", "Accès réservé.");
}
