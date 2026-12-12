export type BookingAttempt = { key: string; tickets: number };

function storageKey(userId: string, eventId: string) {
  return `seatline.booking.${userId}.${eventId.toLowerCase()}`;
}

export function readBookingAttempt(userId: string, eventId: string): BookingAttempt | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey(userId, eventId)) ?? 'null');
    if (typeof saved?.key === 'string' && Number.isSafeInteger(saved.tickets) && saved.tickets > 0) return saved;
  } catch {
    return null;
  }
  return null;
}

export function saveBookingAttempt(userId: string, eventId: string, attempt: BookingAttempt | null) {
  const key = storageKey(userId, eventId);
  try {
    if (attempt) sessionStorage.setItem(key, JSON.stringify(attempt));
    else sessionStorage.removeItem(key);
  } catch {
    // The open page retains the attempt when tab storage is unavailable.
  }
}
