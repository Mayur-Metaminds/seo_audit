/** Detect WAF / bot-challenge interstitial HTML (Vercel, Cloudflare, etc.). */
export function isBotChallengeHtml(html: string): boolean {
  if (!html) return false;
  const sample = html.slice(0, 8000).toLowerCase();
  return (
    sample.includes("vercel security checkpoint") ||
    sample.includes("failed to verify your browser") ||
    sample.includes("cf-browser-verification") ||
    sample.includes("cf-challenge") ||
    sample.includes("just a moment...") ||
    sample.includes("attention required") ||
    sample.includes("checking your browser") ||
    sample.includes("enable javascript and cookies to continue") ||
    /_incapsula_resource|akamai.*bot|perimeterx|datadome/i.test(sample)
  );
}

export function botChallengeLabel(html: string): string {
  const sample = html.slice(0, 4000).toLowerCase();
  if (sample.includes("vercel")) return "Vercel Security Checkpoint";
  if (sample.includes("cloudflare") || sample.includes("cf-")) return "Cloudflare bot challenge";
  return "Bot / WAF security challenge";
}
