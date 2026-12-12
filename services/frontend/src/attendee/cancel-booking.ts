const unconfirmed = 'We couldn’t confirm the cancellation. Check the updated booking status before trying again.';

export async function cancelBooking(token: string, bookingId: string) {
  let response: Response;
  try {
    response = await fetch(`/api/bookings/${encodeURIComponent(bookingId)}/cancel`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(35000),
    });
  } catch {
    throw new Error(unconfirmed);
  }
  if (response.status === 401) throw new Error('Your session has expired. Sign out and sign in again.');
  if (response.status >= 500 || response.status === 429) throw new Error(unconfirmed);
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(typeof data?.message === 'string' ? data.message : 'This booking could not be cancelled.');
  }
  if (data?.id !== bookingId || data.status !== 'cancelled' || data.cancellationReason !== 'attendee_cancelled') {
    throw new Error(unconfirmed);
  }
}
