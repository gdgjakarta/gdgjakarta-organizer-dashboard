/** Canonical production origin for application links (never `gdgjakarta.org`, which is short-link only). */
export const RATE_CARD_PUBLIC_ORIGIN = "https://gdgjakarta.com";
export const RATE_CARD_PUBLIC_PATH = "/rate-card";

export function buildRateCardShareUrl(token: string, origin = RATE_CARD_PUBLIC_ORIGIN): string {
  return `${origin}${RATE_CARD_PUBLIC_PATH}?token=${encodeURIComponent(token)}`;
}
