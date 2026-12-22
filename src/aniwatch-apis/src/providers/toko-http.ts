import { setTimeout as delay } from 'node:timers/promises';
import { ApiError } from '../config/apiError.js';
import { RequestSlots } from '../config/requestSlots.js';
import { AniwatchAPICache } from '../config/cache.js';
import { normalizeProviderKey } from '../config/integrations.js';
import type { TokoConfig } from '../config/integrations.js';

export interface TokoHealth {
  ok: boolean;
  service: string;
  toko: boolean;
  namespaces?: Array<{ namespace: string; extensionId: string; contract?: string; capabilities: string[] }>;
}

export interface TokoSubtitle {
  url: string;
  label: string;
  language: string;
  format?: string;
  default?: boolean;
  headers?: Record<string, string>;
}

export interface TokoStream {
  url: string;
  type: string;
  providerKey: string;
  providerName: string;
  quality?: string;
  audioLanguage?: string;
  subtitles: TokoSubtitle[];
  requiresHeaders: boolean;
  headers?: Record<string, string>;
}

export interface TokoStreamResponse {
  sources: TokoStream[];
  providerStatus: Array<{ provider: string; status: string }>;
}

export interface TokoProviderInfo {
  name: string;
  kind: string;
}

export interface TokoTorrent {
  magnet: string;
  title: string;
  providerName: string;
  providerKey: string;
  size?: string;
  quality?: string;
  seeders?: number;
  leechers?: number;
  language?: string;
}

export interface TokoEpisodeIndex {
  provider: string | null;
  episodeCount: number;
  episodes: Array<{ number: number; title?: string; thumbnail?: string }>;
}

export interface TokoLanguage {
  language: string;
  label: string;
  type: 'audio' | 'subtitle';
}

export interface TokoChapter {
  chapterKey: string;
  provider: string;
  providerChapterId?: string;
  number?: string;
  title?: string;
  language?: string;
  scanlator?: string;
  translator?: string;
}

export interface TokoChapterList {
  chapters: TokoChapter[];
  chapterCount: number;
  partial?: boolean;
  providerStatus?: Array<{ provider: string; status: string; error?: string }>;
}

export interface TokoPage {
  pageNumber: number;
  imageUrl: string;
  requiresHeaders: boolean;
  headers?: Record<string, string>;
}

export interface TokoNovelContent {
  title?: string;
  provider?: string;
  paragraphs: Array<{ index: number; text: string }>;
}

export interface TokoClientOptions {
  fetcher?: typeof fetch;
  cache?: AniwatchAPICache;
  retryDelayMs?: number;
  apiMode?: 'standalone' | 'extension-host';
  namespace?: string;
}

function invalid(): never {
  throw new ApiError(502, 'TOKO_INVALID_RESPONSE', 'O Toko respondeu com dados incompatíveis com o contrato HTTP verificado.');
}

const object = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return invalid();
  return value as Record<string, unknown>;
};
const list = (value: unknown, max = 5_000): unknown[] => {
  if (!Array.isArray(value) || value.length > max) return invalid();
  return value;
};
const text = (value: unknown, max = 500): string | undefined => typeof value === 'string' && value.length <= max ? value : undefined;
const count = (value: unknown, max = 100_000): number => {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > max) return invalid();
  return value;
};

/** Some aggregators label a chapter `provider@group`; permission belongs to the provider. */
export const baseProvider = (value: string): string => value.split('@')[0];

const PROVIDER_NAME = /^[a-zA-Z0-9_-]{1,80}$/;
/** Only BitTorrent magnet links are offered to the browser, never a file URL from an indexer. */
const isMagnet = (value: string): boolean => value.startsWith('magnet:?') && !/[\s"'<>\\]/.test(value)
  && /[?&]xt=urn:bt(?:ih|mh):[a-z0-9]{32,68}(?:&|$)/i.test(value);

/** Browser artwork only: no proxy request, local host, credentials or video URL. */
function thumbnailUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 2048 || [...value].some(char => char.charCodeAt(0) <= 32 || char.charCodeAt(0) === 127)) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash
      || !/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/.test(url.hostname)
      || /(?:^|\.)(?:localhost|local|internal|invalid|test|lan|home|onion)(?:\.|$)/.test(url.hostname)
      || !/\.(?:jpe?g|png|webp|avif|gif)$/i.test(url.pathname)) return undefined;
    return url.href;
  } catch { return undefined; }
}

function responseHeaders(value: unknown): Record<string, string> {
  const raw = value === undefined || value === null ? {} : object(value);
  if (Object.keys(raw).length > 12) return invalid();
  const headers: Record<string, string> = {};
  for (const [key, input] of Object.entries(raw)) {
    if (!/^[A-Za-z][A-Za-z0-9-]{0,63}$/.test(key) || typeof input !== 'string' || input.length > 2048 || /[\r\n\0]/.test(input)) return invalid();
    headers[key] = input;
  }
  return headers;
}

/**
 * Independent HTTP implementation of Toko's documented JSON interface.
 * No bundle, extension, scraper, torrent or browser code is imported.
 */
export class TokoHttpClient {
  private readonly fetcher: typeof fetch;
  private readonly cache: AniwatchAPICache;
  private readonly retryDelayMs: number;
  private readonly slots: RequestSlots;
  private readonly apiMode: 'standalone' | 'extension-host';
  private readonly namespace: string;
  private readonly issuedChapters = new Map<string, { expiresAt: number; anilistId: number; providerChapterId?: string }>();

  constructor(readonly config: TokoConfig, options: TokoClientOptions = {}) {
    this.apiMode = options.apiMode ?? 'standalone';
    this.namespace = options.namespace ?? 'toko';
    if (!/^[a-z][a-z0-9-]{0,63}$/.test(this.namespace)) throw new Error('Namespace de extensão inválido.');
    this.fetcher = options.fetcher ?? fetch;
    this.cache = options.cache ?? new AniwatchAPICache({ maxEntries: 128 });
    this.retryDelayMs = Math.max(0, Math.min(options.retryDelayMs ?? 150, 1_000));
    // A few requests at a time; others wait briefly in order instead of failing immediately.
    // The local host is queried once per provider, so it needs more slots than a remote service.
    this.slots = new RequestSlots(this.apiMode === 'extension-host' ? 8 : 4, Math.min(20_000, Math.max(2_000, config.timeoutMs * 2)), () => new ApiError(503, 'TOKO_BUSY', 'O Toko já está verificando outras consultas. Tente novamente.'));
  }

  private async json<T>(path: string, params: URLSearchParams, parse: (input: unknown) => T, ttl: number, scope = '', refresh = false, maxBytes = 2_000_000): Promise<T> {
    if (!this.config.enabled) throw new ApiError(503, 'TOKO_DISABLED', 'A integração HTTP do Toko está desativada.');
    // Paths are constants from verified endpoints; untrusted values only enter query parameters.
    const base = this.config.baseUrl.replace(/\/api\/v3\/?$/, '');
    const endpoint = this.apiMode === 'extension-host' ? path === '/api/v3/health' ? '/health' : path.replace('/api/v3/toko/', `/api/v3/${this.namespace}/`) : path;
    const url = new URL(`${base}${endpoint}`);
    params.sort();
    url.search = params.toString();
    const key = `toko:http:${scope}:${url}`;
    if (refresh && this.apiMode === 'extension-host') url.searchParams.set('refresh', '1');
    return this.cache.getOrSet(() => this.slots.run(async () => {
      for (let attempt = 0; ; attempt++) {
        try {
          const response = await this.fetcher(url.toString(), {
            headers: { Accept: 'application/json' },
            redirect: 'manual',
            signal: AbortSignal.timeout(this.config.timeoutMs),
          });
          if (!response.ok) await response.body?.cancel();
          if (response.status === 401 || response.status === 403) {
            throw new ApiError(503, 'TOKO_UNAUTHORIZED', 'O serviço Toko recusou o acesso à integração.');
          }
          if (response.status >= 300 && response.status < 400) {
            throw new ApiError(502, 'TOKO_REDIRECT_REFUSED', 'O serviço Toko respondeu com um redirecionamento não permitido.');
          }
          if (response.status === 404) throw new ApiError(404, 'TOKO_NOT_FOUND', 'O recurso solicitado não foi encontrado no Toko.');
          if (!response.ok) {
            if (response.status === 429 || response.status >= 500) {
              throw new ApiError(503, 'TOKO_UPSTREAM_UNAVAILABLE', 'O Toko está temporariamente indisponível.');
            }
            throw new ApiError(502, 'TOKO_UPSTREAM_ERROR', 'O serviço Toko não aceitou a consulta.');
          }
          const contentType = response.headers.get('content-type') ?? '';
          if (!/^application\/(?:[a-z0-9.-]+\+)?json\b/i.test(contentType)) {
            await response.body?.cancel();
            return invalid();
          }
          const declared = Number(response.headers.get('content-length') ?? 0);
          if (declared > maxBytes) {
            await response.body?.cancel();
            throw new ApiError(502, 'TOKO_RESPONSE_TOO_LARGE', 'A resposta do Toko excedeu o limite de tamanho.');
          }
          const reader = response.body?.getReader();
          if (!reader) return invalid();
          const chunks: Uint8Array[] = [];
          let bytes = 0;
          while (true) {
            const chunk = await reader.read();
            if (chunk.done) break;
            bytes += chunk.value.byteLength;
            if (bytes > maxBytes) {
              await reader.cancel();
              throw new ApiError(502, 'TOKO_RESPONSE_TOO_LARGE', 'A resposta do Toko excedeu o limite de tamanho.');
            }
            chunks.push(chunk.value);
          }
          let payload: unknown;
          try { payload = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return invalid(); }
          return parse(payload);
        } catch (error) {
          const normalized = error instanceof ApiError ? error
            : error instanceof Error && ['TimeoutError', 'AbortError'].includes(error.name)
              ? new ApiError(504, 'TOKO_TIMEOUT', 'O Toko demorou demais para responder.')
              : new ApiError(503, 'TOKO_CONNECTION_ERROR', 'Não foi possível conectar ao serviço Toko.');
          const retryable = ['TOKO_TIMEOUT', 'TOKO_CONNECTION_ERROR', 'TOKO_UPSTREAM_UNAVAILABLE'].includes(normalized.code);
          if (!retryable || attempt >= this.config.retries) throw normalized;
          await delay(this.retryDelayMs * (attempt + 1));
        }
      }
    }), key, ttl, refresh);
  }

  private query(anilistId: number, titles: string[] = []): URLSearchParams {
    if (!Number.isSafeInteger(anilistId) || anilistId <= 0 || anilistId > 2_147_483_647) {
      throw new ApiError(400, 'INVALID_ANIME_ID', 'Informe um identificador AniList válido.');
    }
    if (!Array.isArray(titles) || titles.length > 5 || titles.some(title => typeof title !== 'string' || !title.trim() || title.length > 200 || [...title].some(char => char.charCodeAt(0) < 32))) throw new ApiError(400, 'INVALID_TITLE_HINT', 'Informe até cinco títulos válidos de até 200 caracteres.');
    const params = new URLSearchParams({ anilistId: String(anilistId), stream: '0' });
    for (const title of [...new Set(titles.map(value => value.trim()))]) params.append('titles[]', title);
    if (titles.length) params.set('title', titles[0].trim());
    return params;
  }

  health(): Promise<TokoHealth> {
    return this.json('/api/v3/health', new URLSearchParams(), (input) => {
      const data = object(input);
      if (this.apiMode === 'extension-host') {
        if (typeof data.ok !== 'boolean' || data.service !== 'extension-api-host') return invalid();
        const namespaces = list(data.namespaces, 100).map(value => {
          const entry = object(value);
          const name = text(entry.namespace, 64), extensionId = text(entry.extensionId, 150);
          if (!name || !extensionId) return invalid();
          return { namespace: name, extensionId, contract: text(entry.contract, 100), capabilities: list(entry.capabilities ?? [], 100).map(capability => { if (typeof capability !== 'string') return invalid(); return capability; }) };
        });
        return { ok: data.ok, service: data.service, toko: namespaces.some(entry => entry.namespace === this.namespace && ['toko', 'streaming-sources-v3'].includes(entry.contract ?? '')), namespaces };
      }
      if (typeof data.ok !== 'boolean' || typeof data.toko !== 'boolean' || data.service !== 'toko-api') return invalid();
      return { ok: data.ok, toko: data.toko, service: data.service };
    }, 15);
  }

  async ready(): Promise<void> {
    const health = await this.health();
    if (!health.ok || !health.toko) throw new ApiError(503, 'TOKO_NOT_READY', 'O HTTP do Toko está ativo, mas seu bundle de provedores não está pronto.');
  }

  episodes(anilistId: number, titles?: string[]): Promise<TokoEpisodeIndex> {
    return this.json('/api/v3/toko/index/episodes', this.query(anilistId, titles), (input) => {
      const data = object(input);
      return {
        provider: text(data.provider) ?? null,
        episodeCount: count(data.episodeCount),
        episodes: list(data.episodes, 5_000).map((item) => {
          const row = object(item);
          if (typeof row.number !== 'number' || !Number.isFinite(row.number) || row.number <= 0 || row.number > 100_000) return invalid();
          const thumbnail = thumbnailUrl(row.thumbnail) || thumbnailUrl(row.image);
          return { number: row.number, title: text(row.title), ...(thumbnail ? { thumbnail } : {}) };
        }),
      };
    }, 120);
  }

  languages(anilistId: number, titles?: string[]): Promise<TokoLanguage[]> {
    return this.json('/api/v3/toko/languages', this.query(anilistId, titles), (input) => list(object(input).languages, 300).map((item) => {
      const row = object(item);
      const language = text(row.language, 64);
      const label = text(row.label, 100);
      if (!language || !label || !['audio', 'subtitle'].includes(String(row.type))) return invalid();
      return { language, label, type: row.type as 'audio' | 'subtitle' };
    }), 120);
  }

  /** Playback and torrent lookups require an explicit permission, checked before any request. */
  private episodeQuery(anilistId: number, episode: number, titles?: string[]): URLSearchParams {
    if (!this.config.contentAuthorized || !this.config.allowedProviders.length
      || !(this.config.allowedMediaHosts.length || this.config.allowedStreamDomains?.length || this.config.trustProviderMedia)) {
      throw new ApiError(503, 'TOKO_UNAUTHORIZED', 'Nenhuma fonte autorizada foi configurada para reprodução no Toko.');
    }
    if (!Number.isFinite(episode) || episode <= 0 || episode > 100_000) throw new ApiError(400, 'INVALID_EPISODE', 'Episódio inválido.');
    const params = this.query(anilistId, titles);
    params.set('episode', String(episode));
    params.set('maxRetries', '0');
    params.set('timeoutMs', String(Math.max(250, this.config.timeoutMs - 250)));
    return params;
  }

  private parseSources(value: unknown): TokoStream[] {
    return list(value, 2_000).map((item): TokoStream => {
      const row = object(item);
      const url = text(row.url, 8_192);
      const type = text(row.type, 30);
      if (!url || !type) return invalid();
      const headers = responseHeaders(row.headers);
      return {
        url, type,
        providerKey: text(row.providerKey, 150) ?? '',
        providerName: text(row.providerName, 150) ?? text(row.source, 150) ?? '',
        quality: text(row.quality, 50),
        audioLanguage: text(row.audioLanguage, 64),
        requiresHeaders: Object.keys(headers).length > 0,
        ...(Object.keys(headers).length ? { headers } : {}),
        subtitles: (row.subtitles === undefined ? [] : list(row.subtitles, 100)).map((track) => {
          const subtitle = object(track);
          const subtitleUrl = text(subtitle.url, 8_192) ?? text(subtitle.file, 8_192);
          if (!subtitleUrl) return invalid();
          return {
            url: subtitleUrl,
            label: text(subtitle.label, 100) ?? 'Legenda sem identificação',
            language: text(subtitle.language, 64) ?? 'und',
            ...(subtitle.format !== undefined ? { format: text(subtitle.format, 30) ?? 'unsupported' } : {}),
            default: subtitle.default === true,
            ...(subtitle.headers ? { headers: responseHeaders(subtitle.headers) } : {}),
          };
        }),
      };
    });
  }

  /** The installed bundle's inventory; only the local extension host offers it. */
  providers(): Promise<TokoProviderInfo[]> {
    if (this.apiMode !== 'extension-host') return Promise.resolve([]);
    return this.json('/api/v3/toko/providers', new URLSearchParams(), input => list(object(input).providers, 500).flatMap(item => {
      const row = object(item);
      const name = text(row.name, 80), kind = text(row.kind, 20);
      return name && kind && PROVIDER_NAME.test(name) ? [{ name, kind }] : [];
    }), 300);
  }

  /** One provider per request, so a slow source never delays the others. */
  providerStreams(provider: string, anilistId: number, episode: number, titles?: string[], refresh = false): Promise<TokoStreamResponse> {
    if (!PROVIDER_NAME.test(provider)) throw new ApiError(400, 'INVALID_PROVIDER', 'Provedor inválido.');
    const params = this.episodeQuery(anilistId, episode, titles);
    params.set('timeoutMs', String(Math.max(250, Math.min(20_000, this.config.timeoutMs - 250))));
    return this.json(`/api/v3/toko/providers/${provider}`, params, (input) => {
      const data = object(input);
      const sources = this.parseSources(data.sources);
      const status = text(data.status, 64) ?? 'unknown';
      if (!sources.length && ['error', 'timeout'].includes(status.toLowerCase())) {
        throw new ApiError(503, 'TOKO_UPSTREAM_UNAVAILABLE', 'Uma fonte de vídeo do Toko não respondeu agora. Tente novamente em instantes.');
      }
      return { sources, providerStatus: [{ provider, status }] };
    }, 30, '', refresh);
  }

  torrents(anilistId: number, episode: number, titles?: string[]): Promise<TokoTorrent[]> {
    const params = this.episodeQuery(anilistId, episode, titles);
    return this.json('/api/v3/toko/torrent', params, (input) => list(object(input).sources, 2_000).flatMap((item): TokoTorrent[] => {
      const row = object(item);
      const magnet = [text(row.magnetLink, 8_192), text(row.url, 8_192)].find(value => value && isMagnet(value));
      if (!magnet) return [];
      const amount = (value: unknown) => typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : undefined;
      return [{
        magnet,
        title: text(row.torrentTitle) ?? text(row.title) ?? 'Torrent sem nome',
        providerName: text(row.providerName, 150) ?? text(row.source, 150) ?? '',
        providerKey: text(row.providerKey, 150) ?? '',
        size: text(row.fileSize, 40), quality: text(row.quality, 50),
        seeders: amount(row.seeders), leechers: amount(row.leechers),
        language: text(row.audioLanguage, 16) ?? text(row.language, 64),
      }];
    }), 300);
  }

  streams(anilistId: number, episode: number, titles?: string[], refresh = false): Promise<TokoStreamResponse> {
    const params = this.episodeQuery(anilistId, episode, titles);
    // The verified API supports these bounded runner controls, but no provider filter.
    params.set('maxConcurrency', '2');
    return this.json('/api/v3/toko/stream', params, (input) => {
      const data = object(input);
      const sources = this.parseSources(data.sources);
      const providerStatus = (data.providerStatus === undefined ? [] : list(data.providerStatus, 500)).map((item) => {
        const row = object(item);
        return { provider: text(row.provider) ?? text(row.providerName) ?? 'toko', status: text(row.status, 64) ?? 'unknown' };
      });
      // The host returns HTTP 200 even when a configured resolver times out.
      // Do not cache that temporary failure as an episode with no media.
      if (!sources.length && providerStatus.some(({ provider, status }) =>
        this.config.allowedProviders.includes(normalizeProviderKey(provider)) && ['error', 'timeout'].includes(status.toLowerCase()))) {
        throw new ApiError(503, 'TOKO_UPSTREAM_UNAVAILABLE', 'Uma fonte de vídeo do Toko não respondeu agora. Tente novamente em instantes.');
      }
      return { sources, providerStatus };
    }, 30, '', refresh);
  }

  private requireContentProvider(provider: string): void {
    if (!this.config.contentAuthorized || !this.config.allowedProviders.includes(provider)) {
      throw new ApiError(503, 'TOKO_UNAUTHORIZED', 'Esta fonte não possui permissão de conteúdo configurada.');
    }
  }

  /** Available to future permitted adapters; never activated by catalog metadata alone. */
  async chapters(kind: 'manga' | 'novel', anilistId: number, permittedProvider: string, titles?: string[]): Promise<TokoChapterList> {
    this.requireContentProvider(permittedProvider);
    const result = await this.json(`/api/v3/toko/${kind}/chapters`, this.query(anilistId, titles), (input) => {
      const data = object(input);
      const chapterCount = count(this.apiMode === 'extension-host' ? data.count ?? data.chapterCount : data.chapterCount);
      const chapters = list(data.chapters, 40_000).map((item): TokoChapter => {
        const row = object(item);
        const chapterKey = text(row.chapterKey, 4_096);
        const provider = text(row.provider, 150);
        if (!chapterKey || !provider) return invalid();
        return {
          chapterKey, provider,
          providerChapterId: text(row.providerChapterId, 4_096),
          number: typeof row.number === 'number' ? String(row.number) : text(row.number, 64),
          title: text(row.title), language: text(row.language, 64),
          scanlator: text(row.scanlator), translator: text(row.translator),
        };
      });
      const providerStatus = data.providerStatus === undefined ? undefined : list(data.providerStatus, 500).map(value => {
        const item = object(value), provider = text(item.provider, 150), status = text(item.status, 64);
        if (!provider || !status) return invalid();
        return { provider, status, error: text(item.error, 500) };
      });
      return { chapters, chapterCount, partial: data.partial === true, providerStatus };
    // Long series listed by many sources are several megabytes of chapter rows.
    }, 120, '', false, 12_000_000);
    const permitted = result.chapters.filter(chapter => baseProvider(chapter.provider) === permittedProvider);
    // A chapter request must refer to a key actually issued by this provider's
    // listing, so this interface cannot turn a caller-supplied URL into a fetch.
    const now = Date.now();
    for (const [key, issued] of this.issuedChapters) if (issued.expiresAt <= now) this.issuedChapters.delete(key);
    for (const chapter of permitted) this.issuedChapters.set(JSON.stringify([kind, permittedProvider, chapter.chapterKey, anilistId]), { expiresAt: now + 600_000, anilistId, providerChapterId: chapter.providerChapterId });
    while (this.issuedChapters.size > 20_000) this.issuedChapters.delete(this.issuedChapters.keys().next().value!);
    return { chapters: permitted, chapterCount: permitted.length, partial: result.partial, providerStatus: result.providerStatus };
  }

  private chapterQuery(kind: 'manga' | 'novel', chapterKey: string, provider: string, anilistId?: number): URLSearchParams {
    this.requireContentProvider(provider);
    if (!chapterKey || chapterKey.length > 4_096 || this.apiMode === 'standalone' && (!chapterKey.startsWith(`${provider}:`) || chapterKey.length <= provider.length + 1)) {
      throw new ApiError(400, 'INVALID_CHAPTER_KEY', 'Identificador de capítulo inválido.');
    }
    const matching = [...this.issuedChapters.entries()].filter(([key, issued]) => {
      const [rowKind, rowProvider, rowKey] = JSON.parse(key) as string[];
      return rowKind === kind && rowProvider === provider && rowKey === chapterKey && (anilistId === undefined || issued.anilistId === anilistId) && issued.expiresAt > Date.now();
    });
    if (matching.length !== 1) throw new ApiError(400, 'UNKNOWN_CHAPTER_KEY', 'O capítulo deve ser obtido primeiro na listagem autorizada deste provedor e desta obra.');
    const issued = matching[0][1];
    const params = new URLSearchParams({ chapterKey, provider, stream: '0', anilistId: String(issued.anilistId) });
    if (issued.providerChapterId) params.set('providerChapterId', issued.providerChapterId);
    return params;
  }

  mangaPages(chapterKey: string, provider: string, anilistId?: number): Promise<TokoPage[]> {
    return this.json('/api/v3/toko/manga/pages', this.chapterQuery('manga', chapterKey, provider, anilistId), (input) => list(object(input).pages, 1_000).map((item) => {
      const row = object(item);
      const imageUrl = text(row.imageUrl, 8_192);
      if (!imageUrl) return invalid();
      const rawHeaders = row.headers === undefined || row.headers === null ? {} : object(row.headers);
      if (Object.keys(rawHeaders).length > 12) return invalid();
      const headers: Record<string, string> = {};
      for (const [key, value] of Object.entries(rawHeaders)) {
        if (!/^[A-Za-z][A-Za-z0-9-]{0,63}$/.test(key) || typeof value !== 'string' || value.length > 2_048 || /[\r\n\0]/.test(value)) return invalid();
        headers[key] = value;
      }
      return { pageNumber: count(row.pageNumber, 1_000), imageUrl, requiresHeaders: Object.keys(headers).length > 0, ...(Object.keys(headers).length ? { headers } : {}) };
    }), 30);
  }

  novelContent(chapterKey: string, provider: string, anilistId?: number): Promise<TokoNovelContent> {
    return this.json('/api/v3/toko/novel/content', this.chapterQuery('novel', chapterKey, provider, anilistId), (input) => {
      const data = object(input);
      if (data.provider !== undefined && data.provider !== null && !(typeof data.provider === 'string' && baseProvider(data.provider) === provider)
        && !(this.apiMode === 'extension-host' && data.provider === this.namespace)) return invalid();
      return {
        title: text(data.title), provider,
        paragraphs: list(data.paragraphs, 10_000).map((item) => {
          const row = object(item);
          const paragraph = text(row.text, 100_000);
          if (paragraph === undefined) return invalid();
          return { index: count(row.index), text: paragraph };
        }),
      };
    }, 120);
  }
}
