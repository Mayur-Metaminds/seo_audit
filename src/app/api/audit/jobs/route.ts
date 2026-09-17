import { after } from "next/server";
import { z } from "zod";
import { runAudit } from "@/lib/audit/runAudit";
import { resolveMaxPages } from "@/lib/audit/limits";
import { validateAuditUrl } from "@/lib/utils/validateUrl";
import { generateId } from "@/lib/utils/url";
import {
  completeAuditJob,
  createAuditJob,
  failAuditJob,
  markAuditJobRunning,
  updateAuditJobProgress,
} from "@/lib/audit/auditJobStore";

export const maxDuration = 300;
export const runtime = "nodejs";

const startJobSchema = z.object({
  url: z.string().min(1, "URL is required"),
  maxPages: z.number().min(0).optional(),
  mode: z.enum(["sitemap", "webflow"]).optional().default("sitemap"),
  selectedUrls: z.array(z.string()).optional(),
  useLighthouse: z.boolean().optional(),
  useGrammar: z.boolean().optional(),
});

/** Prevent double-start if both after() and void kick off the same job. */
const startedJobs = new Set<string>();

async function executeAuditJob(
  jobId: string,
  url: string,
  config: {
    maxPages: number;
    includeSubdomains: boolean;
    followExternalLinks: boolean;
    mode: "sitemap" | "webflow";
    selectedUrls?: string[];
    useLighthouse?: boolean;
    useGrammar?: boolean;
  }
) {
  if (startedJobs.has(jobId)) return;
  startedJobs.add(jobId);

  try {
    await markAuditJobRunning(jobId);
    await updateAuditJobProgress(jobId, {
      phase: "initializing",
      current: 0,
      total: 0,
      remaining: 0,
      discovered: 0,
      percent: 2,
      url,
      message: "Connecting to site and fetching robots.txt / sitemap...",
    });

    const report = await runAudit(
      url,
      config,
      (progress) => {
        void updateAuditJobProgress(jobId, progress);
      },
      jobId
    );

    if (report.status === "failed") {
      await failAuditJob(jobId, report.error || "Audit failed");
    } else {
      await completeAuditJob(jobId, report);
    }
  } catch (err) {
    await failAuditJob(jobId, err instanceof Error ? err.message : "Failed to run audit");
  } finally {
    // Keep id in set so a late after() cannot re-run a finished job in this process
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = startJobSchema.safeParse(body);

    if (!parsed.success) {
      return Response.json({ error: parsed.error.issues[0]?.message || "Invalid request" }, { status: 400 });
    }

    const { url, error } = await validateAuditUrl(parsed.data.url);
    if (error) {
      return Response.json({ error }, { status: 400 });
    }

    const maxPages = resolveMaxPages(parsed.data.maxPages);
    const config = {
      maxPages,
      includeSubdomains: false,
      followExternalLinks: false,
      mode: parsed.data.mode,
      selectedUrls: parsed.data.selectedUrls,
      useLighthouse: parsed.data.useLighthouse,
      useGrammar: parsed.data.useGrammar,
    };

    const jobId = generateId();
    await createAuditJob(jobId, url, config);

    // Start immediately in-process (reliable on local Node / long-running servers).
    // after() covers platforms that continue work after the response is sent.
    const run = () => executeAuditJob(jobId, url, config);
    after(run);
    void run();

    return Response.json({ jobId, statusUrl: `/api/audit/jobs/${jobId}`, runUrl: `/audit/run/${jobId}` });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Failed to start audit job" },
      { status: 500 }
    );
  }
}
