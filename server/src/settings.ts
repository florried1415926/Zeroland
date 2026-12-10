// Teacher-adjustable game values (the admin page will edit these in Milestone 9).
// Values from the rules spec; nothing here is invented.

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
};
