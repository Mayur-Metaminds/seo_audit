import { z } from "zod";
import { unlockPublicCheck } from "@/lib/audit/publicAuditStore";

export const runtime = "nodejs";

const unlockSchema = z.object({
  checkpointId: z.number().int().positive(),
});

export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const body = await request.json().catch(() => null);
    const parsed = unlockSchema.safeParse(body);
    if (!parsed.success) {
      return Response.json({ error: "checkpointId is required" }, { status: 400 });
    }

    const result = await unlockPublicCheck(slug, parsed.data.checkpointId);
    if (!result) {
      return Response.json({ error: "Public audit or checkpoint not found" }, { status: 404 });
    }
    return Response.json(result);
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Unlock failed" },
      { status: 500 }
    );
  }
}
