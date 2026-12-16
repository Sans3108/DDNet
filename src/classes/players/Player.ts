import { _Schema_players_json } from '../../schemas/players/json.js';
import { _PlayersJson2, _Schema_players_json2 } from '../../schemas/players/json2.js';
import { _Schema_players_query } from '../../schemas/players/query.js';
import { DDNetError, dePythonifyTime, ServerRegion } from '../../util.js';
import { playerFinishedMapsUrl, playerSearchUrl, playerWebsiteUrl, resolvePlayerInput } from '../../internal/endpoints.js';
import { fetchCachedJson } from '../../internal/http.js';
import { Map } from '../maps/Map.js';
import { CacheManager } from '../other/CacheManager.js';
import { Finish } from '../other/Finish.js';
import { ActivityEntry } from './ActivityEntry.js';
import { GlobalLeaderboard } from './GlobalLeaderboard.js';
import { Leaderboard } from './Leaderboard.js';
import { CompletedMapStats, UncompletedMapStats } from './MapStats.js';
import { Partner } from './Partner.js';
import { ServerStats } from './ServerStats.js';
import { Servers, ServerType, toServerType } from './Servers.js';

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
    recent: (Finish & { mapType: ServerType })[];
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
  public hoursPlayedPast365days!: number;

  /**
   * All maps stats for this player.
   */
  public allMapStats!: (UncompletedMapStats | CompletedMapStats)[];

  //#endregion

  /**
   * Create a new instance of {@link Player} from API data.
   * Not intended to be used, use {@link new Player.new} instead.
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
   */
  public static async new(
    /**
     * The name or ddnet.org url of this player.
     */
    nameOrUrl: string,
    /**
     * Wether to bypass the player data cache.
     */
    bypassCache = false
  ): Promise<Player> {
    const data = await fetchCachedJson({
      url: resolvePlayerInput(nameOrUrl),
      schema: _Schema_players_json2,
      cache: this.cache,
      force: bypassCache,
      errorMessage: 'An error has occurred while fetching the player data from ddnet.org!'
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

    this.name = this.#rawData.player;
    this.url = playerWebsiteUrl(this.name);

    this.globalLeaderboard = new GlobalLeaderboard({
      completionist:
        this.#rawData.points.rank === null ?
          null
        : {
            placement: this.#rawData.points.rank,
            points: this.#rawData.points.points
          },
      completionistLastMonth:
        'points' in this.#rawData.points_last_month ?
          {
            placement: this.#rawData.points_last_month.rank,
            points: this.#rawData.points_last_month.points
          }
        : null,
      completionistLastWeek:
        'points' in this.#rawData.points_last_week ?
          {
            placement: this.#rawData.points_last_week.rank,
            points: this.#rawData.points_last_week.points
          }
        : null,
      rank:
        'points' in this.#rawData.rank ?
          {
            placement: this.#rawData.rank.rank,
            points: this.#rawData.rank.points
          }
        : null,
      team:
        'points' in this.#rawData.team_rank ?
          {
            placement: this.#rawData.team_rank.rank,
            points: this.#rawData.team_rank.points
          }
        : null
    });

    this.totalCompletionistPoints = this.#rawData.points.total;
    this.favoriteServer = ServerRegion[this.#rawData.favorite_server.server as keyof typeof ServerRegion] ?? ServerRegion.UNK;

    this.finishes = {
      first: new Finish({
        mapName: this.#rawData.first_finish.map,
        players: [this.name],
        rank: {
          placement: -1,
          points: -1
        },
        region: ServerRegion.UNK,
        timeSeconds: this.#rawData.first_finish.time,
        timestamp: dePythonifyTime(this.#rawData.first_finish.timestamp)
      }),
      recent: this.#rawData.last_finishes.map(f => {
        const fin = new Finish({
          mapName: f.map,
          players: [this.name],
          rank: {
            placement: -1,
            points: -1
          },
          region: ServerRegion[f.country as keyof typeof ServerRegion] ?? ServerRegion.UNK,
          timeSeconds: f.time,
          timestamp: dePythonifyTime(f.timestamp)
        });

        return Object.assign(fin, { mapType: toServerType(f.type) });
      })
    };

    this.favoritePartners = this.#rawData.favorite_partners.map(
      p =>
        new Partner({
          name: p.name,
          finishCount: p.finishes
        })
    );

    const keys = Object.keys(ServerType).filter(k => k !== 'unknown');

    const servers: ServerStats[] = keys.map(k => {
      const serverType = ServerType[k as keyof typeof ServerType];
      const raw = this.#rawData.types[serverType];

      if (!raw) {
        return new ServerStats({
          name: serverType,
          leaderboard: new Leaderboard({ completionist: null, rank: null, team: null }),
          maps: [],
          totalCompletionistPoints: 0
        });
      }

      const leaderboard = new Leaderboard({
        completionist:
          'points' in raw.points ?
            {
              placement: raw.points.rank,
              points: raw.points.points
            }
          : null,
        rank:
          'points' in raw.rank ?
            {
              placement: raw.rank.rank,
              points: raw.rank.points
            }
          : null,
        team:
          'points' in raw.team_rank ?
            {
              placement: raw.team_rank.rank,
              points: raw.team_rank.points
            }
          : null
      });

      const maps = Object.keys(raw.maps).map(key => {
        const map = raw.maps[key];

        if (map.finishes === 0) {
          return new UncompletedMapStats({
            mapName: key,
            mapType: serverType,
            pointsReward: map.points
          });
        } else {
          // TS is dumb
          const casted = map as {
            points: number;
            rank: number;
            first_finish: number;
            time: number;
            finishes: number;
            total_finishes: number;
            team_rank?: number | undefined;
          };

          return new CompletedMapStats({
            bestTimeSeconds: casted.time,
            finishCount: casted.finishes,
            firstFinishTimestamp: dePythonifyTime(casted.first_finish),
            mapName: key,
            mapType: serverType,
            pointsReward: casted.points,
            rank: casted.rank,
            teamRank: casted.team_rank
          });
        }
      });

      const server = new ServerStats({
        name: serverType,
        leaderboard,
        maps,
        totalCompletionistPoints: raw.points.total
      });

      return server;
    });

    this.serverTypes = new Servers(servers);

    this.activity = this.#rawData.activity.map(a => new ActivityEntry({ date: a.date, hoursPlayed: a.hours_played }));

    this.hoursPlayedPast365days = this.#rawData.hours_played_past_365_days;

    this.allMapStats = Object.values(this.serverTypes).flatMap(server => server.maps);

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
        cache: Player.cache,
        force: true,
        errorMessage: 'An error has occurred while fetching the player data from ddnet.org!'
      });

      return this.populate(data);
    } catch (error) {
      throw new DDNetError(`Failed to refresh player ${this.name}`, error);
    }
  }

  /**
   * Returns the name and url of this player in markdown format.
   */
  public toString(): string {
    return `[${this.name}](${this.url})`;
  }

  /**
   * Returns an array of objects containing the names of all finished maps and a function to turn them into proper {@link Map} objects.
   */
  public async getAllFinishedMapNames(
    /**
     * Wether to bypass the cache.
     */
    force = false,
    /**
     * The region to pull ranks from in the `toMap` function from the returned value. Omit for global ranks.
     */
    rankSource?: ServerRegion | null
  ): Promise<{ name: string; toMap: () => Promise<Map> }[]> {
    const data = await fetchCachedJson({
      url: playerFinishedMapsUrl(this.name),
      schema: _Schema_players_json,
      cache: Player.cache,
      force,
      errorMessage: 'An error has occurred while fetching the player data from ddnet.org!'
    });

    return data.map(map => ({ name: map, toMap: async () => await Map.new(map, rankSource) }));
  }

  /**
   * Search for a player.
   */
  public static async search(
    /**
     * The value to search for.
     */
    value: string,
    /**
     * Wether to bypass the cache.
     */
    force = false
  ): Promise<{ name: string; points: number; toPlayer: () => Promise<Player> }[] | null> {
    const data = await fetchCachedJson({
      url: playerSearchUrl(value),
      schema: _Schema_players_query,
      cache: Player.cache,
      force,
      errorMessage: 'An error has occurred while fetching the player data from ddnet.org!'
    });

    if (data.length === 0) return null;

    return data.map(player => ({ name: player.name, points: player.points, toPlayer: async () => await Player.new(player.name) }));
  }
}
