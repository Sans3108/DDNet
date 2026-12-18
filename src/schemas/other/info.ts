// https://info.ddnet.org/info

import { z } from 'zod';

/**
 * The zod schema for community server locations.
 */
export const _Schema_info_servers = z.object({
  name: z.string(),
  flagId: z.number(),
  servers: z.record(z.string(), z.array(z.string()))
});

/**
 * Servers Info data type, inferred from {@link _Schema_info_servers}
 */
export type _Info_Servers = z.infer<typeof _Schema_info_servers>;

/**
 * The zod schema for info data.
 *
 * @see
 * [info.py](https://github.com/ddnet/ddnet-scripts/blob/be9ac08514ebb183c835f501d7c4bc0b8e23c61c/servers/scripts/info.py)
 */
export const _Schema_info = z.object({
  'servers': z.array(_Schema_info_servers).optional().default([]),
  'communities': z
    .array(
      z.object({
        id: z.string(),
        name: z.string(),
        has_finishes: z.boolean(),
        icon: z.object({
          sha256: z.string(),
          url: z.string(),
          servers: z.optional(z.array(_Schema_info_servers))
        }),
        contact_urls: z.array(z.string()).optional().default([])
      })
    )
    .optional()
    .default([]),
  'community-icons-download-url': z.string(),
  'news': z.string().optional(),
  'map-download-url': z.string().optional(),
  'location': z.string().optional(),
  'version': z.string().optional(),
  'stun-servers-ipv6': z.array(z.string()).optional().default([]),
  'stun-servers-ipv4': z.array(z.string()).optional().default([]),
  'warn-pnglite-incompatible-images': z.boolean().optional().default(false)
});

/**
 * Info data type, inferred from {@link _Schema_info}
 */
export type _Info = z.infer<typeof _Schema_info>;
