/** Only real Google addresses, so a printed QR code can never send customers to another site. */
export function isGoogleReviewUrl(v: string): boolean {
  let u: URL;
  try {
    u = new URL(v);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" || u.username || u.port) return false;
  const path = u.pathname;
  switch (u.hostname) {
    case "g.page":
    case "maps.app.goo.gl":
      return path.length > 1;
    case "search.google.com":
      return path === "/local/writereview" && Boolean(u.searchParams.get("placeid"));
    case "www.google.com":
    case "google.com":
    case "www.google.co.in":
      return path.startsWith("/maps/");
    case "maps.google.com":
      return path.length > 1 || u.search.length > 1;
    default:
      return false;
  }
}

/** The shop's own review link: the pasted one first, else built from the Google place. Null when neither is known. */
export const reviewLinkOf = (b: { googleReviewUrl: string | null; googlePlaceId: string | null }) =>
  b.googleReviewUrl ?? (b.googlePlaceId ? `https://search.google.com/local/writereview?placeid=${encodeURIComponent(b.googlePlaceId)}` : null);
