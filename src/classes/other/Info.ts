import { _Info, _Schema_info } from '../../schemas/other/info.js';
import { INFO_URL } from '../../internal/endpoints.js';
import { wrapError } from '../../internal/errors.js';
import { fetchCachedJson } from '../../internal/http.js';
import type { RequestOptions } from '../../options.js';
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
   * Game news, or `null` when the endpoint omitted it.
   */
  public news!: string | null;

  /**
   * Maps directory, or `null` when the endpoint omitted it.
   */
  public mapDownloadUrl!: string | null;

  /**
   * Latest game version, or `null` when the endpoint omitted it.
   */
  public version!: string | null;

  /**
   * Other parsed data.
   *
   * @remarks
   * I think this is mostly used in the client. Still I parsed the data and added it here.
   */
  public other!: {
    location: string | null;
    stunServersIpv6: string[];
    stunServersIpv4: string[];
    warnPngliteIncompatibleImages: boolean;
  };

  //#endregion

  /**
   * Create a new instance of {@link Info} from API data.
   * Not intended to be used, use {@link Info.new} instead.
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
     * Request options.
     */
    options: RequestOptions = {}
  ): Promise<Info> {
    const data = await fetchCachedJson({
      url: INFO_URL,
      schema: _Schema_info,
      label: 'info',
      cache: this.cache,
      force: options.force,
      errorMessage: 'Failed to fetch server info from ddnet.org.'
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

    this.communities = rawData.communities.map(
      community =>
        new Community({
          ...community,
          icon: {
            ...community.icon,
            servers: community.id === 'ddnet' ? rawData.servers : community.icon.servers
          }
        })
    );
    this.communityIconsDownloadUrl = rawData['community-icons-download-url'];
    this.news = rawData.news ?? null;
    this.mapDownloadUrl = rawData['map-download-url'] ?? null;
    this.version = rawData.version ?? null;
    this.other = {
      location: rawData.location ?? null,
      stunServersIpv6: rawData['stun-servers-ipv6'],
      stunServersIpv4: rawData['stun-servers-ipv4'],
      warnPngliteIncompatibleImages: rawData['warn-pnglite-incompatible-images']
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
        label: 'info',
        cache: Info.cache,
        force: true,
        errorMessage: 'Failed to fetch server info from ddnet.org.'
      });

      return this.populate(data);
    } catch (error) {
      throw wrapError(error, 'Failed to refresh server info');
    }
  }

  /**
   * Get all server addresses from all communities.
   */
  public getAllServerAddresses(): string[] {
    return this.communities.flatMap(community => community.getAllServerAddresses());
  }
}
