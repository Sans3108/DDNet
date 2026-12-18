// ddnet.org/players/?json2=

import { z } from 'zod';

const rankedResultSchema = z.object({
  rank: z.number(),
  points: z.number()
});

const unrankedResultSchema = z.object({
  rank: z.null()
});

const personalRankSchema = z.union([rankedResultSchema, unrankedResultSchema]);

const totalRankedResultSchema = rankedResultSchema.extend({
  total: z.number()
});

const totalUnrankedResultSchema = unrankedResultSchema.extend({
  total: z.number()
});

const personalPointsSchema = z.union([totalRankedResultSchema, totalUnrankedResultSchema]);

const mapStatsSchema = z.union([
  z.object({
    points: z.number(),
    total_finishes: z.number(),
    finishes: z.literal(0)
  }),
  z.object({
    points: z.number(),
    total_finishes: z.number(),
    finishes: z.number(),
    team_rank: z.number().optional(),
    rank: z.number(),
    time: z.number(),
    first_finish: z.number()
  })
]);

const serverTypeStatsSchema = z.object({
  points: personalPointsSchema,
  team_rank: personalRankSchema,
  rank: personalRankSchema,
  maps: z.record(z.string(), mapStatsSchema)
});

/**
 * The zod schema for player data.
 *
 * @see
 * [players.py](https://github.com/ddnet/ddnet-scripts/blob/master/servers/scripts/players.py)
 */
export const _Schema_players_json2 = z.object({
  player: z.string(),
  points: personalPointsSchema,
  team_rank: personalRankSchema,
  rank: personalRankSchema,
  points_last_year: personalRankSchema.optional().default({ rank: null }),
  points_last_month: personalRankSchema,
  points_last_week: personalRankSchema,
  favorite_server: z.object({
    server: z.string()
  }),
  first_finish: z.object({
    timestamp: z.number(),
    map: z.string(),
    time: z.number()
  }),
  last_finishes: z.array(
    z.object({
      timestamp: z.number(),
      map: z.string(),
      time: z.number(),
      country: z.string(),
      type: z.string().nullable().optional()
    })
  ),
  favorite_partners: z.array(
    z.object({
      name: z.string(),
      finishes: z.number()
    })
  ),
  types: z.record(z.string(), serverTypeStatsSchema),
  deleted_ranks: z
    .array(
      z.object({
        map: z.string(),
        time: z.number(),
        timestamp: z.number(),
        country: z.string(),
        deleted_at: z.number()
      })
    )
    .optional()
    .default([]),
  activity: z.array(
    z.object({
      date: z.string(),
      hours_played: z.number()
    })
  ),
  hours_played_past_365_days: z.number()
});

/**
 * Raw player data type, inferred from {@link _Schema_players_json2}
 */
export type _PlayersJson2 = z.infer<typeof _Schema_players_json2>;
