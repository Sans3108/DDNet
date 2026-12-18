import type { MapRequestOptions } from '../../options.js';
import { LatestFinishesFilters, Tile, getLatestFinishes, toTile } from '../../util.js';
import { Map } from '../maps/Map.js';
import { Mapper, parseMappers } from '../maps/Mapper.js';
import { ServerType, toServerType } from '../players/Servers.js';
import { Finish } from './Finish.js';

/**
 * Data used to construct a {@link Release}.
 */
export interface ReleaseData {
  type: string;
  name: string;
  website: string;
  thumbnail: string;
  web_preview: string;
  points: number;
  difficulty: number;
  mapper: string;
  releaseTimestamp: number;
  width: number;
  height: number;
  tiles: string[];
}

/**
 * Represents a map release.
 */
export class Release {
  /**
   * The name of this map.
   */
  public name: string;

  /**
   * The type of this map.
   */
  public type: ServerType;

  /**
   * The url of this map on ddnet.org
   */
  public url: string;

  /**
   * The direct url of this map's thumbnail image.
   */
  public thumbnailUrl: string;

  /**
   * The url to the interactive web preview of this map.
   */
  public webPreviewUrl: string;

  /**
   * Amount of points awarded for completing this map.
   */
  public points: number;

  /**
   * Star difficulty of this map.
   */
  public difficulty: number;

  /**
   * Authors of this map.
   */
  public mappers: Mapper[];

  /**
   * Release timestamp of this map.
   */
  public releasedTimestamp: number | null;

  /**
   * The width of this map.
   */
  public width: number;

  /**
   * The height of this map.
   */
  public height: number;

  /**
   * Array of tiles used in this map.
   */
  public tiles: Tile[];

  /**
   * Construct a new {@link Release} instance.
   */
  constructor(data: ReleaseData) {
    this.name = data.name;
    this.type = toServerType(data.type);
    this.url = data.website;
    this.thumbnailUrl = data.thumbnail;
    this.webPreviewUrl = data.web_preview;
    this.points = data.points;
    this.difficulty = data.difficulty;
    this.mappers = parseMappers(data.mapper);
    this.releasedTimestamp = isNaN(data.releaseTimestamp) ? null : data.releaseTimestamp;
    this.width = data.width;
    this.height = data.height;
    this.tiles = data.tiles.map(toTile);
  }

  /**
   * Returns a new {@link Map} object from the {@link name} of this release.
   */
  public async toMap(options: MapRequestOptions = {}): Promise<Map> {
    return await Map.new(this.name, options);
  }

  /**
   * Returns the name and url of this release in markdown format.
   */
  public toString(): string {
    return `[${this.name}](${this.url})`;
  }

  /**
   * Get latest finishes, filtered for this release.
   */
  public async getLatestFinishes(
    /**
     * Filtering options for latest finishes.
     */
    filters?: LatestFinishesFilters
  ): Promise<Finish[]> {
    return await Release.getLatestFinishes(this.name, filters);
  }

  /**
   * Get latest finishes, filtered for a specific release.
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
