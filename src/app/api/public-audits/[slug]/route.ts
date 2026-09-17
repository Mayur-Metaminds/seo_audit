import { loadPublicAudit } from "@/lib/audit/publicAuditStore";

export const runtime = "nodejs";

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const payload = await loadPublicAudit(slug);
    if (!payload) {
      return Response.json({ error: "Public audit not found" }, { status: 404 });
    }
    return Response.json(payload);
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Failed to load public audit" },
      { status: 500 }
    );
  }
}
