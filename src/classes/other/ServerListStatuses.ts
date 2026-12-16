import { _Schema_status, _ServerStatus } from '../../schemas/other/status.js';
import { STATUS_URL } from '../../internal/endpoints.js';
import { fetchJson } from '../../internal/http.js';
import { DDNetError, dePythonifyTime } from '../../util.js';
import { ServerStatus } from './ServerStatus.js';

/**
 * Represents DDNet server statuses.
 */
export class ServerListStatuses {
  //#region Declarations

  /**
   * Raw releases data.
   */
  #rawData!: _ServerStatus; // Marked private with vanilla JS syntax for better logging.

  public servers!: ServerStatus[];

  public lastUpdatedTimestamp!: number;

  //#endregion

  /**
   * Create a new instance of {@link ServerListStatuses} from API data.
   * Not intended to be used, use {@link new ServerListStatuses.new} instead.
   */
  private constructor(
    /**
     * The raw data for this.
     */
    rawData: _ServerStatus
  ) {
    this.populate(rawData);
  }

  /**
   * Fetch, parse and construct a new {@link ServerListStatuses} instance.
   */
  public static async new(): Promise<ServerListStatuses> {
    const data = await fetchJson(STATUS_URL, { errorMessage: 'An error has occurred while fetching the response from ddnet.org!' });
    const parsed = _Schema_status.safeParse(data);

    if (!parsed.success) throw new DDNetError('Failed to parse received data.', parsed.error);

    return new this(parsed.data);
  }

  /**
   * Populate the object with the raw server status data.
   */
  private populate(
    /**
     * The raw server status data.
     */
    rawData: _ServerStatus
  ): this {
    this.#rawData = rawData;

    this.servers = this.#rawData.servers.map(srv => new ServerStatus(srv));

    this.lastUpdatedTimestamp = dePythonifyTime(parseInt(this.#rawData.updated));

    return this;
  }

  /**
   * Refresh the server status data.
   */
  public async refresh(): Promise<this> {
    try {
      const data = await fetchJson(STATUS_URL, { errorMessage: 'An error has occurred while fetching the response from ddnet.org!' });
      const parsed = _Schema_status.safeParse(data);

      if (!parsed.success) throw new DDNetError('Failed to parse received data.', parsed.error);

      return this.populate(parsed.data);
    } catch (error) {
      throw new DDNetError('Failed to refresh server statuses', error);
    }
  }
}
