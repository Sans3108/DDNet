import type { MapRequestOptions } from '../../options.js';
import { ServerRegion, formatStringList, timeString } from '../../util.js';
import { Map } from '../maps/Map.js';
import { Player } from '../players/Player.js';
import type { ServerType } from '../players/Servers.js';
import { Rank } from '../players/Rank.js';

/**
 * Data used to construct a {@link Finish}.
 */
export interface FinishData {
  timestamp: number;
  mapName: string;
  timeSeconds: number;
  rank: Rank | null;
  region: ServerRegion;
  players: string[];
  visibleName?: string | null;
  mapType?: ServerType | null;
}

/**
 * Represents a finish.
 */
export class Finish {
  /**
   * The timestamp of this finish.
   */
  public timestamp: number;

  /**
   * The name of the finished map.
   */
  public mapName: string;

  /**
   * The time of this finish in seconds.
   */
  public timeSeconds: number;

  /**
   * The string formatted time of this finish.
   *
   * @example "03:23"
   */
  public timeString: string;

  /**
   * The rank obtained, or `null` when the source endpoint does not include rank data.
   */
  public rank: Rank | null;

  /**
   * The region of this finish.
   */
  public region: ServerRegion;

  /**
   * The finish player(s).
   */
  public players: { name: string; toPlayer: () => Promise<Player> }[];

  /**
   * Display name reported by feed endpoints (e.g. latest finishes), when available.
   */
  public visibleName: string | null;

  /**
   * The server type of the finished map, when known.
   */
  public mapType: ServerType | null;

  /**
   * Construct a new {@link Finish} instance.
   */
  constructor(data: FinishData) {
    this.timestamp = data.timestamp;
    this.mapName = data.mapName;
    this.timeSeconds = data.timeSeconds;
    this.timeString = timeString(this.timeSeconds);
    this.rank = data.rank;
    this.region = data.region;
    this.players = data.players.map(p => ({
      name: p,
      toPlayer: async () => await Player.new(p)
    }));
    this.visibleName = data.visibleName ?? null;
    this.mapType = data.mapType ?? null;
  }

  /**
   * Returns a new {@link Map} object from the {@link mapName} of this finish.
   */
  public async toMap(options: MapRequestOptions = {}): Promise<Map> {
    return await Map.new(this.mapName, options);
  }

  /**
   * Returns the names of the players and their finish time.
   *
   * @example "Sans3108 | 03:23"
   */
  public toString(): string {
    return `${formatStringList(this.players.map(p => p.name))} | ${this.timeString}`;
  }
}
