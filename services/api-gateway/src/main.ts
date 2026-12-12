import { createGateway } from './gateway';

function origin(value: string, variable: string): URL {
  try {
    const url = new URL(value);
    if (['http:', 'https:'].includes(url.protocol) && url.pathname === '/' && !url.search && !url.hash
        && !url.username && !url.password) return url;
  } catch {
    // Keep configuration values out of startup errors.
  }
  throw new Error(`${variable} must be an HTTP or HTTPS origin.`);
}

function positiveInteger(value: string, maximum: number, variable: string): number {
  const number = /^\d+$/.test(value) ? Number(value) : NaN;
  if (!Number.isInteger(number) || number < 1 || number > maximum) {
    throw new Error(`${variable} must be an integer from 1 to ${maximum}.`);
  }
  return number;
}

const server = createGateway({
  identity: origin(process.env.IDENTITY_UPSTREAM_URL ?? 'http://127.0.0.1:3001', 'IDENTITY_UPSTREAM_URL'),
  ticketing: origin(process.env.TICKETING_UPSTREAM_URL ?? 'http://127.0.0.1:3002', 'TICKETING_UPSTREAM_URL'),
  discovery: origin(process.env.DISCOVERY_UPSTREAM_URL ?? 'http://127.0.0.1:3003', 'DISCOVERY_UPSTREAM_URL'),
}, positiveInteger(process.env.GATEWAY_UPSTREAM_TIMEOUT_MS ?? '30000', 2147483647, 'GATEWAY_UPSTREAM_TIMEOUT_MS'));

const port = positiveInteger(process.env.GATEWAY_PORT ?? '3000', 65535, 'GATEWAY_PORT');
const host = process.env.GATEWAY_HOST ?? '127.0.0.1';
server.listen(port, host, () => console.log(`Seatline API gateway listening on ${host}:${port}.`));

const stop = () => server.close();
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
