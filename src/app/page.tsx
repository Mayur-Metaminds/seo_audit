import { ExternalLink } from "lucide-react";
import { IsolateChrome } from "@/components/layout/IsolateChrome";
import { WhatsAppButton } from "@/components/audit/WhatsAppButton";
import { studioContactUrl } from "@/lib/siteConfig";

export const metadata = {
  title: "Page not found",
  robots: { index: false, follow: false },
};

export default function RootNotFoundPage() {
  const contact = studioContactUrl();

  return (
    <IsolateChrome>
      <div className="mx-auto max-w-lg py-20 text-center space-y-6">
        <p className="text-sm font-mono text-muted">404</p>
        <h1 className="text-3xl font-bold tracking-tight">Page not found</h1>
        <p className="text-muted leading-relaxed">
          This page is not available. If you need an SEO audit or help with an existing report, reach out to
          Metaminds Studio.
        </p>
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          <WhatsAppButton
            message={"Hi Metaminds Studio — I'd like help with an SEO audit."}
            label="WhatsApp us"
          />
          <a
            href={contact}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-card-border bg-card px-5 py-2.5 text-sm font-semibold hover:bg-card-border/30 transition-colors"
          >
            Contact Metaminds Studio
            <ExternalLink className="h-4 w-4" />
          </a>
        </div>
      </div>
    </IsolateChrome>
  );
}
