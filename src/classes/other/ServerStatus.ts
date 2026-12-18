import { _ServerStatus } from '../../schemas/other/status.js';

/**
 * Represents a DDNet server's status.
 *
 * @see
 * https://github.com/ddnet/ddnet-scripts/blob/8e0909edbeb5d7a6446349dc66a3beb0f5ddccc7/servers/serverstatus-client.py
 */
export class ServerStatus {
  public name: string;

  public domain: string;

  public host: string;

  public location: string;

  public online4: boolean;

  public online6: boolean;

  public uptime: string | null;

  public load: number | null;

  /**
   * CPU usage percentage.
   */
  public cpu: number | null;

  /**
   * Network receive rate in bytes per second.
   */
  public networkRxBytesPerSecond: number | null;

  /**
   * Network transmit rate in bytes per second.
   */
  public networkTxBytesPerSecond: number | null;

  /**
   * Received packets per second.
   */
  public packetsRxPerSecond: number | null;

  /**
   * Transmitted packets per second.
   */
  public packetsTxPerSecond: number | null;

  /**
   * Total memory in kilobytes (kB).
   */
  public memoryTotalKb: number | null;

  /**
   * Used memory in kilobytes (kB).
   */
  public memoryUsedKb: number | null;

  /**
   * Total swap in kilobytes (kB).
   */
  public swapTotalKb: number | null;

  /**
   * Used swap in kilobytes (kB).
   */
  public swapUsedKb: number | null;

  /**
   * Total disk space in megabytes (MB).
   */
  public hddTotalMb: number | null;

  /**
   * Used disk space in megabytes (MB).
   */
  public hddUsedMb: number | null;

  /**
   * Construct a new {@link ServerStatus} instance.
   */
  constructor(data: _ServerStatus['servers'][number]) {
    this.name = data.name;
    this.domain = data.type;
    this.host = data.host;
    this.location = data.location;
    this.online4 = data.online4;
    this.online6 = data.online6;
    this.uptime = data.uptime === undefined ? null : String(data.uptime);
    this.load = data.load ?? null;
    this.cpu = data.cpu ?? null;
    this.networkRxBytesPerSecond = data.network_rx ?? null;
    this.networkTxBytesPerSecond = data.network_tx ?? null;
    this.packetsRxPerSecond = data.packets_rx ?? null;
    this.packetsTxPerSecond = data.packets_tx ?? null;
    this.memoryTotalKb = data.memory_total ?? null;
    this.memoryUsedKb = data.memory_used ?? null;
    this.swapTotalKb = data.swap_total ?? null;
    this.swapUsedKb = data.swap_used ?? null;
    this.hddTotalMb = data.hdd_total ?? null;
    this.hddUsedMb = data.hdd_used ?? null;
  }
}
