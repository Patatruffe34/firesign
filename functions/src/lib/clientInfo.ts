import type { CallableRequest } from "firebase-functions/v2/https";

export function clientInfo(req: CallableRequest): { ip: string; userAgent: string } {
  const headers = req.rawRequest?.headers ?? {};
  const fwd = headers["x-forwarded-for"];
  const first = (Array.isArray(fwd) ? fwd[0] : fwd)?.split(",")[0]?.trim();
  const ua = headers["user-agent"];
  return {
    ip: first || req.rawRequest?.ip || "inconnu",
    userAgent: (Array.isArray(ua) ? ua[0] : ua) || "inconnu",
  };
}
