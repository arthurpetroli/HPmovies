import { afterEach, describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import { createSocket, type Socket } from 'node:dgram';
import type { AddressInfo } from 'node:net';
import { createApp } from '../src/aniwatch-apis/src/app.js';

const { isLocalIPv4, lanOrigins, discoveryReply, startLanDiscovery } = createRequire(import.meta.url)('../scripts/lan-discovery.cjs');
const close: Array<() => Promise<void>> = [];
afterEach(async () => { await Promise.all(close.splice(0).map(stop => stop())); });

const nonce = '0123456789abcdef0123456789abcdef';
const request = (values = {}) => Buffer.from(JSON.stringify({ type: 'hpmovies-discover', version: 1, nonce, ...values }));

describe('LAN app discovery', () => {
  it('answers the versioned nonce using only the public server port', () => {
    const reply = discoveryReply(request(), '192.168.1.20', 4000);
    expect(JSON.parse(reply.toString())).toEqual({ type: 'hpmovies-server', version: 1, nonce, port: 4000 });
    for (const address of ['10.1.0.4', '172.16.0.1', '172.31.255.254', '127.0.0.1', '169.254.1.8']) expect(isLocalIPv4(address)).toBe(true);
  });

  it('ignores public, malformed, oversized, or incompatible discovery requests', () => {
    for (const address of ['8.8.8.8', '192.169.1.1', '172.32.0.1', '0.0.0.0', '::1', 'invalid']) expect(discoveryReply(request(), address, 4000)).toBeUndefined();
    for (const bytes of [Buffer.from('{broken'), Buffer.alloc(257), request({ nonce: 'short' }), request({ nonce: { value: nonce } }), request({ version: 2 }), request({ type: 'other-service' })]) {
      expect(discoveryReply(bytes, '192.168.0.2', 4000)).toBeUndefined();
    }
  });

  it('prints private IPv4 interfaces without loopback or duplicates', () => {
    const interfaces = { ethernet: [
      { family: 'IPv4', address: '192.168.1.3', internal: false },
      { family: 'IPv4', address: '192.168.1.3', internal: false },
      { family: 'IPv4', address: '127.0.0.1', internal: true },
      { family: 'IPv4', address: '203.0.113.2', internal: false },
      { family: 'IPv6', address: '::1', internal: true },
    ] };
    expect(lanOrigins(4173, interfaces)).toEqual(['http://192.168.1.3:4173']);
  });

  it('completes an actual UDP exchange and releases the port when stopped', async () => {
    const server = await startLanDiscovery({ port: 4173, discoveryPort: 0, host: '127.0.0.1' });
    close.push(() => server.stop());
    const client: Socket = createSocket('udp4');
    close.push(() => new Promise<void>(resolve => client.close(() => resolve())));
    const response = new Promise<Buffer>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Discovery timed out')), 2000);
      client.once('message', bytes => { clearTimeout(timeout); resolve(bytes); });
      client.send(request(), (server.address as AddressInfo).port, '127.0.0.1');
    });
    expect(JSON.parse((await response).toString())).toEqual({ type: 'hpmovies-server', version: 1, nonce, port: 4173 });
    await Promise.all([server.stop(), server.stop()]);
    const replacement = await startLanDiscovery({ port: 4000, discoveryPort: server.address.port, host: '127.0.0.1' });
    await replacement.stop();
  });

  it('reports a busy discovery port without taking ownership of another server', async () => {
    const first = await startLanDiscovery({ port: 4000, discoveryPort: 0, host: '127.0.0.1' });
    close.push(() => first.stop());
    await expect(startLanDiscovery({ port: 4000, discoveryPort: first.address.port, host: '127.0.0.1' })).rejects.toMatchObject({ code: 'EADDRINUSE' });
  });

  it('identifies the app without disclosing private source settings', async () => {
    const response = await createApp().request('/api/app-info');
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({ app: 'hpmovies', protocol: 1 });
  });
});
