import { describe, expect, it, vi } from 'vitest';
import { loadIntegrationsConfig } from '../src/aniwatch-apis/src/config/integrations';
import type { TokoConfig } from '../src/aniwatch-apis/src/config/integrations';
import type { ImageRequest, ImageResponse } from '../src/aniwatch-apis/src/providers/content-image';
import { StreamMediaGateway } from '../src/aniwatch-apis/src/providers/stream-media';
import { permittedMediaUrl } from '../src/aniwatch-apis/src/providers/toko';

const config = (trustProviderMedia: boolean): TokoConfig => ({ enabled: true, contentAuthorized: true, baseUrl: 'http://127.0.0.1:8099',
  timeoutMs: 8000, retries: 0, allowedProviders: ['source'], allowedMediaHosts: [], trustProviderMedia });
const resolver = async (host: string) => [{ address: host === 'rebound.example.net' ? '10.0.0.5' : '1.1.1.1', family: 4 }];
const response = (text: string, status = 200, extra: Record<string, string> = {}): ImageResponse => {
  const bytes = new TextEncoder().encode(text);
  return { status, headers: new Headers({ 'Content-Type': 'application/vnd.apple.mpegurl', 'Content-Length': String(bytes.length), ...extra }),
    body: (async function* () { yield bytes; })(), cancel: vi.fn() };
};
const token = (path: string) => path.split('/').at(-1)!;
const source = 'https://new-cdn.example.net/show/master.m3u8';

describe('operator trust in the allowed providers media', () => {
  it('is off unless explicitly enabled', () => {
    expect(loadIntegrationsConfig({}).tatakai.trustProviderMedia).toBe(false);
    expect(loadIntegrationsConfig({ TATAKAI_TRUST_PROVIDER_MEDIA: 'true' }).tatakai.trustProviderMedia).toBe(true);
    expect(() => new StreamMediaGateway({ resolver }).issue(config(false), 'source', source, 'hls')).toThrow(expect.objectContaining({ code: 'STREAM_MEDIA_NOT_PERMITTED' }));
  });

  it('admits public DNS hosts only', () => {
    expect(permittedMediaUrl('https://rotating.cdn-example.net/a.m3u8', [], [], true)).toBeDefined();
    for (const url of ['http://cdn.example.net/a', 'https://localhost/a', 'https://router.lan/a', 'https://api.internal/a', 'https://10.0.0.1/a',
      'https://[::1]/a', 'https://user:secret@cdn.example.net/a', 'https://cdn.example.net:8443/a']) {
      expect(permittedMediaUrl(url, [], [], true), url).toBeUndefined();
    }
  });

  it('follows validated redirects and resolves relative media against the final address', async () => {
    const transport = vi.fn(async (input: ImageRequest) => {
      if (input.url.hostname === 'new-cdn.example.net') return response('', 302, { Location: 'https://edge.example.org/signed/master.m3u8' });
      return response('#EXTM3U\n#EXTINF:6,\nsegment.ts\n#EXT-X-ENDLIST');
    });
    const gateway = new StreamMediaGateway({ resolver, transport });
    const path = gateway.issue(config(true), 'source', source, 'hls', { Referer: 'https://player.example.org/' });
    const playlist = new TextDecoder().decode((await gateway.media(token(path))).bytes);
    const segment = playlist.split('\n').find(line => line.startsWith('/api/'))!;
    await gateway.media(token(segment)).catch(() => {});
    expect(transport.mock.calls.at(-1)?.[0].url.href).toContain('https://edge.example.org/signed/segment.ts');
    expect(transport.mock.calls[1][0].headers.referer).toBe('https://player.example.org/');
  });

  it('refuses redirects to private addresses or non-HTTPS targets, loops and cookies', async () => {
    for (const location of ['https://rebound.example.net/a.m3u8', 'http://edge.example.org/a.m3u8', 'https://127.0.0.1/a.m3u8']) {
      const transport = vi.fn(async () => response('', 302, { Location: location }));
      const gateway = new StreamMediaGateway({ resolver, transport });
      await expect(gateway.media(token(gateway.issue(config(true), 'source', source, 'hls')))).rejects.toHaveProperty('status');
      expect(transport, location).toHaveBeenCalledTimes(1);
    }
    const loop = vi.fn(async () => response('', 302, { Location: source }));
    const gateway = new StreamMediaGateway({ resolver, transport: loop });
    await expect(gateway.media(token(gateway.issue(config(true), 'source', source, 'hls')))).rejects.toHaveProperty('status');
    expect(loop).toHaveBeenCalledTimes(4);
    expect(() => gateway.issue(config(true), 'source', source, 'hls', { Cookie: 'session' })).toThrow(expect.objectContaining({ code: 'STREAM_MEDIA_NOT_PERMITTED' }));
    expect(() => gateway.issue(config(true), 'outside', source, 'hls')).toThrow(expect.objectContaining({ code: 'STREAM_MEDIA_NOT_PERMITTED' }));
  });
});
