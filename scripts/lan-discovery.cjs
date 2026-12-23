'use strict';

const { createSocket } = require('node:dgram');
const { isIPv4 } = require('node:net');
const { networkInterfaces } = require('node:os');

const DISCOVERY_PORT = 39741;

function isLocalIPv4(address) {
  if (!isIPv4(address)) return false;
  const [a, b] = address.split('.').map(Number);
  return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 168) || (a === 169 && b === 254);
}

function lanOrigins(port, interfaces = networkInterfaces()) {
  const addresses = Object.values(interfaces).flat().filter(entry => entry
    && !entry.internal && entry.family === 'IPv4' && isLocalIPv4(entry.address));
  return [...new Set(addresses.map(entry => `http://${entry.address}:${port}`))];
}

function discoveryReply(bytes, address, port) {
  if (!isLocalIPv4(address) || bytes.length > 256) return;
  try {
    const request = JSON.parse(bytes.toString('utf8'));
    if (request?.type !== 'hpmovies-discover' || request.version !== 1
      || typeof request.nonce !== 'string' || !/^[a-zA-Z0-9_-]{16,96}$/.test(request.nonce)) return;
    return Buffer.from(JSON.stringify({ type: 'hpmovies-server', version: 1, nonce: request.nonce, port }));
  } catch { return; }
}

/** A bounded, LAN-only UDP handshake. The client takes the host from the packet. */
function startLanDiscovery({ port, discoveryPort = DISCOVERY_PORT, host = '0.0.0.0', logger = console }) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('INVALID_HTTP_PORT');
  const socket = createSocket('udp4');
  const requests = new Map();
  let stopPromise;
  socket.on('message', (bytes, remote) => {
    const reply = discoveryReply(bytes, remote.address, port);
    if (!reply) return;
    const now = Date.now();
    const prior = requests.get(remote.address);
    if (prior && now - prior.start < 1000) {
      if (++prior.count > 10) return;
    } else {
      if (!requests.has(remote.address) && requests.size >= 64) requests.delete(requests.keys().next().value);
      requests.set(remote.address, { start: now, count: 1 });
    }
    socket.send(reply, remote.port, remote.address, () => {});
  });
  return new Promise((resolve, reject) => {
    const startupError = error => { socket.close(); reject(error); };
    socket.once('error', startupError);
    socket.bind(discoveryPort, host, () => {
      socket.off('error', startupError);
      socket.on('error', () => logger.error('[rede] A busca automática falhou. Use o endereço manual no aplicativo.'));
      resolve({
        address: socket.address(),
        stop() {
          return stopPromise ??= new Promise(done => socket.close(done));
        },
      });
    });
  });
}

module.exports = { DISCOVERY_PORT, isLocalIPv4, lanOrigins, discoveryReply, startLanDiscovery };
