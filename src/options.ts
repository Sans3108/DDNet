import type { ServerRegion } from './util.js';

/**
 * Options shared by cached network requests.
 */
export interface RequestOptions {
  /**
   * Ignore any cached response and fetch fresh data from ddnet.org.
   *
   * @default false
   */
  force?: boolean;
}

/**
 * Options for loading or transitioning to a {@link Map}.
 */
export interface MapRequestOptions extends RequestOptions {
  /**
   * The region to pull ranks from. Omit for global ranks (or to infer it from
   * a supplied ddnet.org map URL); pass `null` to explicitly force global ranks.
   */
  rankSource?: ServerRegion | null;
}

/**
 * Options for fetching all maps a player has finished.
 */
export interface FinishedMapsOptions extends MapRequestOptions {
  /**
   * Maximum number of map requests running at the same time.
   *
   * @default 8
   */
  concurrency?: number;
}
