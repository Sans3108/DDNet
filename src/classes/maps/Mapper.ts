import { _Schema_maps_qmapper } from '../../schemas/maps/qmapper.js';
import { mapperSearchUrl, mapperWebsiteUrl, playerWebsiteUrl } from '../../internal/endpoints.js';
import { fetchCachedJson } from '../../internal/http.js';
import { CacheManager } from '../other/CacheManager.js';
import { Release } from '../other/Release.js';
import { Releases } from '../other/Releases.js';
import { Player } from '../players/Player.js';
import { ServerType } from '../players/Servers.js';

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

    const maps = releases.maps.filter(r => r.mappers.map(a => a.name).includes(this.name));

    if (type) {
      return maps.filter(m => m.type === type);
    }

    return maps;
  }

  /**
   * Returns a new {@link Player} object from this author.
   */
  public async toPlayer(): Promise<Player> {
    return await Player.new(this.name);
  }

  /**
   * Returns the name and mapShowcaseUrl of this Author in markdown format.
   */
  public toString(): string {
    return `[${this.name}](${this.mapShowcaseUrl})`;
  }

  /**
   * Search for a mapper.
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
  ): Promise<{ name: string; mapCount: number; toPlayer: () => Promise<Player>; toMapper: () => Mapper }[] | null> {
    const parsed = await fetchCachedJson({
      url: mapperSearchUrl(value),
      schema: _Schema_maps_qmapper,
      cache: this.cache,
      force,
      errorMessage: 'An error has occurred while fetching the response from ddnet.org!'
    });

    if (parsed.length === 0) return null;

    return parsed.map(mapper => ({
      name: mapper.mapper,
      mapCount: mapper.num_maps,
      toPlayer: async () => await Player.new(mapper.mapper),
      toMapper: () => new Mapper({ name: mapper.mapper })
    }));
  }
}
