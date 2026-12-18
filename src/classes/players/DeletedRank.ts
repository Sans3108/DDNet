import type { MapRequestOptions } from '../../options.js';
import { ServerRegion, timeString } from '../../util.js';
import { Map } from '../maps/Map.js';

/**
 * Data used to construct a {@link DeletedRank}.
 */
export interface DeletedRankData {
  mapName: string;
  timeSeconds: number;
  timestamp: number;
  region: ServerRegion;
  deletedAtTimestamp: number;
}

/**
 * Represents a finish that was removed from the rankings.
 *
 * @remarks
 * ddnet.org exposes these records in the `deleted_ranks` field of the player
 * JSON2 payload.
 */
export class DeletedRank {
  /**
   * The name of the map.
   */
  public mapName: string;

  /**
   * The finish time in seconds.
   */
  public timeSeconds: number;

  /**
   * The string formatted finish time.
   *
   * @example "03:23"
   */
  public timeString: string;

  /**
   * Timestamp of the original finish.
   */
  public timestamp: number;

  /**
   * The region of the original finish.
   */
  public region: ServerRegion;

  /**
   * Timestamp at which the rank was deleted.
   */
  public deletedAtTimestamp: number;

  /**
   * Construct a new {@link DeletedRank} instance.
   */
  constructor(data: DeletedRankData) {
    this.mapName = data.mapName;
    this.timeSeconds = data.timeSeconds;
    this.timeString = timeString(this.timeSeconds);
    this.timestamp = data.timestamp;
    this.region = data.region;
    this.deletedAtTimestamp = data.deletedAtTimestamp;
  }

  /**
   * Returns a new {@link Map} object from the {@link mapName} of this deleted rank.
   */
  public async toMap(options: MapRequestOptions = {}): Promise<Map> {
    return await Map.new(this.mapName, options);
  }

  /**
   * Returns the map name and finish time.
   *
   * @example "Kobra 4 | 03:23"
   */
  public toString(): string {
    return `${this.mapName} | ${this.timeString}`;
  }
}
