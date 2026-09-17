"use client";

import { ExternalLink, X } from "lucide-react";
import { studioContactUrl } from "@/lib/siteConfig";
import { WhatsAppButton } from "@/components/audit/WhatsAppButton";

interface ContactStudioModalProps {
  isOpen: boolean;
  onClose: () => void;
  siteUrl?: string;
  domain?: string;
  reportUrl?: string;
}

export function ContactStudioModal({
  isOpen,
  onClose,
  siteUrl,
  domain,
  reportUrl,
}: ContactStudioModalProps) {
  if (!isOpen) return null;
  const contact = studioContactUrl();
  const link =
    reportUrl || (typeof window !== "undefined" ? window.location.href : undefined);

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="contact-studio-title"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md rounded-2xl border border-card-border bg-card p-6 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute top-3 right-3 p-2 rounded-xl hover:bg-background/80 text-muted hover:text-foreground transition-colors"
        >
          <X className="h-5 w-5" />
        </button>
        <h3 id="contact-studio-title" className="text-lg font-bold text-foreground pr-8">
          Full solutions are locked
        </h3>
        <p className="text-sm text-muted leading-relaxed">
          This public preview includes three solutions for the lifetime of this link. Reach out to
          Metaminds Studio for further resolution and the complete audit.
        </p>
        <div className="flex flex-col gap-2 pt-1">
          <WhatsAppButton
            siteUrl={siteUrl}
            domain={domain}
            reportUrl={link}
            label="WhatsApp Metaminds"
          />
          <a
            href={contact}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-card-border px-4 py-2.5 text-sm font-semibold hover:bg-card-border/30 transition-colors"
          >
            Visit Metaminds Studio
            <ExternalLink className="h-4 w-4" />
          </a>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center justify-center rounded-xl border border-card-border px-4 py-2.5 text-sm font-medium hover:bg-card-border/30 transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
