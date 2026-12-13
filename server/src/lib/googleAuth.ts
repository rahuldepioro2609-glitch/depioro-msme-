import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { config } from "../config.js";
import { HttpError } from "./http.js";

const STATE_TTL_MS = 10 * 60 * 1000;
const ALLOWED_ISSUERS = new Set(["https://accounts.google.com", "accounts.google.com"]);

export interface GoogleIdentity {
  googleId: string;
  email: string;
  emailVerified: boolean;
  name: string | null;
  avatarUrl: string | null;
}

export interface GoogleAuthStatePayload {
  nonce: string;
  exp: number;
  returnTo: string;
}

export type FetchLike = typeof fetch;

export function allowedGoogleClientIds(): string[] {
  const ids = [config.google.clientId, ...config.google.mobileClientIds].filter(Boolean);
  return Array.from(new Set(ids));
}

export function isGoogleAuthConfigured(): boolean {
  return allowedGoogleClientIds().length > 0;
}

export function isGoogleWebRedirectConfigured(): boolean {
  return Boolean(config.google.clientId && config.google.clientSecret);
}

export function googleAuthCallbackUrl(): string {
  if (config.google.authRedirectUri) return config.google.authRedirectUri;
  return `${config.publicApiUrl}/api/auth/google/callback`;
}

export function sanitizeReturnTo(raw?: string | null): string {
  if (!raw || typeof raw !== "string") return "/";
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return "/";
  return trimmed;
}

function signState(encodedPayload: string, secret = config.jwtSecret): string {
  return createHmac("sha256", `${secret}:google_auth_state`).update(encodedPayload).digest("base64url");
}

export function createGoogleAuthState(opts: { returnTo?: string } = {}, secret = config.jwtSecret): string {
  const payload: GoogleAuthStatePayload = {
    nonce: randomBytes(16).toString("hex"),
    exp: Date.now() + STATE_TTL_MS,
    returnTo: sanitizeReturnTo(opts.returnTo),
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = signState(encoded, secret);
  return `${encoded}.${sig}`;
}

export function verifyGoogleAuthState(state: string, secret = config.jwtSecret): GoogleAuthStatePayload {
  const parts = state.split(".");
  if (parts.length !== 2) throw new HttpError(400, "Invalid OAuth state parameter");
  const [encoded, providedSig] = parts;
  const expectedSig = signState(encoded, secret);
  const a = Buffer.from(providedSig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    throw new HttpError(400, "OAuth state signature mismatch");
  }
  let parsed: GoogleAuthStatePayload;
  try {
    parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as GoogleAuthStatePayload;
  } catch {
    throw new HttpError(400, "Malformed OAuth state");
  }
  if (!parsed.exp || Date.now() > parsed.exp) {
    throw new HttpError(400, "Google sign-in session expired. Please try again.");
  }
  return { ...parsed, returnTo: sanitizeReturnTo(parsed.returnTo) };
}

export function buildGoogleAuthUrl(state: string): string {
  if (!isGoogleWebRedirectConfigured()) {
    throw new HttpError(503, "Google Sign-In is not configured on this server yet");
  }
  const params = new URLSearchParams({
    client_id: config.google.clientId,
    redirect_uri: googleAuthCallbackUrl(),
    response_type: "code",
    scope: "openid email profile",
    access_type: "online",
    prompt: "select_account",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export async function verifyGoogleIdToken(
  idToken: string,
  opts: { allowedClientIds?: string[]; fetchImpl?: FetchLike } = {},
): Promise<GoogleIdentity> {
  const allowed = opts.allowedClientIds ?? allowedGoogleClientIds();
  if (allowed.length === 0) {
    throw new HttpError(503, "Google Sign-In is not configured on this server yet");
  }
  const fetchImpl = opts.fetchImpl ?? fetch;
  const res = await fetchImpl(
    `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`,
  );
  if (!res.ok) {
    throw new HttpError(401, "Invalid or expired Google sign-in token");
  }
  const data = (await res.json()) as {
    sub?: string;
    aud?: string;
    iss?: string;
    exp?: string | number;
    email?: string;
    email_verified?: string | boolean;
    name?: string;
    picture?: string;
  };

  if (!data.sub || !data.email) {
    throw new HttpError(401, "Google token is missing required account identity");
  }
  if (!data.aud || !allowed.includes(data.aud)) {
    throw new HttpError(401, "Google token audience does not match this application");
  }
  if (data.iss && !ALLOWED_ISSUERS.has(data.iss)) {
    throw new HttpError(401, "Google token issuer is not trusted");
  }
  const expSeconds = Number(data.exp ?? 0);
  if (expSeconds > 0 && expSeconds * 1000 <= Date.now()) {
    throw new HttpError(401, "Google sign-in token has expired");
  }
  const verified = data.email_verified === true || data.email_verified === "true";
  if (!verified) {
    throw new HttpError(403, "Your Google email address must be verified to sign in");
  }

  return {
    googleId: data.sub,
    email: data.email.trim().toLowerCase(),
    emailVerified: true,
    name: data.name?.trim() || null,
    avatarUrl: data.picture?.trim() || null,
  };
}

export async function exchangeGoogleAuthCode(
  code: string,
  opts: { fetchImpl?: FetchLike } = {},
): Promise<GoogleIdentity> {
  if (!isGoogleWebRedirectConfigured()) {
    throw new HttpError(503, "Google Sign-In is not configured on this server yet");
  }
  const fetchImpl = opts.fetchImpl ?? fetch;
  const tokenRes = await fetchImpl("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: config.google.clientId,
      client_secret: config.google.clientSecret,
      redirect_uri: googleAuthCallbackUrl(),
      grant_type: "authorization_code",
    }),
  });
  if (!tokenRes.ok) {
    throw new HttpError(401, "Could not complete Google sign-in. Please try again.");
  }
  const tokenData = (await tokenRes.json()) as { id_token?: string; access_token?: string };
  if (tokenData.id_token) {
    return verifyGoogleIdToken(tokenData.id_token, { fetchImpl });
  }
  if (!tokenData.access_token) {
    throw new HttpError(401, "Google did not return an identity token");
  }

  const profileRes = await fetchImpl("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });
  if (!profileRes.ok) {
    throw new HttpError(401, "Could not fetch Google account profile");
  }
  const profile = (await profileRes.json()) as {
    sub?: string;
    email?: string;
    email_verified?: boolean;
    name?: string;
    picture?: string;
  };
  if (!profile.sub || !profile.email || !profile.email_verified) {
    throw new HttpError(403, "Verified Google email is required to sign in");
  }
  return {
    googleId: profile.sub,
    email: profile.email.trim().toLowerCase(),
    emailVerified: true,
    name: profile.name?.trim() || null,
    avatarUrl: profile.picture?.trim() || null,
  };
}
