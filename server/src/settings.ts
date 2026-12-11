// Teacher-adjustable game values (the admin page will edit these in Milestone 9).
// Values from the rules spec; nothing here is invented.
//
// Times are measured from the START of the match (time played). The clock students see
// counts down, so a checkpoint at 120 s played shows on their clock as 5:00 left.

export interface GameSettings {
  startingLiving: number;
  matchSeconds: number;
  /** Points for the fundamental, medium and hard question at each kind of location. */
  points: {
    supply: [number, number, number]; // food and water, added to living points
    shelter: [number, number, number]; // added to living points
    treasure: [number, number, number]; // added to treasure points
  };
  /** Supplies gained for each correct food or water question. */
  suppliesPerQuestion: number;
  /** Seconds played at which each player uses 1 supply, or loses `supplyPenalty` living points without one. */
  checkpointSeconds: number[];
  supplyPenalty: number;
  /** Seconds played at which a player who never found shelter loses `shelterPenalty` living points. */
  shelterCheckSeconds: number;
  shelterPenalty: number;
}

export const DEFAULT_SETTINGS: GameSettings = {
  startingLiving: 10,
  matchSeconds: 7 * 60,
  points: {
    supply: [0, 4, 5],
    shelter: [0, 4, 5],
    treasure: [4, 5, 6],
  },
  suppliesPerQuestion: 1,
  checkpointSeconds: [2 * 60, 4 * 60, 6 * 60], // clock shows 5:00, 3:00, 1:00
  supplyPenalty: 3,
  shelterCheckSeconds: 6 * 60, // clock shows 1:00
  shelterPenalty: 3,
};
