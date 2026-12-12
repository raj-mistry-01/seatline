import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { createGateway } from '../../src/gateway';

const eventId = '5ee1f958-7ce0-4b76-a9e2-960775e9923e';
const servers: Server[] = [];
let base: URL;

async function listen(server: Server): Promise<URL> {
  servers.push(server);
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return new URL(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
}

function upstream(service: string): Server {
  return createServer(async (request, response) => {
    if (request.url === '/api/events?fixture=disconnect') {
      request.socket.destroy();
      return;
    }
    if (request.url === '/api/events?fixture=timeout') {
      request.resume();
      return;
    }
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk);
    const status = request.method === 'DELETE' ? 204 : request.method === 'POST' ? 201 : 200;
    response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    response.end(status === 204 ? undefined : JSON.stringify({
      service, method: request.method, url: request.url, body: Buffer.concat(chunks).toString(),
      authorization: request.headers.authorization, idempotencyKey: request.headers['idempotency-key'],
      cookie: request.headers.cookie, host: request.headers.host,
    }));
  });
}

beforeAll(async () => {
  const [identity, ticketing, discovery] = await Promise.all(
    ['identity', 'ticketing', 'discovery'].map((name) => listen(upstream(name))),
  );
  base = await listen(createGateway({ identity, ticketing, discovery }, 500));
});

afterAll(async () => {
  await Promise.all(servers.map((server) => new Promise<void>((resolve) => server.close(() => resolve()))));
});

test.each([
  ['POST', '/api/auth/register', 'identity'],
  ['POST', '/api/auth/login', 'identity'],
  ['POST', '/api/auth/admin-invitations', 'identity'],
  ['POST', '/api/auth/register/admin', 'identity'],
  ['GET', '/api/auth/me', 'identity'],
  ['PATCH', '/api/auth/me', 'identity'],
  ['GET', '/api/events?limit=10', 'discovery'],
  ['GET', '/api/events/manage?q=music&offset=12', 'ticketing'],
  ['GET', '/api/events/search?name=live%20music&minPricePaise=100', 'discovery'],
  ['GET', `/api/events/${eventId}`, 'discovery'],
  ['POST', '/graphql', 'discovery'],
  ['POST', '/api/events', 'ticketing'],
  ['PUT', `/api/events/${eventId}`, 'ticketing'],
  ['POST', `/api/events/${eventId}/add-seats`, 'ticketing'],
  ['POST', `/api/events/${eventId}/book`, 'ticketing'],
  ['GET', '/api/bookings/me', 'ticketing'],
  ['GET', '/api/bookings/me/notifications', 'ticketing'],
  ['POST', `/api/bookings/${eventId}/cancel`, 'ticketing'],
])('routes %s %s to %s', async (method, path, service) => {
  const response = await fetch(new URL(path, base), { method });
  expect(response.status).toBe(method === 'POST' ? 201 : 200);
  expect(await response.json()).toMatchObject({ service, method, url: path });
});

test('streams the original request body and passes through authorization, idempotency, and cache headers', async () => {
  const body = '{ "tickets": 2 }';
  const response = await fetch(new URL(`/api/events/${eventId}/book`, base), {
    method: 'POST', body,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer fixture',
      'Idempotency-Key': 'retry-1', Cookie: 'internal=do-not-forward' },
  });
  expect(response.status).toBe(201);
  expect(response.headers.get('cache-control')).toBe('no-store');
  const payload = await response.json();
  expect(payload).toMatchObject({ service: 'ticketing', body, authorization: 'Bearer fixture', idempotencyKey: 'retry-1' });
  expect(payload).not.toHaveProperty('cookie');
  expect(payload.host).not.toBe(base.host);
});

test('relays an empty 204 response on event deletion', async () => {
  const response = await fetch(new URL(`/api/events/${eventId}`, base), { method: 'DELETE' });
  expect(response.status).toBe(204);
  expect(await response.text()).toBe('');
});

test('returns 404 for routes outside the API allowlist', async () => {
  expect((await fetch(new URL('/api/auth/internal', base))).status).toBe(404);
  expect((await fetch(new URL('/api/events/search', base), { method: 'POST' })).status).toBe(404);
});

test('returns 502 for a disconnected upstream and 504 for a timed-out upstream', async () => {
  expect((await fetch(new URL('/api/events?fixture=disconnect', base))).status).toBe(502);
  expect((await fetch(new URL('/api/events?fixture=timeout', base))).status).toBe(504);
});
