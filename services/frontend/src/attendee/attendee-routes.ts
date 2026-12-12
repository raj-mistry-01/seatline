export const attendeeLinks = [
  { path: '/events', label: 'Events' },
  { path: '/my-bookings', label: 'My Bookings' },
  { path: '/account', label: 'My Account' },
] as const;

type AttendeeRoute = { path: (typeof attendeeLinks)[number]['path']; eventId?: string };

export function attendeeRoute(pathname: string): AttendeeRoute {
  const path = pathname.replace(/\/$/, '');
  if (path === '/account' || path === '/my-bookings') return { path };
  const detail = /^\/events\/([^/]+)$/.exec(path);
  if (detail) return { path: '/events', eventId: detail[1] };
  return { path: '/events' };
}
