import { readFileSync } from 'node:fs';
import { request } from 'node:http';
import { createServer } from 'node:https';
import { isIPv4 } from 'node:net';

const host = process.argv[2];
if (!isIPv4(host) || host === '0.0.0.0') {
  throw new Error('Pass the laptop IPv4 address on the network used by the ESP32.');
}

const files = new URL(`./.local/${host}/`, import.meta.url);
const routes = new Map([
  ['/api/device/v1/session/current', 'GET'],
  ['/api/device/v1/session/start', 'POST'],
  ['/api/device/v1/attendance', 'POST'],
  ['/api/device/v1/session/close', 'POST'],
]);

function error(response, status, code) {
  const body = JSON.stringify({ status: 'error', code });
  response.writeHead(status, {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(body),
  }).end(body);
}

const server = createServer({
  key: readFileSync(new URL('server-key.pem', files)),
  cert: readFileSync(new URL('server.pem', files)),
  requestTimeout: 10000,
}, (incoming, response) => {
  if (routes.get(incoming.url) !== incoming.method) {
    error(response, 404, 'NOT_FOUND');
    return;
  }

  const headers = {};
  if (incoming.headers.authorization) headers.authorization = incoming.headers.authorization;
  if (incoming.method === 'POST') {
    const length = Number(incoming.headers['content-length']);
    if (!Number.isInteger(length) || length < 1 || length > 768) {
      error(response, 400, 'INVALID_REQUEST');
      return;
    }
    headers['content-length'] = length;
    headers['content-type'] = 'application/json';
    if (incoming.headers['idempotency-key']) headers['idempotency-key'] = incoming.headers['idempotency-key'];
  }

  const backend = request({
    host: '127.0.0.1',
    port: 8090,
    path: incoming.url,
    method: incoming.method,
    headers,
    timeout: 6500,
  }, (result) => {
    response.writeHead(result.statusCode, {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    });
    result.on('error', () => response.destroy());
    result.pipe(response);
  });
  backend.on('timeout', () => backend.destroy());
  backend.on('error', () => {
    if (!response.headersSent) error(response, 502, 'ATTENDANCE_UNAVAILABLE');
    else response.destroy();
  });
  response.on('close', () => backend.destroy());
  incoming.pipe(backend);
});

server.listen(8443, host, () => console.log(`RFID test gateway listening at https://${host}:8443`));
