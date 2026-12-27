// Events are stored as fields of matches/{teamId}, named "<season>_<Event_Name>".
// Characters that Firestore treats specially in field paths and IDs are dropped.
export function toEventKey(season: number, name: string): string {
  const cleaned = name.replace(/[.~*/[\]`\\]/g, ' ').trim().replace(/\s+/g, '_');
  return cleaned ? `${season}_${cleaned}` : '';
}

export function isSeasonEvent(key: string, season: number): boolean {
  return key !== 'event' && key.startsWith(String(season));
}
