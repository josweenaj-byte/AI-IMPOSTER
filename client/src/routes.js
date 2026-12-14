export const ROUTES = {
  GATE: '/',
  JOIN_LIVE: '/play-8m4k2v',
  JOIN_TEST: '/play-t3n7q5',
  BIG_SCREEN_LIVE: '/stage-4p8w6z',
  BIG_SCREEN_TEST: '/stage-t5r3n9',
  ADMIN: '/gate-9x7m2k',
};

export const ARENA_CODES = {
  live: '8M4K2V',
  test: 'T3N7Q5',
};

export function resolveRouteFromCode(rawCode) {
  const normalized = String(rawCode || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');

  if (!normalized) return null;
  if (normalized === ARENA_CODES.live) return ROUTES.JOIN_LIVE;
  if (normalized === ARENA_CODES.test) return ROUTES.JOIN_TEST;
  return null;
}
