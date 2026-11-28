const FALLBACK_PATH = "/portal";

/** Keep post-login navigation inside the member portal on this origin. */
export function safePortalNextPath(
  value: string | null,
  origin: string,
  fallback: string = FALLBACK_PATH,
): string {
  if (!value?.startsWith("/") || value.startsWith("//") || value.includes("\\")) {
    return fallback;
  }

  try {
    const destination = new URL(value, origin);
    if (
      destination.origin !== origin ||
      (destination.pathname !== "/portal" &&
        !destination.pathname.startsWith("/portal/"))
    ) {
      return fallback;
    }

    return `${destination.pathname}${destination.search}${destination.hash}`;
  } catch {
    return fallback;
  }
}
