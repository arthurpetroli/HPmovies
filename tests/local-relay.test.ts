import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/aniwatch-apis/src/app';
import { LocalRelay } from '../src/aniwatch-apis/src/providers/local-relay';
import type { ContentRegistry } from '../src/aniwatch-apis/src/providers/content-registry';
import type { StreamingRegistry } from '../src/aniwatch-apis/src/providers/registry';
import type { Playback } from '../src/shared/providers';

const addon = { id: 'fmhy', name: 'FMHY', manifestUrl: 'http://127.0.0.1:7010/manifest.json', authorized: true, allowedMediaHosts: [] };
const relayed = 'http://127.0.0.1:7010/hls-relay/assinatura_-/eyJ1cmwiOiJ4In0/playlist.m3u8';
const published = '/api/streaming/media/local/fmhy/hls-relay/assinatura_-/eyJ1cmwiOiJ4In0/playlist.m3u8';
const track = (url: string) => ({ id: url, url, label: 'Português', language: 'pt-BR' });
const playback: Playback = {
  episode: { id: 'stremio:all:movie:tt0111161', number: 1, title: 'Filme' },
  sources: [
    { url: relayed, type: 'hls', subtitles: [track('http://127.0.0.1:7010/hls-relay/a/b/media.bin')] },
    { url: 'https://cdn.example.com/video.m3u8', type: 'hls' },
    { url: 'http://127.0.0.1:7010/admin', type: 'hls' },
  ],
  subtitles: [track(relayed)], audioLanguages: ['en'], isDemo: false,
};
const relay = (fetcher?: typeof fetch) => new LocalRelay({ addons: [addon], allowLoopback: true, fetcher });
const app = (fetcher: typeof fetch) => createApp({
  localRelay: relay(fetcher),
  content: {} as ContentRegistry,
  registry: { stremio: { playback: async () => playback } } as unknown as StreamingRegistry,
});
const upstream = (body: BodyInit | null, type: string, status = 200, headers: Record<string, string> = {}) =>
  vi.fn<typeof fetch>(async () => new Response(body, { status, headers: { 'Content-Type': type, ...headers } }));

describe('local Stremio addon media for other devices', () => {
  it('replaces only signed loopback addresses in a playback answer', () => {
    const result = relay().playback(playback);
    expect(result.sources.map(source => source.url)).toEqual([published, 'https://cdn.example.com/video.m3u8', 'http://127.0.0.1:7010/admin']);
    expect(result.sources[0].subtitles?.[0].url).toBe('/api/streaming/media/local/fmhy/hls-relay/a/b/media.bin');
    expect(result.subtitles[0].url).toBe(published);
    expect(playback.sources[0].url).toBe(relayed);
    for (const untouched of [
      new LocalRelay({ addons: [addon] }),
      new LocalRelay({ addons: [{ ...addon, authorized: false }], allowLoopback: true }),
      new LocalRelay({ addons: [{ ...addon, manifestUrl: 'https://addon.example.com/manifest.json' }], allowLoopback: true }),
    ]) expect(untouched.playback(playback).sources[0].url).toBe(relayed);
  });

  it('publishes the film sources through the API and rewrites the playlist lines', async () => {
    const fetcher = upstream(`#EXTM3U\n#EXT-X-MAP:URI="http://127.0.0.1:7010/hls-relay/s/p/init.mp4"\n#EXTINF:4,\nhttp://127.0.0.1:7010/hls-relay/s/p/segment.ts`, 'application/vnd.apple.mpegurl; charset=utf-8');
    const api = app(fetcher);
    const answer = await (await api.request('/api/content/stremio/movie/tt0111161')).json() as { data: Playback };
    expect(answer.data.sources[0].url).toBe(published);
    const response = await api.request(published);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/vnd.apple.mpegurl');
    expect(await response.text()).toBe('#EXTM3U\n#EXT-X-MAP:URI="/api/streaming/media/local/fmhy/hls-relay/s/p/init.mp4"\n#EXTINF:4,\n/api/streaming/media/local/fmhy/hls-relay/s/p/segment.ts');
    expect(fetcher).toHaveBeenCalledWith(relayed, expect.objectContaining({ method: 'GET', redirect: 'error' }));
  });

  it('streams segments and byte ranges', async () => {
    const fetcher = upstream(new Uint8Array([0x47, 1, 2, 3]), 'video/mp4', 206, { 'Content-Range': 'bytes 0-3/10', 'Accept-Ranges': 'bytes', 'Content-Length': '4' });
    const response = await app(fetcher).request('/api/streaming/media/local/fmhy/hls-relay/s/p/media.bin', { headers: { Range: 'bytes=0-3' } });
    expect(response.status).toBe(206);
    expect(response.headers.get('content-range')).toBe('bytes 0-3/10');
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(new Uint8Array([0x47, 1, 2, 3]));
    expect(fetcher.mock.calls[0][1]?.headers).toEqual({ Range: 'bytes=0-3' });
  });

  it('always asks the addon for a range, so compressed files are not cut short', async () => {
    const segment = '/api/streaming/media/local/fmhy/hls-relay/s/p/segment.ts';
    const bytes = new Uint8Array([0x47, 1, 2, 3]);
    const whole = upstream(bytes, 'video/mp2t', 206, { 'Content-Range': 'bytes 0-3/4', 'Content-Length': '4' });
    const response = await app(whole).request(segment);
    expect(whole.mock.calls[0][1]?.headers).toEqual({ Range: 'bytes=0-' });
    expect(response.status).toBe(200);
    expect(response.headers.get('content-range')).toBeNull();
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes);

    // Uma CDN que só entrega o começo é consultada de novo sem Range.
    const capped = vi.fn<typeof fetch>(async (_url, init) => new Headers(init?.headers).has('range')
      ? new Response(bytes.slice(0, 2), { status: 206, headers: { 'Content-Type': 'video/mp2t', 'Content-Range': 'bytes 0-1/4' } })
      : new Response(bytes, { headers: { 'Content-Type': 'video/mp2t' } }));
    const complete = await app(capped).request(segment);
    expect(complete.status).toBe(200);
    expect(new Uint8Array(await complete.arrayBuffer())).toEqual(bytes);
    expect(capped).toHaveBeenCalledTimes(2);
  });

  it('refuses other addon paths, other addons, queries and content that could run in the browser', async () => {
    const fetcher = upstream('<script>alert(1)</script>', 'text/html');
    const api = app(fetcher);
    for (const path of ['admin', 'hls-relay/s/p', 'hls-relay/s/p/..', 'hls-relay/s/p/a.ts/extra'])
      expect((await api.request(`/api/streaming/media/local/fmhy/${path}`)).status).toBe(404);
    expect((await api.request('/api/streaming/media/local/outro/hls-relay/s/p/a.ts')).status).toBe(404);
    expect((await api.request('/api/streaming/media/local/fmhy/hls-relay/s/p/a.ts?url=x')).status).toBe(400);
    expect(fetcher).not.toHaveBeenCalled();
    const html = await api.request('/api/streaming/media/local/fmhy/hls-relay/s/p/a.ts');
    expect(html.status).toBe(502);
    expect(await html.text()).not.toContain('<script>');
    const expired = await app(upstream('Invalid relay URL', 'text/html', 403)).request('/api/streaming/media/local/fmhy/hls-relay/s/p/a.ts');
    expect(await expired.json()).toMatchObject({ error: 'STREAM_MEDIA_EXPIRED' });
  });
});
