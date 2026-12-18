import { Leaderboard } from './Leaderboard.js';
import { Rank } from './Rank.js';

/**
 * Data used to construct a {@link GlobalLeaderboard}.
 */
export interface GlobalLeaderboardData {
  completionist: Rank | null;
  completionistLastYear: Rank | null;
  completionistLastMonth: Rank | null;
  completionistLastWeek: Rank | null;
  team: Rank | null;
  rank: Rank | null;
}

/**
 * Represents global leaderboard stats.
 */
export class GlobalLeaderboard extends Leaderboard {
  /**
   * Player rank for last year.
   */
  public completionistLastYear: Rank | null;

  /**
   * Player rank for last month.
   */
  public completionistLastMonth: Rank | null;

  /**
   * Player rank for last week.
   */
  public completionistLastWeek: Rank | null;

  /**
   * Construct a new {@link GlobalLeaderboard} instance.
   */
  constructor(data: GlobalLeaderboardData) {
    super(data);

    this.completionistLastYear = data.completionistLastYear;
    this.completionistLastMonth = data.completionistLastMonth;
    this.completionistLastWeek = data.completionistLastWeek;
  }
}
