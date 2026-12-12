import { createServer, type Server } from 'node:http';

export type Upstreams = { identity: URL; ticketing: URL; discovery: URL };

export function createGateway(_upstreams: Upstreams, _timeoutMs = 10000): Server {
  return createServer((_request, response) => {
    response.writeHead(501).end();
  });
}
