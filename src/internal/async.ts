import { DDNetError } from './errors.js';

/**
 * Maps over items with a bounded number of concurrent async workers while
 * preserving the original item order.
 */
export async function mapWithConcurrency<T, R>(items: readonly T[], concurrency: number, worker: (item: T, index: number) => Promise<R>): Promise<R[]> {
  if (!Number.isInteger(concurrency) || concurrency < 1) {
    throw new DDNetError('`concurrency` must be a positive integer.', { code: 'INVALID_INPUT' });
  }

  if (items.length === 0) return [];

  const results = new Array<R>(items.length);
  let nextIndex = 0;
  let stopped = false;

  const run = async (): Promise<void> => {
    while (!stopped) {
      const index = nextIndex++;
      if (index >= items.length) return;
      try {
        results[index] = await worker(items[index], index);
      } catch (error) {
        stopped = true;
        throw error;
      }
    }
  };

  const runnerCount = Math.min(concurrency, items.length);
  await Promise.all(Array.from({ length: runnerCount }, () => run()));
  return results;
}
