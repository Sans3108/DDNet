import Keyv from 'keyv';
import KeyvSqlite from '@keyv/sqlite';

/**
 * A simple cache manager.
 *
 * @typeParam T The type of the cached objects.
 */
export class CacheManager<T> {
  /**
   * Data store.
   */
  private store: Keyv<T>;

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
    ttl?: number
  ) {
    this.store = new Keyv<T>({ namespace, store: new KeyvSqlite({ uri: 'sqlite://ddnet_cache.sqlite' }) });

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
  ) {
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
    // Keyv's SQLite store only deletes expired rows lazily, so store.has()
    // reports expired entries as present until they are read.
    return (await this.get(key)) !== undefined;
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
