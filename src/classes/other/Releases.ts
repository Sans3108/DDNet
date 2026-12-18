import { _Releases, _Schema_releases } from '../../schemas/other/releases.js';
import { RELEASES_URL } from '../../internal/endpoints.js';
import { wrapError } from '../../internal/errors.js';
import { fetchCachedJson } from '../../internal/http.js';
import type { RequestOptions } from '../../options.js';
import { dePythonifyTime } from '../../util.js';
import { ServerType } from '../players/Servers.js';
import { CacheManager } from './CacheManager.js';
import { Release } from './Release.js';

/**
 * Represents DDNet map releases.
 */
export class Releases {
  //#region Cache

  /**
   * Releases responses cache. (12h default TTL)
   */
  private static cache = new CacheManager<object>('releases-cache', 12 * 60 * 60 * 1000); // 12h ttl

  /**
   * Sets the TTL (Time-To-Live) for objects in cache.
   */
  public static setTTL = this.cache.setTTL;

  /**
   * Clears the {@link Releases.cache}.
   */
  public static clearCache = this.cache.clearCache;

  //#endregion

  //#region Declarations

  /**
   * Raw releases data.
   */
  #rawData!: _Releases; // Marked private with vanilla JS syntax for better logging.

  /**
   * Array with all the map releases.
   */
  public maps!: Release[];

  //#endregion

  /**
   * Create a new instance of {@link Releases} from API data.
   * Not intended to be used, use {@link Releases.new} instead.
   */
  private constructor(
    /**
     * The raw data for this map.
     */
    rawData: _Releases
  ) {
    this.populate(rawData);
  }

  /**
   * Fetch, parse and construct a new {@link Releases} instance.
   */
  public static async new(
    /**
     * Request options.
     */
    options: RequestOptions = {}
  ): Promise<Releases> {
    const data = await fetchCachedJson({
      url: RELEASES_URL,
      schema: _Schema_releases,
      label: 'releases',
      cache: this.cache,
      force: options.force,
      errorMessage: 'Failed to fetch releases from ddnet.org.'
    });

    return new this(data);
  }

  /**
   * Populate the object with the raw releases data.
   */
  private populate(
    /**
     * The raw releases data.
     */
    rawData: _Releases
  ): this {
    this.#rawData = rawData;
    this.maps = rawData.map(
      release =>
        new Release({
          name: release.name,
          type: release.type,
          releaseTimestamp: dePythonifyTime(release.release),
          width: release.width ?? 0,
          height: release.height ?? 0,
          tiles: release.tiles ?? [],
          difficulty: release.difficulty,
          points: release.points,
          mapper: release.mapper,
          thumbnail: release.thumbnail,
          web_preview: release.web_preview,
          website: release.website
        })
    );

    return this;
  }

  /**
   * Refresh the releases data.
   */
  public async refresh(): Promise<this> {
    try {
      const data = await fetchCachedJson({
        url: RELEASES_URL,
        schema: _Schema_releases,
        label: 'releases',
        cache: Releases.cache,
        force: true,
        errorMessage: 'Failed to fetch releases from ddnet.org.'
      });

      return this.populate(data);
    } catch (error) {
      throw wrapError(error, 'Failed to refresh releases');
    }
  }

  /**
   * Get all the releases of a specific {@link ServerType}.
   */
  public getServer(
    /**
     * The type of the releases.
     */
    type: ServerType
  ): Release[] {
    return this.maps.filter(map => map.type === type);
  }
}
