// Preloaded into the Next.js server under test: answers for The Blue Alliance.
const realFetch = globalThis.fetch;
const event = (key, name, event_type, start_date) => ({ key, name, event_type, start_date, end_date: start_date });
const team = (team_number, nickname) => ({ team_number, nickname, city: 'Taipei', state_prov: null, country: 'Chinese Taipei' });

const responses = {
  '/team/frc9001/simple': team(9001, 'Mock Team'),
  '/team/frc9001/events/2027/simple': [
    event('2027bbb', 'Second Regional', 0, '2027-03-20'),
    event('2027aaa', 'First Regional No. 1', 0, '2027-03-01'),
    event('2027off', 'Offseason', 99, '2027-07-01'),
  ],
  '/team/frc9002/simple': team(9002, 'Mock Rookie'),
  '/team/frc9002/events/2027/simple': [],
  '/team/frc9003/simple': team(9003, 'Mock Without Events'),
  '/events/2027/simple': [event('2027aaa', 'First Regional No. 1', 0, '2027-03-01')],
};

globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.hostname !== 'www.thebluealliance.com') return realFetch(input, init);
  const path = url.pathname.replace('/api/v3', '');
  if (path.startsWith('/team/frc9009/')) throw new TypeError('mock network failure');
  if (path === '/team/frc9003/events/2027/simple') return new Response('', { status: 503 });
  return path in responses ? Response.json(responses[path]) : Response.json({}, { status: 404 });
};
