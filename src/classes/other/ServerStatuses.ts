import { _Schema_status, _ServerStatus } from '../../schemas/other/status.js';
import { STATUS_URL } from '../../internal/endpoints.js';
import { wrapError } from '../../internal/errors.js';
import { fetchValidatedJson } from '../../internal/http.js';
import { dePythonifyTime } from '../../util.js';
import { ServerStatus } from './ServerStatus.js';

/**
 * Represents DDNet server statuses.
 */
export class ServerStatuses {
  //#region Declarations

  /**
   * Raw server status data.
   */
  #rawData!: _ServerStatus; // Marked private with vanilla JS syntax for better logging.

  public servers!: ServerStatus[];

  public lastUpdatedTimestamp!: number;

  /**
   * Whether the upstream endpoint asks clients to reload the page.
   */
  public reload!: boolean;

  //#endregion

  /**
   * Create a new instance of {@link ServerStatuses} from API data.
   * Not intended to be used, use {@link ServerStatuses.new} instead.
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
   * Fetch, parse and construct a new {@link ServerStatuses} instance.
   *
   * @remarks
   * The status feed is live and intentionally uncached, so this factory takes
   * no request options.
   */
  public static async new(): Promise<ServerStatuses> {
    const data = await fetchValidatedJson({
      url: STATUS_URL,
      schema: _Schema_status,
      label: 'server status',
      errorMessage: 'Failed to fetch server statuses from ddnet.org.'
    });

    return new this(data);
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
    this.servers = rawData.servers.map(server => new ServerStatus(server));
    this.lastUpdatedTimestamp = dePythonifyTime(rawData.updated);
    this.reload = rawData.reload ?? false;

    return this;
  }

  /**
   * Refresh the server status data.
   */
  public async refresh(): Promise<this> {
    try {
      const data = await fetchValidatedJson({
        url: STATUS_URL,
        schema: _Schema_status,
        label: 'server status',
        errorMessage: 'Failed to fetch server statuses from ddnet.org.'
      });

      return this.populate(data);
    } catch (error) {
      throw wrapError(error, 'Failed to refresh server statuses');
    }
  }
}
