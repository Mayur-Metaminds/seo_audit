import { z } from "zod";
import type { AuditReport } from "@/types/audit.types";
import { SLUG_PATTERN } from "@/lib/audit/publicAudit";
import { publishPublicAudit } from "@/lib/audit/publicAuditStore";

export const runtime = "nodejs";

const publishSchema = z.object({
  slug: z.string().regex(SLUG_PATTERN, "Slug must be 2–39 lowercase letters, numbers, or hyphens"),
  report: z.custom<AuditReport>((val) => typeof val === "object" && val !== null),
});

function unauthorized(): Response {
  return Response.json({ error: "Unauthorized" }, { status: 401 });
}

export async function POST(request: Request) {
  try {
    const secret = process.env.PUBLISH_SECRET?.trim();
    if (secret) {
      const got = request.headers.get("x-publish-secret") || "";
      if (got !== secret) return unauthorized();
    }

    const body = await request.json();
    const parsed = publishSchema.safeParse(body);
    if (!parsed.success) {
      return Response.json(
        { error: parsed.error.issues[0]?.message || "Invalid request" },
        { status: 400 }
      );
    }

    const report = parsed.data.report;
    if (!report.id || !report.domain || report.status !== "completed") {
      return Response.json({ error: "Only a completed audit can be published" }, { status: 400 });
    }

    const payload = await publishPublicAudit(parsed.data.slug, report);
    const { publicResultUrl } = await import("@/lib/siteConfig");
    return Response.json({
      ...payload,
      publicPath: `/results/${payload.slug}`,
      publicUrl: publicResultUrl(payload.slug),
    });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Publish failed" },
      { status: 500 }
    );
  }
}
