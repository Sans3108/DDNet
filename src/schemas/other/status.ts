import { z } from 'zod';

/**
 * The zod schema for server status data.
 *
 * @see
 * https://ddnet.org/status/json/stats.json
 */
export const _Schema_status = z.object({
  servers: z.array(
    z.object({
      name: z.string(),
      type: z.string(),
      host: z.string(),
      location: z.string(),
      online4: z.boolean(),
      online6: z.boolean(),
      uptime: z.union([z.string(), z.number()]).optional(),
      load: z.number().optional(),
      network_rx: z.number().optional(),
      network_tx: z.number().optional(),
      packets_rx: z.number().optional(),
      packets_tx: z.number().optional(),
      cpu: z.number().optional(),
      memory_total: z.number().optional(),
      memory_used: z.number().optional(),
      swap_total: z.number().optional(),
      swap_used: z.number().optional(),
      hdd_total: z.number().optional(),
      hdd_used: z.number().optional()
    })
  ),
  updated: z.union([z.number(), z.string().regex(/^-?\d+(?:\.\d+)?$/)]).transform(value => Number(value)),
  reload: z.boolean().optional()
});

/**
 * Server status data type, inferred from {@link _Schema_status}
 */
export type _ServerStatus = z.infer<typeof _Schema_status>;
