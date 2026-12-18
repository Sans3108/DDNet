import type { _MapsJson } from '../../schemas/maps/json.js';
import { Tile, dePythonifyTime, toServerRegion, toTile } from '../../util.js';
import { Finish } from '../other/Finish.js';
import { ServerType } from '../players/Servers.js';
import { MaxFinish } from './MaxFinish.js';

/**
 * Builds the top team finishes for a map.
 */
export function buildMapTeamFinishes(raw: _MapsJson, mapName: string, points: number, mapType: ServerType): Finish[] {
  return raw.team_ranks.map(
    rank =>
      new Finish({
        region: toServerRegion(rank.country),
        mapName,
        mapType,
        players: rank.players,
        rank: {
          placement: rank.rank,
          points
        },
        timeSeconds: rank.time,
        timestamp: dePythonifyTime(rank.timestamp)
      })
  );
}

/**
 * Builds the top solo finishes for a map.
 */
export function buildMapFinishes(raw: _MapsJson, mapName: string, points: number, mapType: ServerType): Finish[] {
  return raw.ranks.map(
    rank =>
      new Finish({
        region: toServerRegion(rank.country),
        mapName,
        mapType,
        players: [rank.player],
        rank: {
          placement: rank.rank,
          points
        },
        timeSeconds: rank.time,
        timestamp: dePythonifyTime(rank.timestamp)
      })
  );
}

/**
 * Builds the top finish-count entries for a map.
 */
export function buildMaxFinishes(raw: _MapsJson): MaxFinish[] {
  return raw.max_finishes.map(
    maxFinish =>
      new MaxFinish({
        maxTimestamp: dePythonifyTime(maxFinish.max_timestamp),
        minTimestamp: dePythonifyTime(maxFinish.min_timestamp),
        count: maxFinish.num,
        player: maxFinish.player,
        rank: maxFinish.rank,
        time: maxFinish.time
      })
  );
}

/**
 * Converts raw tile names into known {@link Tile} values.
 */
export function buildMapTiles(rawTiles: string[]): Tile[] {
  return rawTiles.map(toTile);
}
