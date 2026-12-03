export const SCAN_CTA_TOOL = "https://www.palisade.email/tools/email-security-score";

/**
 * Strip the things people paste that the score tool's ?domain= param does not
 * want: a scheme, a userinfo prefix, and a path/query/fragment tail. Deliberately
 * permissive — the tool validates properly on arrival, this only stops obvious
 * junk from costing the player a round trip out of the game.
 *
 * Returns null when the input could not be a mail domain, so the caller can keep
 * the player on the results screen instead of bouncing them to a failed scan.
 */
export function normalizeDomain(raw: string): string | null {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return null;
  const host = trimmed
    .replace(/^[a-z][a-z0-9+.-]*:\/\//, "")
    .replace(/^[^@/]*@/, "")
    .split(/[/?#]/)[0]
    .replace(/\.$/, "");
  if (!host || host.length > 253) return null;
  // A bare label ("localhost", "acme") is never a mail domain worth scanning,
  // so require at least one dot and reject empty or malformed labels.
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host)) return null;
  if (host.split(".").some((label) => label.startsWith("-") || label.endsWith("-"))) return null;
  return host;
}

/** The deep link the score tool auto-scans from. */
export function scanCtaHref(domain: string): string {
  return `${SCAN_CTA_TOOL}?domain=${encodeURIComponent(domain)}&utm_source=github&utm_medium=game&utm_campaign=dmarc-starfighter`;
}
