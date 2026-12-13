import type { Business } from "@prisma/client";
import type { WorkspaceRole } from "@depioro/shared";

/** Business as sent to clients: secrets removed, connection flags & optional workspace role added. */
export function publicBusiness(b: Business, workspaceRole?: WorkspaceRole) {
  const { metaAccessToken, gbpRefreshToken, ...rest } = b;
  return {
    ...rest,
    ...(workspaceRole ? { workspaceRole } : {}),
    metaConnected: Boolean(metaAccessToken && (b.metaPageId || b.metaIgUserId)),
    gbpConnected: Boolean(gbpRefreshToken && b.gbpLocation && b.gbpAccount),
  };
}
