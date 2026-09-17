/** Operator search / audit tool path (not public). */
export const SEARCH_PATH = "/search-seo-audit-metaminds";

/** Public shared result path prefix. */
export const RESULTS_BASE_PATH = "/results";

const CONTACT_FALLBACK = "https://metaminds.studio";
/** Default Indian mobile (10 digits) — wa.me uses country code 91. */
const WHATSAPP_FALLBACK = "9137765578";

/** Studio contact URL for 404 / locked preview CTAs. */
export function studioContactUrl(): string {
  return process.env.NEXT_PUBLIC_STUDIO_CONTACT_URL?.trim() || CONTACT_FALLBACK;
}

/** Digits-only WhatsApp number with country code for wa.me links. */
export function whatsappNumber(): string {
  const raw = (process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || WHATSAPP_FALLBACK).replace(/\D/g, "");
  if (raw.startsWith("91") && raw.length >= 12) return raw;
  if (raw.length === 10) return `91${raw}`;
  return raw || `91${WHATSAPP_FALLBACK}`;
}

/** Build a WhatsApp chat URL with a prefilled message. */
export function whatsappUrl(message: string): string {
  return `https://wa.me/${whatsappNumber()}?text=${encodeURIComponent(message)}`;
}

export function auditWhatsAppMessage(opts: {
  siteUrl?: string;
  reportUrl?: string;
  domain?: string;
}): string {
  const lines = ["Hi Metaminds Studio — I'd like help with an SEO audit."];
  if (opts.domain) lines.push(`Client / domain: ${opts.domain}`);
  if (opts.siteUrl) lines.push(`Site: ${opts.siteUrl}`);
  if (opts.reportUrl) lines.push(`Audit link: ${opts.reportUrl}`);
  lines.push("Please share the next steps.");
  return lines.join("\n");
}

/**
 * Absolute origin for published /results links.
 * Set NEXT_PUBLIC_APP_URL to your production domain (e.g. https://seo.metaminds.studio).
 */
export function appOrigin(fallbackOrigin?: string): string {
  const fromEnv = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/$/, "");
  if (fromEnv) return fromEnv;
  if (fallbackOrigin) return fallbackOrigin.replace(/\/$/, "");
  if (typeof window !== "undefined") return window.location.origin;
  return "";
}

export function publicResultPath(slug: string): string {
  return `${RESULTS_BASE_PATH}/${encodeURIComponent(slug)}`;
}

export function publicResultUrl(slug: string, fallbackOrigin?: string): string {
  const origin = appOrigin(fallbackOrigin);
  const path = publicResultPath(slug);
  return origin ? `${origin}${path}` : path;
}
