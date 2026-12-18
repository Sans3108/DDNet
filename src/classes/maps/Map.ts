import { _MapsJson, _Schema_maps_json } from '../../schemas/maps/json.js';
import { _Schema_maps_query } from '../../schemas/maps/query.js';
import { DDNetError, LatestFinishesFilters, ServerRegion, Tile, dePythonifyTime, getLatestFinishes, timeString } from '../../util.js';
import { mapSearchUrl, mapWebsiteUrlWithRegion } from '../../internal/endpoints.js';
import { isEmptyObject, wrapError } from '../../internal/errors.js';
import { fetchCachedJson } from '../../internal/http.js';
import type { MapRequestOptions, RequestOptions } from '../../options.js';
import { CacheManager } from '../other/CacheManager.js';
import { Finish } from '../other/Finish.js';
import { Player } from '../players/Player.js';
import { ServerType, toServerType } from '../players/Servers.js';
import { Mapper, parseMappers } from './Mapper.js';
import { MaxFinish } from './MaxFinish.js';
import { buildMapFinishes, buildMapTeamFinishes, buildMapTiles, buildMaxFinishes } from './mapBuilders.js';
import { resolveMapRequest } from './mapRequest.js';

/**
 * A map returned by {@link Map.search}.
 */
export interface MapSearchResult {
  name: string;
  mappers: { name: string; toMapper: () => Mapper; toPlayer: (options?: RequestOptions) => Promise<Player> }[];
  type: ServerType;
  toMap: (options?: MapRequestOptions) => Promise<Map>;
  latestFinishes: (filters?: LatestFinishesFilters) => Promise<Finish[]>;
}

/**
 * Represents a DDNet map.
 *
 * @example
 * ```ts
 * const myFavMap = await Map.new('Kobra 4');
 *
 * console.log(myFavMap.webPreviewUrl); // "https://ddnet.org/mappreview/?map=Kobra+4"
 * console.log(myFavMap.difficulty); // 4
 * console.log(myFavMap.maxFinishes[0]);
 * // MapMaxFinish {
 * //   rank: 1,
 * //   player: 'nameless tee',
 * //   count: 659,
 * //   timeSeconds: 1754617.6977539062,
 * //   timeString: '487:23:37',
 * //   minTimestamp: 1438545584000,
 * //   maxTimestamp: 1714287869000
 * // }
 * ```
 */
export class Map {
  //#region Declarations

  /**
   * Raw data for this map.
   */
  #rawData!: _MapsJson; // Marked private with vanilla JS syntax for better logging.

  /**
   * Map responses cache. (24h default TTL)
   */
  private static cache = new CacheManager<object>('map-cache', 24 * 60 * 60 * 1000); // 24h

  /**
   * Sets the TTL (Time-To-Live) for objects in cache.
   */
  public static setTTL = this.cache.setTTL;

  /**
   * Clears the {@link Map.cache}.
   */
  public static clearCache = this.cache.clearCache;

  /**
   * The name of this map.
   */
  public name!: string;

  /**
   * The url of this map on ddnet.org
   */
  public url!: string;

  /**
   * The direct url of this map's thumbnail image.
   */
  public thumbnailUrl!: string;

  /**
   * The url to the interactive web preview of this map.
   */
  public webPreviewUrl!: string;

  /**
   * The type of this map.
   */
  public type!: ServerType;

  /**
   * Amount of points awarded for completing this map.
   */
  public points!: number;

  /**
   * Star difficulty of this map.
   */
  public difficulty!: number;

  /**
   * Authors of this map.
   */
  public mappers!: Mapper[];

  /**
   * Release timestamp of this map.
   */
  public releasedTimestamp!: number | null;

  /**
   * Biggest team to ever finish this map.
   */
  public biggestTeam!: number;

  /**
   * The width of this map.
   */
  public width!: number;

  /**
   * The height of this map.
   */
  public height!: number;

  /**
   * Array of tiles used in this map.
   */
  public tiles!: Tile[];

  /**
   * The region from which ranks are pulled. `null` for global ranks.
   */
  public rankSource!: ServerRegion | null;

  /**
   * Team finishes for this map.
   */
  public teamFinishes!: Finish[];

  /**
   * Ranks for this map.
   */
  public finishes!: Finish[];

  /**
   * Top of most amount of finishes on this map.
   */
  public maxFinishes!: MaxFinish[];

  /**
   * The average finish time of this map in seconds, or `null` when the map has
   * no recorded finishes. Uses `average_time` when provided, falling back to
   * `median_time` for older upstream payloads.
   */
  public averageTimeSeconds!: number | null;

  /**
   * String formatted average finish time, or `null` when unavailable.
   *
   * @example "03:23"
   */
  public averageTimeString!: string | null;

  /**
   * Timestamp for the first recorded finish on this map.
   */
  public firstFinishTimestamp!: number | null;

  /**
   * Timestamp for the last recorded finish on this map.
   */
  public lastFinishTimestamp!: number | null;

  /**
   * The total amount of times this map has been finished by any player.
   */
  public finishCount!: number;

  /**
   * The total amount of players that have ever finished this map.
   */
  public finishersCount!: number;
  //#endregion

  /**
   * Create a new instance of {@link Map} from API data.
   * Not intended to be used, use {@link Map.new} instead.
   */
  private constructor(
    /**
     * The raw data for this map.
     */
    rawData: _MapsJson,
    /**
     * The region to pull ranks from. `null` for global ranks.
     */
    rankSource: ServerRegion | null
  ) {
    this.populate(rawData, rankSource);
  }

  /**
   * Fetch, parse and construct a new {@link Map} instance.
   *
   * @throws A {@link DDNetError} with code `NOT_FOUND` when the map does not exist.
   */
  public static async new(
    /**
     * The name or ddnet.org url of this map.
     */
    nameOrUrl: string,
    /**
     * Request options. When a map URL is used, its region is inferred
     * automatically unless `rankSource` is provided.
     */
    options: MapRequestOptions = {}
  ): Promise<Map> {
    const { url, rankSource } = resolveMapRequest(nameOrUrl, options);
    const data = await fetchCachedJson({
      url,
      schema: _Schema_maps_json,
      label: 'map',
      cache: this.cache,
      force: options.force,
      isNotFound: isEmptyObject,
      notFoundMessage: `Map "${nameOrUrl}" was not found on ddnet.org.`,
      errorMessage: 'Failed to fetch map data from ddnet.org.'
    });

    return new this(data, rankSource);
  }

  /**
   * Populate the object with the raw map data.
   */
  private populate(
    /**
     * The raw map data.
     */
    rawData: _MapsJson,
    /**
     * The region to pull ranks from. `null` for global ranks.
     */
    rankSource: ServerRegion | null
  ): this {
    this.#rawData = rawData;
    this.rankSource = rankSource;

    this.url = rankSource ? mapWebsiteUrlWithRegion(rawData.website, rankSource) : rawData.website;
    this.name = rawData.name;
    this.thumbnailUrl = rawData.thumbnail;
    this.webPreviewUrl = rawData.web_preview;
    this.type = toServerType(rawData.type);
    this.points = rawData.points;
    this.difficulty = rawData.difficulty;
    this.mappers = parseMappers(rawData.mapper);
    this.releasedTimestamp = rawData.release ? dePythonifyTime(rawData.release) : null;
    this.biggestTeam = rawData.biggest_team;
    this.width = rawData.width;
    this.height = rawData.height;
    this.tiles = buildMapTiles(rawData.tiles);
    this.teamFinishes = buildMapTeamFinishes(rawData, this.name, this.points, this.type);
    this.finishes = buildMapFinishes(rawData, this.name, this.points, this.type);
    this.maxFinishes = buildMaxFinishes(rawData);

    const averageTime = rawData.average_time ?? rawData.median_time ?? null;
    this.averageTimeSeconds = averageTime;
    this.averageTimeString = averageTime === null ? null : timeString(averageTime);
    this.firstFinishTimestamp = rawData.first_finish ? dePythonifyTime(rawData.first_finish) : null;
    this.lastFinishTimestamp = rawData.last_finish ? dePythonifyTime(rawData.last_finish) : null;
    this.finishCount = rawData.finishes ?? 0;
    this.finishersCount = rawData.finishers ?? 0;

    return this;
  }

  /**
   * Refresh the data for this map.
   */
  public async refresh(): Promise<this> {
    const { url, rankSource } = resolveMapRequest(this.name, { rankSource: this.rankSource });

    try {
      const data = await fetchCachedJson({
        url,
        schema: _Schema_maps_json,
        label: 'map',
        cache: Map.cache,
        force: true,
        isNotFound: isEmptyObject,
        notFoundMessage: `Map "${this.name}" was not found on ddnet.org.`,
        errorMessage: 'Failed to fetch map data from ddnet.org.'
      });

      return this.populate(data, rankSource);
    } catch (error) {
      throw wrapError(error, `Failed to refresh map "${this.name}"`);
    }
  }

  /**
   * Returns the name and url of this map in markdown format.
   */
  public toString(): string {
    return `[${this.name}](${this.url})`;
  }

  /**
   * Search for a map.
   *
   * @returns Matching maps, or an empty array when none match.
   */
  public static async search(
    /**
     * The value to search for.
     */
    value: string,
    /**
     * Request options.
     */
    options: MapRequestOptions = {}
  ): Promise<MapSearchResult[]> {
    if (value.length === 0) return [];

    const data = await fetchCachedJson({
      url: mapSearchUrl(value),
      schema: _Schema_maps_query,
      label: 'map search',
      cache: this.cache,
      force: options.force,
      errorMessage: 'Failed to search maps on ddnet.org.'
    });

    return data.map(map => ({
      name: map.name,
      mappers: parseMappers(map.mapper).map(mapper => ({
        name: mapper.name,
        toMapper: () => new Mapper({ name: mapper.name }),
        toPlayer: async (callOptions?: RequestOptions) => await Player.new(mapper.name, callOptions)
      })),
      type: toServerType(map.type),
      toMap: async (callOptions: MapRequestOptions = {}) =>
        await Map.new(map.name, {
          rankSource: callOptions.rankSource !== undefined ? callOptions.rankSource : options.rankSource,
          force: callOptions.force
        }),
      latestFinishes: async (filters?: LatestFinishesFilters) => await Map.getLatestFinishes(map.name, filters)
    }));
  }

  /**
   * Get latest finishes, filtered for this map.
   */
  public async getLatestFinishes(
    /**
     * Filtering options for latest finishes.
     */
    filters?: LatestFinishesFilters
  ): Promise<Finish[]> {
    return await Map.getLatestFinishes(this.name, filters);
  }

  /**
   * Get latest finishes, filtered for a specific map.
   */
  public static async getLatestFinishes(
    /**
     * The name of the map.
     */
    mapName: string,
    /**
     * Filtering options for latest finishes.
     */
    filters?: LatestFinishesFilters
  ): Promise<Finish[]> {
    return await getLatestFinishes({ ...filters, mapName });
  }
}
