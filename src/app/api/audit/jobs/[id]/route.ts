import { loadAuditJob } from "@/lib/audit/auditJobStore";

export const runtime = "nodejs";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const job = await loadAuditJob(id);
    if (!job) {
      return Response.json({ error: "Audit job not found" }, { status: 404 });
    }
    return Response.json(job);
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Failed to load audit job" },
      { status: 500 }
    );
  }
}
