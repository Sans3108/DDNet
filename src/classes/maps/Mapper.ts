import { _Schema_maps_qmapper } from '../../schemas/maps/qmapper.js';
import { mapperSearchUrl, mapperWebsiteUrl, playerWebsiteUrl } from '../../internal/endpoints.js';
import { fetchCachedJson } from '../../internal/http.js';
import type { RequestOptions } from '../../options.js';
import { splitMappers } from '../../util.js';
import { CacheManager } from '../other/CacheManager.js';
import { Release } from '../other/Release.js';
import { Releases } from '../other/Releases.js';
import { Player } from '../players/Player.js';
import { ServerType } from '../players/Servers.js';

/**
 * A mapper returned by {@link Mapper.search}.
 */
export interface MapperSearchResult {
  name: string;
  mapCount: number;
  toPlayer: (options?: RequestOptions) => Promise<Player>;
  toMapper: () => Mapper;
}

/**
 * Splits a raw ddnet.org mapper string into {@link Mapper} objects.
 */
export function parseMappers(mapperNames: string): Mapper[] {
  return splitMappers(mapperNames).map(name => new Mapper({ name }));
}

/**
 * Represents a map author/mapper.
 */
export class Mapper {
  /**
   * Mapper query responses cache. (2h default TTL)
   */
  private static cache = new CacheManager<object>('qmapper-cache', 2 * 60 * 60 * 1000);

  /**
   * Sets the TTL (Time-To-Live) for objects in cache.
   */
  public static setTTL = this.cache.setTTL;

  /**
   * Clears the {@link Mapper.cache}.
   */
  public static clearCache = this.cache.clearCache;

  /**
   * The name of this author.
   */
  public name: string;

  /**
   * The ddnet.org url to this author's map showcase page.
   */
  public mapShowcaseUrl: string;

  /**
   * The ddnet.org url to this author's player page.
   */
  public playerUrl: string;

  /**
   * Construct a new {@link Mapper} instance.
   */
  constructor(data: { name: string }) {
    this.name = data.name;
    this.mapShowcaseUrl = mapperWebsiteUrl(this.name);
    this.playerUrl = playerWebsiteUrl(this.name);
  }

  /**
   * Returns an array of releases by this author.
   */
  public async getMaps(
    /**
     * If provided, the method will only return releases of this type.
     */
    type?: ServerType
  ): Promise<Release[]> {
    const releases = await Releases.new();
    const maps = releases.maps.filter(r => r.mappers.some(mapper => mapper.name === this.name));

    return type ? maps.filter(map => map.type === type) : maps;
  }

  /**
   * Returns a new {@link Player} object from this author.
   */
  public async toPlayer(options?: RequestOptions): Promise<Player> {
    return await Player.new(this.name, options);
  }

  /**
   * Returns the name and mapShowcaseUrl of this Author in markdown format.
   */
  public toString(): string {
    return `[${this.name}](${this.mapShowcaseUrl})`;
  }

  /**
   * Search for a mapper.
   *
   * @returns Matching mappers, or an empty array when none match.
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
  ): Promise<MapperSearchResult[]> {
    if (value.length === 0) return [];

    const parsed = await fetchCachedJson({
      url: mapperSearchUrl(value),
      schema: _Schema_maps_qmapper,
      label: 'mapper search',
      cache: this.cache,
      force: options.force,
      errorMessage: 'Failed to search mappers on ddnet.org.'
    });

    return parsed.map(mapper => ({
      name: mapper.mapper,
      mapCount: mapper.num_maps,
      toPlayer: async (callOptions?: RequestOptions) => await Player.new(mapper.mapper, callOptions),
      toMapper: () => new Mapper({ name: mapper.mapper })
    }));
  }
}
