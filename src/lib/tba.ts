const TBA_BASE_URL = 'https://www.thebluealliance.com/api/v3';
const EXCLUDED_EVENT_TYPES = [99, 100]; // Offseason and preseason

interface RawEvent {
  key: string;
  name: string;
  event_type: number;
  city: string;
  state_prov: string;
  country: string;
  start_date: string;
  end_date: string;
}

interface RawTeam {
  team_number: number;
  nickname: string | null;
  name: string | null;
  city: string | null;
  state_prov: string | null;
  country: string | null;
}

export class TBAError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function fetchTBA<T>(path: string, revalidate: number): Promise<T> {
  const apiKey = process.env.TBA_API_KEY;
  if (!apiKey) throw new TBAError('TBA API key not configured', 500);

  let response: Response;
  try {
    response = await fetch(`${TBA_BASE_URL}${path}`, {
      headers: { 'X-TBA-Auth-Key': apiKey },
      signal: AbortSignal.timeout(8000),
      next: { revalidate },
    });
  } catch (error) {
    console.error('TBA request failed:', error);
    throw new TBAError('The Blue Alliance is unavailable', 502);
  }

  if (response.status === 404) throw new TBAError('Not found on The Blue Alliance', 404);
  if (!response.ok) {
    console.error('TBA API error:', response.status);
    throw new TBAError('The Blue Alliance is unavailable', 502);
  }
  return response.json();
}

function toEvents(events: RawEvent[]) {
  return events
    .filter(e => !EXCLUDED_EVENT_TYPES.includes(e.event_type))
    .map(e => ({
      key: e.key,
      name: e.name,
      code: e.key,
      city: e.city,
      state: e.state_prov,
      country: e.country,
      startDate: e.start_date,
      endDate: e.end_date,
    }));
}

export async function getSeasonEvents(season: number) {
  const events = toEvents(await fetchTBA<RawEvent[]>(`/events/${season}/simple`, 3600));
  return events.sort((a, b) => a.name.localeCompare(b.name));
}

export async function getTeam(teamNumber: number) {
  const team = await fetchTBA<RawTeam>(`/team/frc${teamNumber}/simple`, 3600);
  return {
    number: team.team_number,
    name: team.nickname || team.name || '',
    location: [team.city, team.state_prov, team.country].filter(Boolean).join(', '),
  };
}

export async function getTeamEvents(teamNumber: number, season: number) {
  const events = toEvents(
    await fetchTBA<RawEvent[]>(`/team/frc${teamNumber}/events/${season}/simple`, 600)
  );
  return events.sort((a, b) => a.startDate.localeCompare(b.startDate));
}
