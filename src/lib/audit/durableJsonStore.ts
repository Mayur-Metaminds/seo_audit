import { promises as fs } from "node:fs";
import path from "node:path";
import { head, put } from "@vercel/blob";

function useBlob(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN?.trim());
}

function localRoot(): string {
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    return path.join("/tmp", "seo-audit-data");
  }
  return path.join(process.cwd(), ".data");
}

function localPath(key: string): string {
  return path.join(localRoot(), key.replace(/\//g, path.sep));
}

async function ensureLocalDir(key: string): Promise<void> {
  await fs.mkdir(path.dirname(localPath(key)), { recursive: true });
}

/** Serialize read/write per storage key (prevents corrupt JSON from concurrent writes). */
const keyTails = new Map<string, Promise<unknown>>();

async function withKeyLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = keyTails.get(key) ?? Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const chained = prev.then(
    () => gate,
    () => gate
  );
  keyTails.set(key, chained);
  await prev.then(
    () => undefined,
    () => undefined
  );
  try {
    return await fn();
  } finally {
    release();
  }
}

function parseJsonSafe<T>(raw: string): T | null {
  try {
    return JSON.parse(raw) as T;
  } catch {
    // Truncate to first complete JSON object if a race concatenated two writes
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(raw.slice(start, end + 1)) as T;
      } catch {
        return null;
      }
    }
    return null;
  }
}

async function readLocalJson<T>(key: string): Promise<T | null> {
  try {
    const raw = await fs.readFile(localPath(key), "utf8");
    return parseJsonSafe<T>(raw);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return null;
    throw err;
  }
}

async function writeLocalJson(key: string, value: unknown): Promise<void> {
  await ensureLocalDir(key);
  const file = localPath(key);
  const tmp = `${file}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;
  const body = JSON.stringify(value);
  await fs.writeFile(tmp, body, "utf8");
  try {
    // Windows cannot rename over an existing file — remove first while holding the key lock.
    await fs.rm(file, { force: true });
    await fs.rename(tmp, file);
  } catch {
    try {
      await fs.writeFile(file, body, "utf8");
    } finally {
      await fs.unlink(tmp).catch(() => undefined);
    }
  }
}

async function readBlobJson<T>(key: string): Promise<T | null> {
  try {
    const meta = await head(key);
    const res = await fetch(meta.url);
    if (!res.ok) return null;
    const text = await res.text();
    return parseJsonSafe<T>(text);
  } catch {
    return null;
  }
}

async function writeBlobJson(key: string, value: unknown): Promise<void> {
  await put(key, JSON.stringify(value), {
    access: "private",
    addRandomSuffix: false,
    allowOverwrite: true,
  });
}

/** Read JSON from Vercel Blob when configured, otherwise local disk. */
export async function readStoredJson<T>(key: string): Promise<T | null> {
  return withKeyLock(key, async () => {
    if (useBlob()) return readBlobJson<T>(key);
    return readLocalJson<T>(key);
  });
}

/** Write JSON to Vercel Blob when configured, otherwise local disk. */
export async function writeStoredJson(key: string, value: unknown): Promise<void> {
  await withKeyLock(key, async () => {
    if (useBlob()) {
      await writeBlobJson(key, value);
      return;
    }
    await writeLocalJson(key, value);
  });
}

/**
 * Read-modify-write under the same key lock (avoids lost updates / corrupt files).
 * Returns null if the key is missing and createIfMissing is not provided.
 */
export async function updateStoredJson<T>(
  key: string,
  updater: (current: T | null) => T | null | Promise<T | null>
): Promise<T | null> {
  return withKeyLock(key, async () => {
    const current = useBlob() ? await readBlobJson<T>(key) : await readLocalJson<T>(key);
    const next = await updater(current);
    if (next == null) return current;
    if (useBlob()) await writeBlobJson(key, next);
    else await writeLocalJson(key, next);
    return next;
  });
}

export function storageBackend(): "blob" | "filesystem" {
  return useBlob() ? "blob" : "filesystem";
}
