import { createServer, request as httpRequest, type IncomingHttpHeaders, type Server, type ServerResponse } from 'node:http';
import { request as httpsRequest } from 'node:https';

export type Upstreams = { identity: URL; ticketing: URL; discovery: URL };

const routes: Array<[keyof Upstreams, string, RegExp]> = [
  ['identity', 'POST', /^\/api\/auth\/(register(?:\/admin)?|login|admin-invitations)\/?$/],
  ['identity', 'GET', /^\/api\/auth\/me\/?$/],
  ['identity', 'PATCH', /^\/api\/auth\/me\/?$/],
  ['discovery', 'GET', /^\/api\/events(?:\/search)?\/?$/],
  ['discovery', 'GET', /^\/api\/events\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\/?$/i],
  ['ticketing', 'GET', /^\/api\/events\/manage\/?$/],
  ['discovery', 'POST', /^\/graphql\/?$/],
  ['ticketing', 'POST', /^\/api\/events(?:\/[^/]+\/(add-seats|book))?\/?$/],
  ['ticketing', 'PUT', /^\/api\/events\/[^/]+\/?$/],
  ['ticketing', 'DELETE', /^\/api\/events\/[^/]+\/?$/],
  ['ticketing', 'GET', /^\/api\/bookings\/me(?:\/notifications)?\/?$/],
  ['ticketing', 'POST', /^\/api\/bookings\/[^/]+\/cancel\/?$/],
];

const requestHeaders = ['accept', 'authorization', 'content-encoding', 'content-length', 'content-type', 'idempotency-key'];
const responseHeaders = ['cache-control', 'content-encoding', 'content-length', 'content-type', 'retry-after', 'vary', 'www-authenticate'];

function forwardedHeaders(headers: IncomingHttpHeaders, allowed: string[]): IncomingHttpHeaders {
  const hopByHop = new Set(headers.connection?.toLowerCase().split(',').map((name) => name.trim()));
  const forwarded: IncomingHttpHeaders = {};
  for (const name of allowed) {
    if (!hopByHop.has(name) && headers[name] !== undefined) forwarded[name] = headers[name];
  }
  return forwarded;
}

function errorResponse(response: ServerResponse, status: number, message: string): void {
  if (response.headersSent) {
    response.destroy();
    return;
  }
  response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify({ statusCode: status, message }));
}

export function createGateway(upstreams: Upstreams, timeoutMs = 30000): Server {
  return createServer((request, response) => {
    const path = request.url ?? '';
    if (!path.startsWith('/') || path.startsWith('//')) {
      request.resume();
      errorResponse(response, 400, 'Invalid gateway request path.');
      return;
    }

    const incoming = new URL(`http://gateway.invalid${path}`);
    const route = routes.find(([, method, pattern]) => request.method === method && pattern.test(incoming.pathname));
    if (!route) {
      request.resume();
      errorResponse(response, 404, 'API route not found.');
      return;
    }

    const target = new URL(upstreams[route[0]]);
    target.pathname = incoming.pathname;
    target.search = incoming.search;
    const signal = AbortSignal.timeout(timeoutMs);
    const proxy = target.protocol === 'https:' ? httpsRequest : httpRequest;
    const upstream = proxy(target, {
      method: request.method,
      headers: forwardedHeaders(request.headers, requestHeaders),
      signal,
    }, (upstreamResponse) => {
      response.writeHead(upstreamResponse.statusCode ?? 502, forwardedHeaders(upstreamResponse.headers, responseHeaders));
      upstreamResponse.on('error', () => response.destroy());
      upstreamResponse.pipe(response);
    });

    upstream.on('error', () => {
      request.unpipe(upstream);
      request.resume();
      if (!response.destroyed) {
        errorResponse(response, signal.aborted ? 504 : 502,
          signal.aborted ? 'Upstream service timed out.' : 'Upstream service unavailable.');
      }
    });
    request.on('error', () => upstream.destroy());
    response.on('close', () => {
      if (!response.writableFinished) upstream.destroy();
    });
    request.pipe(upstream);
  });
}
