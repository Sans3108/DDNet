import { _Schema_players_json } from '../../schemas/players/json.js';
import { _PlayersJson2, _Schema_players_json2 } from '../../schemas/players/json2.js';
import { _Schema_players_query } from '../../schemas/players/query.js';
import { DDNetError, ServerRegion, toServerRegion } from '../../util.js';
import { playerFinishedMapsUrl, playerSearchUrl, playerWebsiteUrl, resolvePlayerInput } from '../../internal/endpoints.js';
import { isEmptyObject, wrapError } from '../../internal/errors.js';
import { fetchCachedJson } from '../../internal/http.js';
import { mapWithConcurrency } from '../../internal/async.js';
import type { FinishedMapsOptions, RequestOptions } from '../../options.js';
import { Map } from '../maps/Map.js';
import { CacheManager } from '../other/CacheManager.js';
import { Finish } from '../other/Finish.js';
import { ActivityEntry } from './ActivityEntry.js';
import { DeletedRank } from './DeletedRank.js';
import { GlobalLeaderboard } from './GlobalLeaderboard.js';
import { CompletedMapStats, UncompletedMapStats } from './MapStats.js';
import { Partner } from './Partner.js';
import { buildActivity, buildDeletedRanks, buildFavoritePartners, buildGlobalLeaderboard, buildPlayerFinishes, buildServers } from './playerBuilders.js';
import { Servers } from './Servers.js';

/**
 * A player returned by {@link Player.search}.
 */
export interface PlayerSearchResult {
  name: string;
  points: number;
  toPlayer: (options?: RequestOptions) => Promise<Player>;
}

/**
 * Represents a DDNet player.
 *
 * @example
 * ```ts
 * const coolGuy = await Player.new('Sans3108');
 *
 * console.log(coolGuy.favoriteServer); // "GER"
 * console.log(coolGuy.globalLeaderboard.completionist?.points); // 2727
 * ```
 */
export class Player {
  //#region Declarations

  /**
   * Raw data for this player.
   */
  #rawData!: _PlayersJson2; // Marked private with vanilla JS syntax for better logging.

  /**
   * Player responses cache. (8h default TTL)
   */
  private static cache = new CacheManager<object>('player-cache', 8 * 60 * 60 * 1000); // 8h

  /**
   * Sets the TTL (Time-To-Live) for objects in cache.
   */
  public static setTTL = this.cache.setTTL;

  /**
   * Clears the {@link Player.cache}.
   */
  public static clearCache = this.cache.clearCache;

  /**
   * The name of this player.
   */
  public name!: string;

  /**
   * The url of this player on ddnet.org
   */
  public url!: string;

  /**
   * Global leaderboard stats for this player.
   */
  public globalLeaderboard!: GlobalLeaderboard;

  /**
   * Total amount of points earnable from first completions across all maps.
   */
  public totalCompletionistPoints!: number;

  /**
   * The favorite server region of this player.
   */
  public favoriteServer!: ServerRegion;

  /**
   * First and recent finishes for this player.
   */
  public finishes!: {
    /**
     * First finish ever recorded for this player.
     */
    first: Finish;
    /**
     * Last 10 finishes recorded for this player.
     */
    recent: Finish[];
  };

  /**
   * Favorite partners of this player.
   */
  public favoritePartners!: Partner[];

  /**
   * Server stats leaderboards for this player.
   */
  public serverTypes!: Servers;

  /**
   * Recorded player activity.
   */
  public activity!: ActivityEntry[];

  /**
   * Number of hours played in the past 365 days by this player.
   */
  public hoursPlayedPast365Days!: number;

  /**
   * Finishes that were removed from the rankings.
   */
  public deletedRanks!: DeletedRank[];

  /**
   * All maps stats for this player.
   */
  public allMapStats!: (CompletedMapStats | UncompletedMapStats)[];

  //#endregion

  /**
   * Create a new instance of {@link Player} from API data.
   * Not intended to be used, use {@link Player.new} instead.
   */
  private constructor(
    /**
     * The raw data for this player.
     */
    rawData: _PlayersJson2
  ) {
    this.populate(rawData);
  }

  /**
   * Fetch, parse and construct a new {@link Player} instance.
   *
   * @throws A {@link DDNetError} with code `NOT_FOUND` when the player does not exist.
   */
  public static async new(
    /**
     * The name or ddnet.org url of this player.
     */
    nameOrUrl: string,
    /**
     * Request options.
     */
    options: RequestOptions = {}
  ): Promise<Player> {
    const url = resolvePlayerInput(nameOrUrl);
    const data = await fetchCachedJson({
      url,
      schema: _Schema_players_json2,
      label: 'player',
      cache: this.cache,
      force: options.force,
      isNotFound: isEmptyObject,
      notFoundMessage: `Player "${nameOrUrl}" was not found on ddnet.org.`,
      errorMessage: 'Failed to fetch player data from ddnet.org.'
    });

    return new this(data);
  }

  /**
   * Populate the object with the raw player data.
   */
  private populate(
    /**
     * The raw player data.
     */
    rawData: _PlayersJson2
  ): this {
    this.#rawData = rawData;

    this.name = rawData.player;
    this.url = playerWebsiteUrl(this.name);
    this.globalLeaderboard = buildGlobalLeaderboard(rawData);
    this.totalCompletionistPoints = rawData.points.total;
    this.favoriteServer = toServerRegion(rawData.favorite_server.server);
    this.finishes = buildPlayerFinishes(rawData, this.name);
    this.favoritePartners = buildFavoritePartners(rawData.favorite_partners);
    this.serverTypes = buildServers(rawData.types);
    this.allMapStats = Object.values(this.serverTypes).flatMap(server => server.maps);
    this.activity = buildActivity(rawData.activity);
    this.hoursPlayedPast365Days = rawData.hours_played_past_365_days;
    this.deletedRanks = buildDeletedRanks(rawData.deleted_ranks);

    return this;
  }

  /**
   * Refresh the data for this player.
   */
  public async refresh(): Promise<this> {
    try {
      const data = await fetchCachedJson({
        url: resolvePlayerInput(this.name),
        schema: _Schema_players_json2,
        label: 'player',
        cache: Player.cache,
        force: true,
        isNotFound: isEmptyObject,
        notFoundMessage: `Player "${this.name}" was not found on ddnet.org.`,
        errorMessage: 'Failed to fetch player data from ddnet.org.'
      });

      return this.populate(data);
    } catch (error) {
      throw wrapError(error, `Failed to refresh player "${this.name}"`);
    }
  }

  /**
   * Returns the name and url of this player in markdown format.
   */
  public toString(): string {
    return `[${this.name}](${this.url})`;
  }

  /**
   * Returns the names of all maps this player has finished.
   */
  public async finishedMapNames(options: RequestOptions = {}): Promise<string[]> {
    return await fetchCachedJson({
      url: playerFinishedMapsUrl(this.name),
      schema: _Schema_players_json,
      label: 'finished maps',
      cache: Player.cache,
      force: options.force,
      errorMessage: 'Failed to fetch finished maps from ddnet.org.'
    });
  }

  /**
   * Fetches the {@link Map} objects for all maps this player has finished.
   *
   * @remarks
   * Map requests run with bounded concurrency and share the regular {@link Map}
   * response cache, so repeated calls do not refetch cached maps. The method
   * fails fast on the first map error: unstarted map requests are skipped and
   * already-fetched maps remain in the cache. Use {@link finishedMapNames} and
   * individual `Map.new` calls when partial failures need custom handling.
   */
  public async finishedMaps(options: FinishedMapsOptions = {}): Promise<Map[]> {
    const concurrency = options.concurrency ?? 8;
    if (!Number.isInteger(concurrency) || concurrency < 1) {
      throw new DDNetError('`concurrency` must be a positive integer.', { code: 'INVALID_INPUT' });
    }

    const names = await this.finishedMapNames({ force: options.force });
    return await mapWithConcurrency(names, concurrency, async mapName => await Map.new(mapName, { rankSource: options.rankSource, force: options.force }));
  }

  /**
   * Search for a player.
   *
   * @returns Matching players, or an empty array when none match.
   */
  public static async search(
    /**
     * The value to search for.
     */
    value: string,
    /**
     * Request options.
     */
    options: RequestOptions = {}
  ): Promise<PlayerSearchResult[]> {
    if (value.length === 0) return [];

    const data = await fetchCachedJson({
      url: playerSearchUrl(value),
      schema: _Schema_players_query,
      label: 'player search',
      cache: this.cache,
      force: options.force,
      errorMessage: 'Failed to search players on ddnet.org.'
    });

    return data.map(player => ({
      name: player.name,
      points: player.points,
      toPlayer: async (callOptions?: RequestOptions) => await Player.new(player.name, callOptions)
    }));
  }
}
