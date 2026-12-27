// Server only: the client receives the season from API responses.
const ROLLOVER_MONTH = 9; // October (0-based): registration for the next season is open

// FRC_SEASON pins the season. Otherwise it is the current year, moving to the
// next year from October on.
export function getSeason(now: Date = new Date(), override = process.env.FRC_SEASON): number {
  if (override) {
    if (/^20\d{2}$/.test(override)) return Number(override);
    console.error('Ignoring invalid FRC_SEASON, expected a four digit year');
  }
  return now.getUTCFullYear() + (now.getUTCMonth() >= ROLLOVER_MONTH ? 1 : 0);
}
