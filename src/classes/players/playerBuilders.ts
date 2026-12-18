import { DDNetError, ServerRegion, dePythonifyTime, toServerRegion } from '../../util.js';
import type { _PlayersJson2 } from '../../schemas/players/json2.js';
import { Finish } from '../other/Finish.js';
import { ActivityEntry } from './ActivityEntry.js';
import { DeletedRank } from './DeletedRank.js';
import { GlobalLeaderboard } from './GlobalLeaderboard.js';
import { Leaderboard } from './Leaderboard.js';
import { CompletedMapStats, UncompletedMapStats } from './MapStats.js';
import { Partner } from './Partner.js';
import { Rank } from './Rank.js';
import { ServerStats } from './ServerStats.js';
import { ServerType, Servers, toServerType } from './Servers.js';

type PersonalRank = { rank: number; points: number } | { rank: null };

/**
 * Converts a raw personal leaderboard result into a {@link Rank}, or `null` when unranked.
 */
export function rankFromRaw(raw: PersonalRank): Rank | null {
  if (raw.rank === null || !('points' in raw)) return null;
  return { placement: raw.rank, points: raw.points };
}

/**
 * Builds the global leaderboard from raw player data.
 */
export function buildGlobalLeaderboard(raw: _PlayersJson2): GlobalLeaderboard {
  return new GlobalLeaderboard({
    completionist: rankFromRaw(raw.points),
    completionistLastYear: rankFromRaw(raw.points_last_year),
    completionistLastMonth: rankFromRaw(raw.points_last_month),
    completionistLastWeek: rankFromRaw(raw.points_last_week),
    team: rankFromRaw(raw.team_rank),
    rank: rankFromRaw(raw.rank)
  });
}

/**
 * Builds the first-finish entry for a player.
 */
export function buildFirstFinish(raw: _PlayersJson2['first_finish'], playerName: string): Finish {
  return new Finish({
    mapName: raw.map,
    players: [playerName],
    rank: null,
    region: ServerRegion.UNK,
    timeSeconds: raw.time,
    timestamp: dePythonifyTime(raw.timestamp)
  });
}

/**
 * Builds a recent finish entry for a player.
 */
export function buildRecentFinish(raw: _PlayersJson2['last_finishes'][number], playerName: string): Finish {
  return new Finish({
    mapName: raw.map,
    players: [playerName],
    rank: null,
    region: toServerRegion(raw.country),
    timeSeconds: raw.time,
    timestamp: dePythonifyTime(raw.timestamp),
    mapType: toServerType(raw.type ?? '')
  });
}

/**
 * Builds the finish summary for a player.
 */
export function buildPlayerFinishes(raw: _PlayersJson2, playerName: string): { first: Finish; recent: Finish[] } {
  return {
    first: buildFirstFinish(raw.first_finish, playerName),
    recent: raw.last_finishes.map(finish => buildRecentFinish(finish, playerName))
  };
}

/**
 * Builds deleted-rank records for a player.
 */
export function buildDeletedRanks(raw: _PlayersJson2['deleted_ranks']): DeletedRank[] {
  return raw.map(
    rank =>
      new DeletedRank({
        mapName: rank.map,
        timeSeconds: rank.time,
        timestamp: dePythonifyTime(rank.timestamp),
        region: toServerRegion(rank.country),
        deletedAtTimestamp: dePythonifyTime(rank.deleted_at)
      })
  );
}

/**
 * Builds favorite partner entries for a player.
 */
export function buildFavoritePartners(raw: _PlayersJson2['favorite_partners']): Partner[] {
  return raw.map(
    partner =>
      new Partner({
        name: partner.name,
        finishCount: partner.finishes
      })
  );
}

/**
 * Builds the per-map stats for one server type.
 */
export function buildMapStats(rawMaps: _PlayersJson2['types'][string]['maps'], serverType: ServerType): (CompletedMapStats | UncompletedMapStats)[] {
  return Object.entries(rawMaps).map(([mapName, map]) => {
    if (!('rank' in map)) {
      return new UncompletedMapStats({
        mapName,
        mapType: serverType,
        pointsReward: map.points
      });
    }

    return new CompletedMapStats({
      bestTimeSeconds: map.time,
      finishCount: map.finishes,
      firstFinishTimestamp: dePythonifyTime(map.first_finish),
      mapName,
      mapType: serverType,
      pointsReward: map.points,
      rank: map.rank,
      teamRank: map.team_rank
    });
  });
}

/**
 * Builds server type stats from raw player data.
 */
export function buildServers(rawTypes: _PlayersJson2['types']): Servers {
  const serverTypes = Object.values(ServerType).filter(type => type !== ServerType.unknown);
  const emptyLeaderboard = () => new Leaderboard({ completionist: null, rank: null, team: null });

  const servers = serverTypes.map(serverType => {
    const raw = rawTypes[serverType];
    if (!raw) {
      return new ServerStats({
        name: serverType,
        leaderboard: emptyLeaderboard(),
        maps: [],
        totalCompletionistPoints: 0
      });
    }

    return new ServerStats({
      name: serverType,
      leaderboard: new Leaderboard({
        completionist: rankFromRaw(raw.points),
        rank: rankFromRaw(raw.rank),
        team: rankFromRaw(raw.team_rank)
      }),
      maps: buildMapStats(raw.maps, serverType),
      totalCompletionistPoints: raw.points.total
    });
  });

  try {
    return new Servers(servers);
  } catch (error) {
    throw new DDNetError('Received incomplete server type data from ddnet.org.', {
      code: 'SCHEMA',
      cause: error
    });
  }
}

/**
 * Builds activity entries from raw player data.
 */
export function buildActivity(raw: _PlayersJson2['activity']): ActivityEntry[] {
  return raw.map(activity => new ActivityEntry({ date: activity.date, hoursPlayed: activity.hours_played }));
}
