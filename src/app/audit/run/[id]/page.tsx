"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AuditProgress } from "@/components/audit/AuditProgress";
import { saveReport } from "@/lib/audit/reportCache";
import type { AuditJobRecord } from "@/lib/audit/auditJobStore";
import type { AuditProgressEvent } from "@/types/progress.types";
import { SEARCH_PATH } from "@/lib/siteConfig";
import { ArrowLeft } from "lucide-react";

const POLL_MS = 2000;

export default function AuditRunPage({ params }: { params: Promise<{ id: string }> }) {
  const router = useRouter();
  const [jobId, setJobId] = useState<string | null>(null);
  const [url, setUrl] = useState("");
  const [progress, setProgress] = useState<AuditProgressEvent | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    params.then((p) => setJobId(p.id));
    return () => {
      cancelled = true;
    };
  }, [params]);

  useEffect(() => {
    if (!jobId) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function poll() {
      while (!cancelled) {
        try {
          const res = await fetch(`/api/audit/jobs/${encodeURIComponent(jobId!)}`);
          if (res.status === 404) {
            setError("Audit job not found. It may have expired or never started.");
            return;
          }
          const job = (await res.json()) as AuditJobRecord & { error?: string };
          if (!res.ok) {
            setError(typeof job.error === "string" ? job.error : "Could not load audit status");
            return;
          }

          setUrl(job.url);
          setProgress(job.progress);

          if (job.status === "completed" && job.report) {
            await saveReport(job.report);
            router.replace(`/audit/${job.report.id}`);
            return;
          }
          if (job.status === "failed") {
            setError(job.error || "Audit failed");
            return;
          }
        } catch {
          if (!cancelled) setError("Lost connection while checking audit status. Refresh to retry.");
          return;
        }

        await new Promise<void>((resolve) => {
          timer = setTimeout(resolve, POLL_MS);
        });
      }
    }

    poll();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [jobId, router]);

  if (error) {
    return (
      <div className="rounded-xl border border-danger/30 bg-danger/10 p-6 text-center space-y-4">
        <p className="text-danger">{error}</p>
        <Link href={SEARCH_PATH} className="inline-flex items-center gap-2 text-sm text-accent hover:underline">
          <ArrowLeft className="h-4 w-4" />
          Start a new audit
        </Link>
      </div>
    );
  }

  return <AuditProgress url={url || "…"} progress={progress} jobId={jobId || undefined} />;
}
