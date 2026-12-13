import { createHmac, randomBytes } from "node:crypto";
import { config } from "../config.js";

export const INVITE_TTL_DAYS = 7;
export const INVITE_TTL_MS = INVITE_TTL_DAYS * 24 * 60 * 60 * 1000;

export function generateInviteToken(): string {
  return randomBytes(24).toString("base64url");
}

export function hashInviteToken(rawToken: string, secret = config.jwtSecret): string {
  return createHmac("sha256", `${secret}:workspace_invite`).update(rawToken.trim()).digest("hex");
}

export function buildInviteUrl(rawToken: string, webUrl = config.webUrl): string {
  const base = webUrl.replace(/\/$/, "");
  return `${base}/invite/${encodeURIComponent(rawToken)}`;
}

export function computeInviteExpiry(now = Date.now()): Date {
  return new Date(now + INVITE_TTL_MS);
}

/** Masks an email for unauthenticated invite preview pages (e.g. "ra***@shop.in"). */
export function maskInviteEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!local || !domain) return "***";
  const prefix = local.slice(0, Math.min(2, local.length));
  return `${prefix}***@${domain}`;
}

export type InviteEligibilityResult =
  | { ok: true }
  | { ok: false; code: "REVOKED" | "ACCEPTED" | "EXPIRED" | "EMAIL_MISMATCH"; message: string };

export function evaluateInviteEligibility(params: {
  status: "PENDING" | "ACCEPTED" | "REVOKED" | "EXPIRED";
  expiresAt: Date;
  inviteEmail: string;
  userEmail?: string | null;
  now?: number;
}): InviteEligibilityResult {
  const now = params.now ?? Date.now();
  if (params.status === "REVOKED") {
    return { ok: false, code: "REVOKED", message: "This invitation has been revoked by the workspace admin." };
  }
  if (params.status === "ACCEPTED") {
    return { ok: false, code: "ACCEPTED", message: "This invitation has already been accepted." };
  }
  if (params.status === "EXPIRED" || params.expiresAt.getTime() <= now) {
    return { ok: false, code: "EXPIRED", message: "This invitation link has expired. Ask your admin for a new invite." };
  }
  if (params.userEmail && params.userEmail.trim().toLowerCase() !== params.inviteEmail.trim().toLowerCase()) {
    return {
      ok: false,
      code: "EMAIL_MISMATCH",
      message: `This invitation was sent to ${maskInviteEmail(params.inviteEmail)}. Please sign in with that email address.`,
    };
  }
  return { ok: true };
}
