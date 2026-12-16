import { _MapsJson, _Schema_maps_json } from '../../schemas/maps/json.js';
import { _Schema_maps_query } from '../../schemas/maps/query.js';
import { DDNetError, LatestFinishesFilters, ServerRegion, Tile, dePythonifyTime, getLatestFinishes, splitMappers, timeString } from '../../util.js';
import { mapDataUrl, mapSearchUrl, mapWebsiteUrlWithRegion } from '../../internal/endpoints.js';
import { fetchCachedJson } from '../../internal/http.js';
import { deslugify, safeDecodeURIComponent } from '../../internal/slugs.js';
import { CacheManager } from '../other/CacheManager.js';
import { Finish } from '../other/Finish.js';
import { Player } from '../players/Player.js';
import { ServerType, toServerType } from '../players/Servers.js';
import { Mapper } from './Mapper.js';
import { MaxFinish } from './MaxFinish.js';

function isServerRegion(value: string): value is ServerRegion {
  return Object.values<string>(ServerRegion).includes(value);
}

/**
 * Resolves a map name, website URL or API URL into the API request URL and
 * the rank source encoded by that input.
 */
function resolveMapRequest(nameOrUrl: string, rankSource?: ServerRegion | null): { url: string; rankSource: ServerRegion | null } {
  const hasExplicitRankSource = rankSource !== undefined;

  if (nameOrUrl.startsWith('https://ddnet.org/maps/')) {
    const inputUrl = new URL(nameOrUrl);

    if (inputUrl.searchParams.has('json')) {
      const country = inputUrl.searchParams.get('country')?.toUpperCase();
      const urlRankSource = country && isServerRegion(country) ? country : null;
      const effectiveRankSource = hasExplicitRankSource ? rankSource : urlRankSource;
      const mapName = inputUrl.searchParams.get('json') ?? '';

      return { url: mapDataUrl(mapName, effectiveRankSource), rankSource: effectiveRankSource };
    }

    const segments = inputUrl.pathname.split('/').filter(Boolean);
    if (segments[0] === 'maps' && segments.length >= 2) {
      const slug = safeDecodeURIComponent(segments[segments.length - 1]);
      const mapName = deslugify(slug);
      const regionSegment = segments.length >= 3 ? segments[segments.length - 2].toUpperCase() : undefined;
      const urlRankSource = regionSegment && isServerRegion(regionSegment) ? regionSegment : null;
      const effectiveRankSource = hasExplicitRankSource ? rankSource : urlRankSource;

      return { url: mapDataUrl(mapName, effectiveRankSource), rankSource: effectiveRankSource };
    }
  }

  return { url: mapDataUrl(nameOrUrl, rankSource), rankSource: rankSource ?? null };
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
   * The average finish time of this map in seconds.
   */
  public averageTimeSeconds!: number;

  /**
   * String formatted average finish time.
   *
   * @example "03:23"
   */
  public averageTimeString!: string;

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
   * Not intended to be used, use {@link new Map.new} instead.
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
   */
  public static async new(
    /**
     * The name or ddnet.org url of this map.
     */
    nameOrUrl: string,
    /**
     * The region to pull ranks from. Omit for global ranks.
     *
     * @remarks
     * When a map URL is used, its region is inferred automatically unless this option is provided.
     */
    rankSource?: ServerRegion | null,
    /**
     * Wether to bypass the map data cache.
     */
    bypassCache = false
  ): Promise<Map> {
    const { url, rankSource: effectiveRankSource } = resolveMapRequest(nameOrUrl, rankSource);
    const data = await fetchCachedJson({
      url,
      schema: _Schema_maps_json,
      cache: this.cache,
      force: bypassCache,
      errorMessage: 'An error has occurred while fetching the map data from ddnet.org!'
    });

    return new this(data, effectiveRankSource);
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

    this.url = this.rankSource ? mapWebsiteUrlWithRegion(this.#rawData.website, this.rankSource) : this.#rawData.website;

    this.name = this.#rawData.name;
    this.thumbnailUrl = this.#rawData.thumbnail;
    this.webPreviewUrl = this.#rawData.web_preview;
    this.type = toServerType(this.#rawData.type);
    this.points = this.#rawData.points;
    this.difficulty = this.#rawData.difficulty;
    this.mappers = splitMappers(this.#rawData.mapper).map(mapperName => new Mapper({ name: mapperName }));
    this.releasedTimestamp = this.#rawData.release ? dePythonifyTime(this.#rawData.release) : null;
    this.biggestTeam = this.#rawData.biggest_team;
    this.width = this.#rawData.width;
    this.height = this.#rawData.height;
    this.tiles = this.#rawData.tiles.map(tile => {
      const values = Object.values<string>(Tile).filter(t => t !== Tile.UNKNOWN_TILE);

      return !values.includes(tile) ? Tile.UNKNOWN_TILE : (tile as Tile);
    });

    this.teamFinishes = this.#rawData.team_ranks.map(
      rank =>
        new Finish({
          region: !Object.values<string>(ServerRegion).includes(rank.country) ? ServerRegion.UNK : (rank.country as ServerRegion),
          mapName: this.name,
          players: rank.players,
          rank: {
            placement: rank.rank,
            points: this.points
          },
          timeSeconds: rank.time,
          timestamp: dePythonifyTime(rank.timestamp)
        })
    );

    this.finishes = this.#rawData.ranks.map(
      rank =>
        new Finish({
          region: !Object.values<string>(ServerRegion).includes(rank.country) ? ServerRegion.UNK : (rank.country as ServerRegion),
          mapName: this.name,
          players: [rank.player],
          rank: {
            placement: rank.rank,
            points: this.points
          },
          timeSeconds: rank.time,
          timestamp: dePythonifyTime(rank.timestamp)
        })
    );

    this.maxFinishes = this.#rawData.max_finishes.map(mf => new MaxFinish({ maxTimestamp: dePythonifyTime(mf.max_timestamp), minTimestamp: dePythonifyTime(mf.min_timestamp), count: mf.num, player: mf.player, rank: mf.rank, time: mf.time }));
    this.averageTimeSeconds = this.#rawData.average_time ?? -1;
    this.averageTimeString = timeString(this.averageTimeSeconds);
    this.firstFinishTimestamp = this.#rawData.first_finish ? dePythonifyTime(this.#rawData.first_finish) : null;
    this.lastFinishTimestamp = this.#rawData.last_finish ? dePythonifyTime(this.#rawData.last_finish) : null;
    this.finishCount = this.#rawData.finishes ?? 0;
    this.finishersCount = this.#rawData.finishers ?? 0;

    return this;
  }

  /**
   * Refresh the data for this map.
   */
  public async refresh(): Promise<this> {
    const { url, rankSource } = resolveMapRequest(this.name, this.rankSource);

    try {
      const data = await fetchCachedJson({
        url,
        schema: _Schema_maps_json,
        cache: Map.cache,
        force: true,
        errorMessage: 'An error has occurred while fetching the map data from ddnet.org!'
      });

      return this.populate(data, rankSource);
    } catch (error) {
      throw new DDNetError(`Failed to refresh map ${this.name}`, error);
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
   */
  public static async search(
    /**
     * The value to search for.
     */
    value: string,
    /**
     * The region to pull ranks from in the `toMap` function from the returned value. Omit for global ranks.
     */
    rankSource?: ServerRegion | null,
    /**
     * Wether to bypass the cache.
     */
    force = false
  ): Promise<
    | {
        mappers: { name: string; toMapper: () => Mapper; toPlayer: () => Promise<Player> }[];
        type: ServerType;
        name: string;
        toMap: () => Promise<Map>;
        latestFinishes: (filters?: LatestFinishesFilters) => Promise<Finish[]>;
      }[]
    | null
  > {
    const data = await fetchCachedJson({
      url: mapSearchUrl(value),
      schema: _Schema_maps_query,
      cache: Map.cache,
      force,
      errorMessage: 'An error has occurred while fetching the map data from ddnet.org!'
    });

    if (data.length === 0) return null;

    return data.map(map => ({
      name: map.name,
      mappers: splitMappers(map.mapper).map(mapperName => ({
        name: mapperName.trim(),
        toMapper: () => new Mapper({ name: mapperName.trim() }),
        toPlayer: async () => await Player.new(mapperName.trim())
      })),
      type: toServerType(map.type),
      toMap: async () => await Map.new(map.name, rankSource),
      latestFinishes: async filters => await Map.getLatestFinishes(map.name, filters)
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
    const finishes = await getLatestFinishes(filters);

    return finishes.filter(f => f.mapName === mapName);
  }
}
