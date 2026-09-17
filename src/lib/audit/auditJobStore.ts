import type { AuditConfig, AuditReport } from "@/types/audit.types";
import type { AuditProgressEvent } from "@/types/progress.types";
import { readStoredJson, updateStoredJson, writeStoredJson } from "@/lib/audit/durableJsonStore";
import { slimReport } from "@/lib/audit/slimReport";

export type AuditJobStatus = "queued" | "running" | "completed" | "failed";

export interface AuditJobRecord {
  id: string;
  url: string;
  status: AuditJobStatus;
  progress: AuditProgressEvent;
  config: AuditConfig;
  report?: AuditReport;
  error?: string;
  createdAt: string;
  updatedAt: string;
}

function jobKey(id: string): string {
  return `audit-jobs/${id}.json`;
}

function initialProgress(url: string): AuditProgressEvent {
  return {
    phase: "initializing",
    current: 0,
    total: 0,
    remaining: 0,
    discovered: 0,
    percent: 0,
    url,
    message: "Queued — starting audit...",
  };
}

/** In-process cache for the worker that runs the audit. Pollers must prefer disk. */
const memoryJobs = new Map<string, AuditJobRecord>();
const lastFlushAt = new Map<string, number>();
const pendingFlush = new Map<string, ReturnType<typeof setTimeout>>();
const FLUSH_MS = 500;

function remember(job: AuditJobRecord): AuditJobRecord {
  memoryJobs.set(job.id, job);
  return job;
}

function pickFresher(a: AuditJobRecord, b: AuditJobRecord): AuditJobRecord {
  if (a.status === "completed" || a.status === "failed") return a;
  if (b.status === "completed" || b.status === "failed") return b;
  return new Date(a.updatedAt).getTime() >= new Date(b.updatedAt).getTime() ? a : b;
}

async function flushJob(id: string): Promise<void> {
  const job = memoryJobs.get(id);
  if (!job) return;
  lastFlushAt.set(id, Date.now());
  await writeStoredJson(jobKey(id), job);
}

function scheduleFlush(id: string, force = false): void {
  const existing = pendingFlush.get(id);
  if (force) {
    if (existing) clearTimeout(existing);
    pendingFlush.delete(id);
    void flushJob(id).catch(() => undefined);
    return;
  }

  if (existing) return;
  const last = lastFlushAt.get(id) ?? 0;
  const wait = Math.max(0, FLUSH_MS - (Date.now() - last));
  const timer = setTimeout(() => {
    pendingFlush.delete(id);
    void flushJob(id).catch(() => undefined);
  }, wait);
  pendingFlush.set(id, timer);
}

export async function createAuditJob(
  id: string,
  url: string,
  config: AuditConfig
): Promise<AuditJobRecord> {
  const now = new Date().toISOString();
  // JSON cannot store Infinity — persist a sentinel for unlimited crawls
  const persistedConfig: AuditConfig = {
    ...config,
    maxPages: Number.isFinite(config.maxPages) ? config.maxPages : 0,
  };
  const job: AuditJobRecord = {
    id,
    url,
    status: "queued",
    progress: initialProgress(url),
    config: persistedConfig,
    createdAt: now,
    updatedAt: now,
  };
  remember(job);
  await writeStoredJson(jobKey(id), job);
  lastFlushAt.set(id, Date.now());
  return job;
}

/**
 * Load job for API polls. Always re-read disk so progress from the background
 * runner is visible even when module memory is split across handlers.
 */
export async function loadAuditJob(id: string): Promise<AuditJobRecord | null> {
  const fromDisk = await readStoredJson<AuditJobRecord>(jobKey(id));
  const fromMemory = memoryJobs.get(id);

  if (!fromDisk && !fromMemory) return null;
  if (!fromDisk) return fromMemory!;
  if (!fromMemory) {
    remember(fromDisk);
    return fromDisk;
  }

  const best = pickFresher(fromDisk, fromMemory);
  remember(best);
  return best;
}

export async function updateAuditJobProgress(
  id: string,
  progress: AuditProgressEvent
): Promise<void> {
  const job = memoryJobs.get(id) ?? (await readStoredJson<AuditJobRecord>(jobKey(id)));
  if (!job || job.status === "completed" || job.status === "failed") return;

  const phaseChanged = job.progress.phase !== progress.phase;
  const percentJump = Math.abs((job.progress.percent || 0) - (progress.percent || 0)) >= 1;
  remember({
    ...job,
    status: "running",
    progress,
    updatedAt: new Date().toISOString(),
  });
  // Force early writes so the run page is not stuck on "Queued"
  scheduleFlush(id, phaseChanged || percentJump || (progress.percent || 0) <= 5);
}

export async function markAuditJobRunning(id: string): Promise<void> {
  const job = memoryJobs.get(id) ?? (await readStoredJson<AuditJobRecord>(jobKey(id)));
  if (!job) return;
  remember({
    ...job,
    status: "running",
    progress: {
      ...job.progress,
      phase: "initializing",
      message: "Starting audit engine...",
      percent: Math.max(job.progress.percent || 0, 1),
    },
    updatedAt: new Date().toISOString(),
  });
  scheduleFlush(id, true);
  // Ensure disk has the "starting" state before crawl begins
  await flushJob(id).catch(() => undefined);
}

export async function completeAuditJob(id: string, report: AuditReport): Promise<void> {
  const pending = pendingFlush.get(id);
  if (pending) {
    clearTimeout(pending);
    pendingFlush.delete(id);
  }

  const slim = slimReport(report);
  const now = new Date().toISOString();

  const next = await updateStoredJson<AuditJobRecord>(jobKey(id), (current) => {
    const base =
      current ??
      memoryJobs.get(id) ??
      ({
        id,
        url: report.url,
        status: "running" as const,
        progress: initialProgress(report.url),
        config: report.config,
        createdAt: now,
        updatedAt: now,
      } satisfies AuditJobRecord);

    return {
      ...base,
      status: "completed",
      report: slim,
      progress: {
        phase: "complete",
        current: slim.pagesAudited,
        total: slim.pagesAudited,
        remaining: 0,
        discovered: slim.totalPagesFound || slim.pagesAudited,
        percent: 100,
        url: slim.url,
        message: "Audit complete",
      },
      updatedAt: now,
    };
  });

  if (next) remember(next);
  lastFlushAt.set(id, Date.now());
}

export async function failAuditJob(id: string, error: string): Promise<void> {
  const pending = pendingFlush.get(id);
  if (pending) {
    clearTimeout(pending);
    pendingFlush.delete(id);
  }

  const now = new Date().toISOString();
  const next = await updateStoredJson<AuditJobRecord>(jobKey(id), (current) => {
    const base = current ?? memoryJobs.get(id);
    if (!base) return null;
    return {
      ...base,
      status: "failed",
      error,
      progress: {
        ...base.progress,
        phase: "failed",
        message: error,
      },
      updatedAt: now,
    };
  });

  if (next) remember(next);
  lastFlushAt.set(id, Date.now());
}
