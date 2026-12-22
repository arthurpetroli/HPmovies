import { createServer } from 'node:http';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/aniwatch-apis/src/app';
import { PortugueseSubtitleProvider } from '../src/aniwatch-apis/src/providers/portuguese-subtitles';
import { isSeasonPack, releaseMatches, StreamingRegistry } from '../src/aniwatch-apis/src/providers/registry';
import { StremioStreamingProvider } from '../src/aniwatch-apis/src/providers/stremio';
import { TatakaiStreamingProvider } from '../src/aniwatch-apis/src/providers/tatakai';
import { TokoReadingProvider } from '../src/aniwatch-apis/src/providers/toko-reading';
import { mergeLateSources } from '../src/frontend/components/player/playbackUtils';
import type { Playback } from '../src/shared/providers';

// Synthetic local extension host: no real provider, indexer or video is contacted.
const cleanup: Array<() => Promise<void>> = [];
afterEach(async () => { for (const close of cleanup.splice(0).reverse()) await close(); });

const magnet = (digit: string) => `magnet:?xt=urn:btih:${digit.repeat(40)}&dn=qa`;
const video = (provider: string, type: 'hls' | 'mp4') => ({ url: `https://media.example.com/${provider}.${type === 'hls' ? 'm3u8' : 'mp4'}`, type, providerKey: provider, providerName: provider, audioLanguage: 'ja' });
const chapter = (group: string, number: number) => ({ provider: `atsu@${group}`, chapterKey: `atsu@${group}:${number}`, number, language: 'en', scanlator: group });

async function fixture(slowDelayMs = 250) {
  const calls: string[] = [];
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1');
    calls.push(url.pathname);
    const send = (body: unknown) => response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
    if (url.pathname === '/health') return send({ ok: true, service: 'extension-api-host', namespaces: [{ namespace: 'toko', extensionId: 'qa', contract: 'streaming-sources-v3' }] });
    if (url.pathname.endsWith('/providers')) return send({ providers: [{ name: 'fast', kind: 'stream' }, { name: 'slow', kind: 'stream' }, { name: 'embeds', kind: 'stream' }, { name: 'nyaa', kind: 'torrent' }, { name: 'atsu', kind: 'manga' }] });
    if (url.pathname.endsWith('/index/episodes')) return send({ provider: null, episodeCount: 0, episodes: [] });
    if (url.pathname.endsWith('/providers/fast')) return send({ status: 'ok', sources: [video('fast', 'hls')] });
    if (url.pathname.endsWith('/providers/slow')) return void setTimeout(() => send({ status: 'ok', sources: [video('slow', 'mp4')] }), slowDelayMs);
    if (url.pathname.endsWith('/providers/embeds')) return send({ status: 'ok', sources: [{ url: 'https://player.example.com/embed/1', type: 'embed', providerKey: 'embeds' }] });
    if (url.pathname.endsWith('/torrent')) return send({ sources: [
      { providerKey: 'nyaa', providerName: 'nyaa', torrentTitle: 'QA 01 1080p', magnetLink: magnet('a'), seeders: 3, fileSize: '1 GB', audioLanguage: 'ja' },
      { providerKey: 'nyaa', providerName: 'nyaa', torrentTitle: 'QA 01 720p', url: magnet('b'), seeders: 9 },
      { providerKey: 'nyaa', torrentTitle: 'a file, not a magnet', url: 'https://tracker.example.com/1.torrent' },
      { providerKey: 'outside', torrentTitle: 'provider without permission', magnetLink: magnet('c') },
      { providerKey: 'nyaa', torrentTitle: 'blocked loli pack', magnetLink: magnet('d') },
    ] });
    if (url.pathname.endsWith('/manga/chapters')) return send({ count: 3, chapters: [chapter('one', 1), chapter('one', 2), chapter('two', 1)] });
    if (url.pathname.endsWith('/manga/pages')) return send({ pages: [{ pageNumber: 1, imageUrl: 'https://media.example.com/page.jpg' }] });
    response.writeHead(404).end();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  cleanup.push(async () => {
    const closed = new Promise<void>(resolve => server.close(() => resolve()));
    server.closeAllConnections();
    await closed;
  });
  const tatakai = new TatakaiStreamingProvider({ enabled: true, baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, namespace: 'toko',
    contentAuthorized: true, allowedProviders: ['fast', 'slow', 'embeds', 'nyaa', 'atsu'], allowedMediaHosts: ['media.example.com'], retries: 0, timeoutMs: 8000 }, { probe: async () => {} });
  const registry = new StreamingRegistry({ tatakai, stremio: new StremioStreamingProvider({ addons: [] }), subtitles: new PortugueseSubtitleProvider({ enabled: false }), sourceGraceMs: 30 });
  return { tatakai, registry, calls };
}

describe('Toko sources answering one by one', () => {
  it('answers with the first provider and then completes with the slower one, reusing the running lookups', async () => {
    const { registry, calls } = await fixture();
    const first = await registry.playback('tatakai:42:1');
    expect(first.pendingSources).toBe(true);
    expect(first.sources.map(source => source.providerId)).toEqual(['fast']);
    const complete = await registry.playback('tatakai:42:1', undefined, false, true);
    expect(complete.pendingSources).toBeUndefined();
    expect(complete.sources.map(source => source.providerId)).toEqual(['fast', 'slow']);
    expect(calls.filter(path => path.endsWith('/providers/slow'))).toHaveLength(1);
    expect(calls.some(path => path.endsWith('/stream'))).toBe(false);
  });

  it('serves the follow-up and the torrents through the API', async () => {
    const { registry } = await fixture(0);
    const app = createApp({ registry });
    const complete = await app.request('/api/streaming/episodes/tatakai:42:1?complete=1');
    expect(complete.status).toBe(200);
    expect((await complete.json()).data.sources).toHaveLength(2);
    expect((await app.request('/api/streaming/episodes/tatakai:42:1?complete=2')).status).toBe(400);
    const torrents = await app.request('/api/content/anime/anilist:42/episodes/1/torrents?title=QA');
    expect(torrents.status).toBe(200);
    expect((await torrents.json()).data.map((item: { title: string }) => item.title)).toEqual(['QA 01 720p', 'QA 01 1080p']);
    expect((await app.request('/api/content/anime/anilist:42/episodes/0/torrents')).status).toBe(400);
  });

  it('drops releases whose name states another season or episode', () => {
    const matches = (title: string, season: number | undefined = 1) => releaseMatches(title, season, [1]);
    for (const title of ['[Group] Series S01E01 1080p', 'Series - 01 [1080p]', 'Series Season 1 v2 (BD)', 'Series [1-28] Batch', 'Series 1st Season']) expect(matches(title), title).toBe(true);
    for (const title of ['Series S02E01 1080p', 'Series S01E05', 'Series Season 2', 'Series 2nd Season - 01', 'Series.S2E1']) expect(matches(title), title).toBe(false);
    // Without a catalog mapping the season is unknown; only the episode tag is compared.
    expect(releaseMatches('Series S02E01', undefined, [1])).toBe(true);
    // A season pack is named after its first file; the season still has to match.
    expect(releaseMatches('Series S01E01 (BD Remux)', 1, [3], true)).toBe(true);
    expect(releaseMatches('Series S02E01 (BD Remux)', 1, [3], true)).toBe(false);
    expect([isSeasonPack('seadex', undefined), isSeasonPack('nyaa', '86.3 GiB'), isSeasonPack('nyaa', '1.2 GiB'), isSeasonPack('nyaa', '900 MB'), isSeasonPack('nyaa', '1.1 TB')])
      .toEqual([true, true, false, false, true]);
  });

  it('keeps aggregator chapter groups apart while permitting them by their base provider', async () => {
    const { tatakai, calls } = await fixture();
    const reading = new TokoReadingProvider({ client: tatakai.client, config: tatakai.contentConfig, id: 'tatakai' });
    const list = await reading.chapters('manga', 'anilist:42');
    const find = (group: string, number: string) => list.chapters.find(item => item.credits[0] === group && item.number === number)!;
    expect(list.chapters.map(item => [item.providerId, item.number])).toEqual([['atsu', '1'], ['atsu', '1'], ['atsu', '2']]);
    // Only the manga source is asked; stream and torrent sources have no chapters.
    expect(list.diagnostics.map(item => item.id)).toEqual(['tatakai:atsu']);
    const opened = await reading.pages('anilist:42', find('one', '1').id);
    expect(opened.nextChapterId).toBe(find('one', '2').id);
    expect(opened.previousChapterId).toBeUndefined();
    expect(calls.filter(path => path.endsWith('/manga/chapters'))).toHaveLength(1);
  });

  it('appends late sources in the player without reordering the listed ones', () => {
    const playback = (urls: string[], extra: Partial<Playback> = {}): Playback => ({ episode: { id: 'tatakai:42:1', title: 'Episódio 1' },
      sources: urls.map(url => ({ url, type: 'hls' })), subtitles: [], audioLanguages: ['ja'], isDemo: false, ...extra });
    const merged = mergeLateSources(playback(['/a'], { pendingSources: true }),
      playback(['/b', '/a'], { episode: { id: 'tatakai:42:1', title: 'O começo' }, audioLanguages: ['en'], nextEpisodeId: 'tatakai:42:2' }));
    expect(merged.sources.map(source => source.url)).toEqual(['/a', '/b']);
    expect(merged).toMatchObject({ pendingSources: false, audioLanguages: ['ja', 'en'], nextEpisodeId: 'tatakai:42:2', episode: { title: 'O começo' } });
  });
});
