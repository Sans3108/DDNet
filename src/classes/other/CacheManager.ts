/**
 * Storage backend for a {@link CacheManager}.
 */
export interface CacheStore<T> {
  get(key: string): Promise<T | undefined>;
  set(key: string, value: T, ttlMs: number): Promise<void>;
  delete(key: string): Promise<boolean>;
  clear(): Promise<void>;
}

interface MemoryCacheEntry<T> {
  value: T;
  expiresAt: number | null;
}

/**
 * Runtime-independent in-memory cache store with lazy TTL expiration.
 */
class MemoryCacheStore<T> implements CacheStore<T> {
  private entries = new Map<string, MemoryCacheEntry<T>>();

  public async get(key: string): Promise<T | undefined> {
    const entry = this.entries.get(key);
    if (!entry) return undefined;

    if (entry.expiresAt !== null && Date.now() >= entry.expiresAt) {
      this.entries.delete(key);
      return undefined;
    }

    return entry.value;
  }

  public async set(key: string, value: T, ttlMs: number): Promise<void> {
    this.entries.set(key, {
      value,
      expiresAt: ttlMs > 0 ? Date.now() + ttlMs : null
    });
  }

  public async delete(key: string): Promise<boolean> {
    return this.entries.delete(key);
  }

  public async clear(): Promise<void> {
    this.entries.clear();
  }
}

/**
 * A simple, runtime-independent cache manager with TTL support.
 *
 * @typeParam T The type of the cached objects.
 */
export class CacheManager<T> {
  /**
   * Data store.
   */
  private store: CacheStore<T>;

  /**
   * Namespace for this cache (kept for diagnostics and API compatibility).
   */
  private readonly namespace: string;

  /**
   * "Time-To-Live" - How much time (in milliseconds) before a cached object becomes stale, and thus removed automatically.
   *
   * Changing this value does not affect old objects.
   *
   * @default 14400000 // 4 hours
   */
  private ttl: number;

  /**
   * Default TTL.
   */
  private static defaultTTL = 4 * 60 * 60 * 1000; // 4h

  /**
   * Construct a new {@link CacheManager} instance.
   */
  constructor(
    /**
     * The namespace to use for this cache.
     */
    namespace: string,
    /**
     * The TTL (Time-To-Live) for objects in cache.
     *
     * @default 14400000 // 4 hours
     */
    ttl?: number,
    /**
     * Optional custom storage backend. Defaults to an in-memory TTL store.
     */
    store?: CacheStore<T>
  ) {
    this.namespace = namespace;
    this.store = store ?? new MemoryCacheStore<T>();
    this.ttl = ttl ?? CacheManager.defaultTTL;

    // Bind these methods so they can be safely exposed as detached callbacks
    // on the owning classes (e.g. `Player.clearCache`, `Player.setTTL`).
    this.setTTL = this.setTTL.bind(this);
    this.clearCache = this.clearCache.bind(this);
  }

  /**
   * Sets a key to a value in the cache.
   */
  public async set(
    /**
     * The key to set.
     */
    key: string,
    /**
     * The value to set.
     */
    value: T
  ): Promise<void> {
    await this.store.set(key, value, this.ttl);
  }

  /**
   * Gets the value of the given key from the cache.
   */
  public async get(
    /**
     * The key to get.
     */
    key: string
  ): Promise<T | undefined> {
    return await this.store.get(key);
  }

  /**
   * Checks if the cache has a value for the given key.
   */
  public async has(
    /**
     * The key to check.
     */
    key: string
  ): Promise<boolean> {
    return (await this.get(key)) !== undefined;
  }

  /**
   * Deletes a value from the cache.
   */
  public async delete(
    /**
     * The key to delete.
     */
    key: string
  ): Promise<boolean> {
    return await this.store.delete(key);
  }

  /**
   * Sets the {@link CacheManager.ttl}.
   */
  public setTTL(
    /**
     * If provided, sets the {@link CacheManager.ttl} to this value, otherwise uses the default value.
     */
    ttlMS?: number
  ): void {
    this.ttl = ttlMS ?? CacheManager.defaultTTL;
  }

  /**
   * Clears the {@link CacheManager.store}.
   */
  public async clearCache(): Promise<void> {
    return await this.store.clear();
  }
}
