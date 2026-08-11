import type { AuditProgressEvent } from "@/types/progress.types";
import type { AuditReport } from "@/types/audit.types";

/**
 * Initiates the streaming audit from the backend API.
 */
export async function runStreamingAudit(
  url: string,
  options: Record<string, any>,
  onProgress: (event: AuditProgressEvent) => void
): Promise<AuditReport> {
  const res = await fetch("/api/audit", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/x-ndjson" },
    body: JSON.stringify({ url, ...options }),
  });

  if (!res.ok) throw new Error(`Audit request failed (${res.status})`);
  if (!res.body) throw new Error("No response stream from server");

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let report: AuditReport | null = null;
  let lastProgress: AuditProgressEvent | null = null;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const event = JSON.parse(trimmed);
        if (event.type === "progress") {
          const { type: _type, ...rest } = event;
          lastProgress = rest as unknown as AuditProgressEvent;
          onProgress(lastProgress);
        } else if (event.type === "complete") {
          report = event.report as AuditReport;
        }
      } catch {
        continue;
      }
    }
  }

  if (buffer.trim()) {
    try {
      const event = JSON.parse(buffer.trim());
      if (event.type === "complete") report = event.report as AuditReport;
    } catch {}
  }

  if (!report) throw new Error("Audit finished without a report (connection closed early).");
  return report;
}
