import type { Business } from "@prisma/client";

/** Business as sent to clients: secrets removed, connection flags added. */
export function publicBusiness(b: Business) {
  const { metaAccessToken, ...rest } = b;
  return { ...rest, metaConnected: Boolean(metaAccessToken && (b.metaPageId || b.metaIgUserId)) };
}
