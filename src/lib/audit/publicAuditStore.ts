import path from "node:path";
import type { AuditReport } from "@/types/audit.types";
import { readStoredJson, writeStoredJson } from "@/lib/audit/durableJsonStore";
import {
  PUBLIC_UNLOCK_LIMIT,
  emptyMeta,
  findCheck,
  normalizeSlug,
  stripCheckForPublic,
  toPublicReport,
  type PublicAuditMeta,
  type PublicAuditPayload,
  type UnlockResult,
} from "@/lib/audit/publicAudit";

const tails = new Map<string, Promise<unknown>>();

function reportKey(slug: string): string {
  return `public-audits/${slug}.json`;
}

function metaKey(slug: string): string {
  return `public-audits/${slug}.meta.json`;
}

function lockPath(slug: string): string {
  const root =
    process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME
      ? path.join("/tmp", "seo-audit-data", "locks")
      : path.join(process.cwd(), ".data", "locks");
  return path.join(root, `public-audit-${slug}.lock`);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withFileLock<T>(slug: string, fn: () => Promise<T>): Promise<T> {
  if (process.env.BLOB_READ_WRITE_TOKEN?.trim()) {
    return fn();
  }

  const { promises: fs } = await import("node:fs");
  const file = lockPath(slug);
  await fs.mkdir(path.dirname(file), { recursive: true });
  const started = Date.now();

  while (true) {
    try {
      const handle = await fs.open(file, "wx");
      try {
        await handle.writeFile(String(Date.now()), "utf8");
        return await fn();
      } finally {
        await handle.close().catch(() => undefined);
        await fs.unlink(file).catch(() => undefined);
      }
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code !== "EEXIST") throw err;
      if (Date.now() - started > 8000) {
        throw new Error("Could not lock public audit for update");
      }
      try {
        const stat = await fs.stat(file);
        if (Date.now() - stat.mtimeMs > 15000) {
          await fs.unlink(file).catch(() => undefined);
          continue;
        }
      } catch {
        // lock vanished — retry immediately
      }
      await sleep(40);
    }
  }
}

async function withSlugLock<T>(slug: string, fn: () => Promise<T>): Promise<T> {
  const prev = tails.get(slug) ?? Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  tails.set(
    slug,
    prev.then(
      () => gate,
      () => gate
    )
  );
  await prev.then(
    () => undefined,
    () => undefined
  );
  try {
    return await withFileLock(slug, fn);
  } finally {
    release();
  }
}

async function readJson<T>(key: string): Promise<T | null> {
  return readStoredJson<T>(key);
}

async function writeJson(key: string, value: unknown): Promise<void> {
  await writeStoredJson(key, value);
}

export async function publishPublicAudit(slug: string, report: AuditReport): Promise<PublicAuditPayload> {
  const normalized = normalizeSlug(slug);
  if (!normalized) throw new Error("Invalid slug");
  if (report.status !== "completed") throw new Error("Only completed audits can be published");

  return withSlugLock(normalized, async () => {
    const now = new Date().toISOString();
    const existing = (await readJson<PublicAuditMeta>(metaKey(normalized))) ?? emptyMeta(now);
    const meta: PublicAuditMeta = {
      unlockedCheckpointIds: existing.unlockedCheckpointIds.slice(0, PUBLIC_UNLOCK_LIMIT),
      publishedAt: existing.publishedAt || now,
      updatedAt: now,
    };
    await writeJson(reportKey(normalized), report);
    await writeJson(metaKey(normalized), meta);
    return {
      slug: normalized,
      report: toPublicReport(report, meta.unlockedCheckpointIds),
      unlockedCheckpointIds: meta.unlockedCheckpointIds,
      unlocksRemaining: Math.max(0, PUBLIC_UNLOCK_LIMIT - meta.unlockedCheckpointIds.length),
    };
  });
}

export async function loadPublicAudit(slug: string): Promise<PublicAuditPayload | null> {
  const normalized = normalizeSlug(slug);
  if (!normalized) return null;

  const report = await readJson<AuditReport>(reportKey(normalized));
  if (!report) return null;

  const meta = (await readJson<PublicAuditMeta>(metaKey(normalized))) ?? emptyMeta();
  const unlocked = meta.unlockedCheckpointIds.slice(0, PUBLIC_UNLOCK_LIMIT);

  return {
    slug: normalized,
    report: toPublicReport(report, unlocked),
    unlockedCheckpointIds: unlocked,
    unlocksRemaining: Math.max(0, PUBLIC_UNLOCK_LIMIT - unlocked.length),
  };
}

export async function unlockPublicCheck(slug: string, checkpointId: number): Promise<UnlockResult | null> {
  const normalized = normalizeSlug(slug);
  if (!normalized) return null;
  if (!Number.isInteger(checkpointId) || checkpointId < 1) return null;

  return withSlugLock(normalized, async () => {
    const report = await readJson<AuditReport>(reportKey(normalized));
    if (!report) return null;

    const check = findCheck(report, checkpointId);
    if (!check) return null;

    const now = new Date().toISOString();
    const meta = (await readJson<PublicAuditMeta>(metaKey(normalized))) ?? emptyMeta(now);
    const unlocked = [...new Set(meta.unlockedCheckpointIds)].slice(0, PUBLIC_UNLOCK_LIMIT);

    if (unlocked.includes(checkpointId)) {
      return {
        status: "already_unlocked" as const,
        check: stripCheckForPublic(check, true),
        unlockedCheckpointIds: unlocked,
        unlocksRemaining: Math.max(0, PUBLIC_UNLOCK_LIMIT - unlocked.length),
      };
    }

    if (unlocked.length >= PUBLIC_UNLOCK_LIMIT) {
      return {
        status: "locked" as const,
        unlockedCheckpointIds: unlocked,
        unlocksRemaining: 0 as const,
      };
    }

    unlocked.push(checkpointId);
    const nextMeta: PublicAuditMeta = {
      unlockedCheckpointIds: unlocked,
      publishedAt: meta.publishedAt || now,
      updatedAt: now,
    };
    await writeJson(metaKey(normalized), nextMeta);

    return {
      status: "unlocked" as const,
      check: stripCheckForPublic(check, true),
      unlockedCheckpointIds: unlocked,
      unlocksRemaining: Math.max(0, PUBLIC_UNLOCK_LIMIT - unlocked.length),
    };
  });
}
