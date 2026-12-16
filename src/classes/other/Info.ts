import { _Info, _Schema_info } from '../../schemas/other/info.js';
import { INFO_URL } from '../../internal/endpoints.js';
import { fetchCachedJson } from '../../internal/http.js';
import { DDNetError } from '../../util.js';
import { CacheManager } from './CacheManager.js';
import { Community } from './Community.js';

/**
 * Represents servers info.
 */
export class Info {
  //#region Cache

  /**
   * Info responses cache. (12h default TTL)
   */
  private static cache = new CacheManager<object>('info-cache', 12 * 60 * 60 * 1000); // 12h ttl

  /**
   * Sets the TTL (Time-To-Live) for objects in cache.
   */
  public static setTTL = this.cache.setTTL;

  /**
   * Clears the {@link Info.cache}.
   */
  public static clearCache = this.cache.clearCache;

  //#endregion

  //#region Declarations

  /**
   * Raw info data.
   */
  #rawData!: _Info; // Marked private with vanilla JS syntax for better logging.

  /**
   * List of major communities.
   */
  public communities!: Community[];

  /**
   * Community icons directory.
   */
  public communityIconsDownloadUrl!: string;

  /**
   * Game news.
   */
  public news!: string;

  /**
   * Maps directory.
   */
  public mapDownloadUrl!: string;

  /**
   * Latest game version.
   */
  public version!: string;

  /**
   * Other parsed data.
   *
   * @remarks
   * I think this is mostly used in the client. Still I parsed the data and added it here.
   */
  public other!: {
    location: string;
    stunServersIpv6: string[];
    stunServersIpv4: string[];
    warnPngliteIncompatibleImages: boolean;
  };

  //#endregion

  /**
   * Create a new instance of {@link Info} from API data.
   * Not intended to be used, use {@link new Info.new} instead.
   */
  private constructor(
    /**
     * The raw info data.
     */
    rawData: _Info
  ) {
    this.populate(rawData);
  }

  /**
   * Fetch, parse and construct a new {@link Info} instance.
   */
  public static async new(
    /**
     * Wether to bypass the info data cache.
     */
    bypassCache = false
  ): Promise<Info> {
    const data = await fetchCachedJson({
      url: INFO_URL,
      schema: _Schema_info,
      cache: this.cache,
      force: bypassCache,
      errorMessage: 'An error has occurred while fetching the information from ddnet.org!'
    });

    return new this(data);
  }

  /**
   * Populate the object with the raw info data.
   */
  private populate(
    /**
     * The raw info data.
     */
    rawData: _Info
  ): this {
    this.#rawData = rawData;

    this.communities = this.#rawData.communities.map(c => {
      return new Community({
        ...c,
        icon: {
          ...c.icon,
          servers: c.id === 'ddnet' ? this.#rawData.servers : c.icon.servers
        }
      });
    });

    this.communityIconsDownloadUrl = this.#rawData['community-icons-download-url'];

    this.news = this.#rawData.news;

    this.mapDownloadUrl = this.#rawData['map-download-url'];

    this.version = this.#rawData.version;

    this.other = {
      location: this.#rawData.location,
      stunServersIpv6: this.#rawData['stun-servers-ipv6'],
      stunServersIpv4: this.#rawData['stun-servers-ipv4'],
      warnPngliteIncompatibleImages: this.#rawData['warn-pnglite-incompatible-images']
    };

    return this;
  }

  /**
   * Refresh the info data.
   */
  public async refresh(): Promise<this> {
    try {
      const data = await fetchCachedJson({
        url: INFO_URL,
        schema: _Schema_info,
        cache: Info.cache,
        force: true,
        errorMessage: 'An error has occurred while fetching the information from ddnet.org!'
      });

      return this.populate(data);
    } catch (error) {
      throw new DDNetError('Failed to refresh info', error);
    }
  }

  /**
   * Get all server addresses from all communities.
   */
  public getAllServerAddresses(): string[] {
    return this.communities.flatMap(c => c.getAllServerAddresses());
  }
}
