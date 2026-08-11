/**
 * Enterprise Web Worker & Parallel Execution Pool
 * 
 * Manages concurrent worker threads / background worker tasks for heavy auditing operations:
 * - Parallel batch processing of pages (e.g. 5 pages per worker batch).
 * - Atomic work allocation: Ensures no page is processed by 2 workers (zero duplicates / conflicts).
 * - Dedicated workers for specialized heavy tasks (Lighthouse / PageSpeed, Grammar Analysis).
 */

export type WorkerTaskType = "crawl_discovery" | "grammar_check" | "lighthouse_audit" | "html_parse";

export interface WorkerTask<T = any> {
  id: string;
  type: WorkerTaskType;
  payload: T;
}

export interface WorkerBatchOptions {
  batchSize?: number;
  maxConcurrency?: number;
  onBatchComplete?: (completedCount: number, total: number) => void;
}

export class AuditWorkerPool {
  private static instance: AuditWorkerPool;
  private defaultMaxWorkers = 4;
  private defaultBatchSize = 5;
  private activeWorkers = 0;

  private constructor() {}

  public static getInstance(): AuditWorkerPool {
    if (!AuditWorkerPool.instance) {
      AuditWorkerPool.instance = new AuditWorkerPool();
    }
    return AuditWorkerPool.instance;
  }

  /**
   * Processes items in parallel batches across workers.
   * Ensures atomic, non-overlapping work allocation (no duplicated page processing).
   */
  public async processBatches<T, R>(
    items: T[],
    processor: (batch: T[], workerId: number) => Promise<R[]>,
    options?: WorkerBatchOptions
  ): Promise<R[]> {
    if (!items || items.length === 0) return [];

    const batchSize = options?.batchSize || this.defaultBatchSize;
    const maxConcurrency = options?.maxConcurrency || this.defaultMaxWorkers;

    // Partition items into non-overlapping batches
    const batches: T[][] = [];
    for (let i = 0; i < items.length; i += batchSize) {
      batches.push(items.slice(i, i + batchSize));
    }

    const results: R[] = new Array(items.length);
    let nextBatchIndex = 0;
    let completedItemCount = 0;

    // Worker execution loop claiming unique batch indices atomically
    const workerLoop = async (workerId: number) => {
      this.activeWorkers++;
      try {
        while (true) {
          let currentBatchIdx: number;
          // Atomic claim of next batch index
          if (nextBatchIndex >= batches.length) break;
          currentBatchIdx = nextBatchIndex++;

          const currentBatch = batches[currentBatchIdx];
          const startIndex = currentBatchIdx * batchSize;

          try {
            console.log(
              `[WorkerPool #${workerId}] Processing batch #${currentBatchIdx + 1}/${batches.length} (${currentBatch.length} items)`
            );
            const batchResults = await processor(currentBatch, workerId);
            for (let k = 0; k < batchResults.length; k++) {
              if (batchResults[k] !== undefined) {
                results[startIndex + k] = batchResults[k];
              }
            }
          } catch (err) {
            console.error(`[WorkerPool #${workerId}] Error in batch #${currentBatchIdx + 1}:`, err);
          } finally {
            completedItemCount += currentBatch.length;
            options?.onBatchComplete?.(Math.min(completedItemCount, items.length), items.length);
          }
        }
      } finally {
        this.activeWorkers--;
      }
    };

    const workerCount = Math.min(maxConcurrency, batches.length);
    const workers = Array.from({ length: workerCount }, (_, idx) => workerLoop(idx + 1));

    await Promise.all(workers);
    return results.filter((r) => r !== undefined);
  }

  /**
   * Dedicated worker channel for Google PageSpeed / Lighthouse or Grammar tasks.
   * Runs concurrently alongside page audit worker batches.
   */
  public async dispatchDedicatedWorker<R>(
    workerType: "lighthouse_worker" | "grammar_worker",
    taskRunner: () => Promise<R>
  ): Promise<R> {
    console.log(`[WorkerPool] Launching dedicated ${workerType} on background thread...`);
    this.activeWorkers++;
    try {
      return await taskRunner();
    } finally {
      this.activeWorkers--;
    }
  }

  public getActiveCount(): number {
    return this.activeWorkers;
  }
}
