import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';

const baseUrl = `http://127.0.0.1:${process.env.SEATLINE_PORT ?? 8088}`;
const suffix = randomUUID();
const adminEmail = `admin-${suffix}@example.test`;
const attendee = {
  email: `attendee-${suffix}@example.test`,
  password: randomBytes(24).toString('base64url'),
};

function request(path, options) {
  return fetch(new URL(path, baseUrl), {
    ...options,
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
  });
}

async function post(path, status, { body, token, idempotencyKey } = {}) {
  const headers = new Headers();
  if (body) headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (idempotencyKey) headers.set('Idempotency-Key', idempotencyKey);
  const response = await request(path, {
    method: 'POST', headers, body: body && JSON.stringify(body),
  });
  assert.equal(response.status, status, `POST ${path} returned HTTP ${response.status}`);
  return response.json();
}

async function waitFor(description, check) {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    if (await check()) {
      console.log(description);
      return;
    }
    await delay(1000);
  }
  throw new Error(`Timed out waiting for: ${description}`);
}

await waitFor('Frontend is reachable', async () => {
  try {
    const response = await request('/');
    await response.body?.cancel();
    return response.ok;
  } catch {
    return false;
  }
});

const adminSetup = execFileSync('docker', [
  'compose', '--env-file', '.env.docker', 'exec', '-T', 'identity',
  'node', 'provision-admin.cjs', adminEmail,
], { encoding: 'utf8', timeout: 20_000, stdio: ['ignore', 'pipe', 'inherit'] });
const adminPassword = /^Generated password: (\S+)\s*$/m.exec(adminSetup)?.[1];
assert.ok(adminPassword, 'Admin provisioning did not return a password');

await post('/api/auth/register', 201, { body: attendee });
const { accessToken: attendeeToken } = await post('/api/auth/login', 200, { body: attendee });
const { accessToken: adminToken } = await post('/api/auth/login', 200, {
  body: { email: adminEmail, password: adminPassword },
});
assert.ok(adminToken && attendeeToken, 'Sign-in did not return both access tokens');

const name = `Seatline CI ${suffix}`;
const { id: eventId } = await post('/api/events', 201, {
  token: adminToken,
  body: {
    code: `CI-${suffix}`,
    name,
    venue: 'CI Hall',
    category: 'Music',
    startsAt: new Date(Date.now() + 86_400_000).toISOString(),
    ticketPricePaise: 50000,
    availableSeats: 2,
  },
});
assert.ok(eventId, 'Event creation did not return an ID');

async function expectAvailability(seats, description) {
  await waitFor(description, async () => {
    const response = await request(`/api/events/search?${new URLSearchParams({ name })}`, {
      headers: { Authorization: `Bearer ${attendeeToken}` },
    });
    assert.ok(response.ok, `Event search returned HTTP ${response.status}`);
    const listings = await response.json();
    return listings.some((listing) => listing.id === eventId && listing.availableSeats === seats);
  });
}

await expectAvailability(2, 'The new event appears in attendee search with two tickets');
const booking = await post(`/api/events/${eventId}/book`, 201, {
  token: attendeeToken,
  idempotencyKey: randomUUID(),
  body: { tickets: 1 },
});
assert.ok(booking.id && booking.status === 'confirmed', 'Booking did not confirm');
await expectAvailability(1, 'Booking reduces availability to one ticket');

const cancellation = await post(`/api/bookings/${booking.id}/cancel`, 200, { token: attendeeToken });
assert.equal(cancellation.status, 'cancelled');
await expectAvailability(2, 'Cancellation restores availability to two tickets');
