import { NextRequest, NextResponse } from "next/server";
import { fetchWithRedirects } from "@/lib/crawler/fetchPage";
import {
  captureSnapshot,
  compareSnapshots,
  loadBaseline,
  loadHistory,
  saveBaseline,
} from "@/lib/drift/driftEngine";
import { validateAuditUrl } from "@/lib/utils/validateUrl";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * SEO Drift API
 * POST { action: "baseline" | "compare" | "history", url: string }
 */
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { action?: string; url?: string };
    const action = body.action || "compare";
    const rawUrl = body.url?.trim();
    if (!rawUrl) {
      return NextResponse.json({ error: "url is required" }, { status: 400 });
    }

    const validated = await validateAuditUrl(rawUrl);
    if (validated.error) {
      return NextResponse.json({ error: validated.error }, { status: 400 });
    }
    const url = validated.url;

    if (action === "history") {
      const history = await loadHistory(url);
      return NextResponse.json({ url, history });
    }

    const page = await fetchWithRedirects(url);
    if (!page || page.statusCode === 0) {
      return NextResponse.json({ error: page?.error || "Failed to fetch URL" }, { status: 502 });
    }

    const snapshot = captureSnapshot(page);

    if (action === "baseline") {
      const file = await saveBaseline(snapshot);
      return NextResponse.json({ ok: true, action: "baseline", snapshot, saved: file });
    }

    const baseline = await loadBaseline(url);
    if (!baseline) {
      const file = await saveBaseline(snapshot);
      return NextResponse.json({
        ok: true,
        action: "baseline_created",
        message: "No baseline existed — created one. Re-run compare after changes.",
        snapshot,
        saved: file,
      });
    }

    const result = compareSnapshots(baseline, snapshot);
    return NextResponse.json({ ok: true, action: "compare", result, current: snapshot, baseline });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Drift API failed" },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  const url = req.nextUrl.searchParams.get("url");
  if (!url) {
    return NextResponse.json({ error: "url query param required" }, { status: 400 });
  }
  const validated = await validateAuditUrl(url);
  if (validated.error) {
    return NextResponse.json({ error: validated.error }, { status: 400 });
  }
  const history = await loadHistory(validated.url);
  const baseline = await loadBaseline(validated.url);
  return NextResponse.json({ url: validated.url, baseline, history });
}
