// This browser remembers the student's own review links, so they can come back to them from the start screen.
// Results are kept on the server for 30 days, so older links are dropped here too.

export interface SavedReview {
  token: string;
  name: string;
  themeName: string;
  code: string;
  savedAt: number;
}

const KEY = "zeroland-reviews";
const KEEP_MS = 30 * 24 * 60 * 60 * 1000;

export function savedReviews(): SavedReview[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? "[]") as SavedReview[];
    const now = Date.now();
    return list.filter((r) => r && typeof r.token === "string" && now - r.savedAt < KEEP_MS);
  } catch {
    return [];
  }
}

export function rememberReview(r: SavedReview) {
  try {
    const list = [r, ...savedReviews().filter((x) => x.token !== r.token)].slice(0, 20);
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // Storage blocked: the link still works from the results screen.
  }
}

export const reviewUrl = (token: string) => `/review/${token}`;
