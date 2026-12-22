import type {
  AnimeStreamingProvider, Playback, ProviderDiagnostic, ProviderState,
  StreamingAvailability, StreamingEpisode, StreamingSource, StreamSubtitle,
} from '../../../shared/providers.js';
import { ApiError } from '../config/apiError.js';
import { integrationsConfig, normalizeProviderKey } from '../config/integrations.js';
import type { TokoConfig } from '../config/integrations.js';
import { TokoHttpClient } from './toko-http.js';
import type { TokoEpisodeIndex, TokoStream } from './toko-http.js';
import { streamMediaGateway } from './stream-media.js';
import { isKnownSourceMismatch } from './source-mismatches.js';
import { detectSubtitleLanguage, subtitleLanguageLabel, unlabelledSubtitle } from './subtitle-language.js';

export interface TokoStreamingOptions {
  config?: TokoConfig;
  client?: TokoHttpClient;
  id?: string;
  name?: string;
  /** Fixtures may inject transport verification; production always probes scoped tickets. */
  probe?: (source: StreamingSource, signal: AbortSignal) => Promise<void>;
  probeBudgetMs?: number;
  /** Undefined means the file is not readable here, so its label is kept. */
  readSubtitle?: (url: string) => Promise<Uint8Array | undefined>;
}

/** Only explicit language metadata is trusted. A label such as "sub" is unknown. */
export function normalizeTokoLanguage(value: string | undefined): string {
  const explicitNames: Record<string, string> = {
    english: 'en', 'english(cr english)': 'en', 'english(cc)': 'en', 'english(forced)': 'en', japanese: 'ja',
    'japanese(sdh)': 'ja', 'japanese(forced)': 'ja',
    arabic: 'ar', german: 'de', french: 'fr', indonesian: 'id', italian: 'it', korean: 'ko',
    malay: 'ms', polish: 'pl', thai: 'th', turkish: 'tr', vietnamese: 'vi',
    spanish: 'es', 'spanish(latin american)': 'es-419', 'spanish(latin america)': 'es-419',
    'spanish(european)': 'es-ES', 'spanish(spain)': 'es-ES',
    'chinese(traditional)': 'zh-Hant', 'chinese(simplified)': 'zh-Hans',
    'portuguese(brazil)': 'pt-BR', 'portuguese(brazilian)': 'pt-BR', 'português(brasil)': 'pt-BR',
    'português brasileiro': 'pt-BR', 'portuguese(portugal)': 'pt-PT', 'português(portugal)': 'pt-PT',
    'portuguese(cr portuguese(brazil))': 'pt-BR',
    'portuguese(cr portuguese)': 'pt',
    'portuguese(-português(brasil))': 'pt-BR',
    'portuguese(-portuguese(brazil))': 'pt-BR', 'portuguese(-portugues(brasil))': 'pt-BR',
    'portuguese(-brazilian)': 'pt-BR', 'brazilian portuguese': 'pt-BR',
    'portuguese(portuguese-brazilian[full])': 'pt-BR', 'portuguese(portuguese-brazilian)': 'pt-BR',
    'portuguese(portuguese-[full])': 'pt', 'portuguese(-european)': 'pt-PT',
    portuguese: 'pt', 'português': 'pt', 'portuguese 2': 'pt',
  };
  const supplied = (value ?? '').trim();
  const candidate = explicitNames[supplied.toLowerCase().replace(/\s*([()[\]-])\s*/g, '$1')] ?? supplied.replace(/_/g, '-');
  if (!/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i.test(candidate) || ['sub', 'dub'].includes(candidate.toLowerCase())) return 'und';
  try { return Intl.getCanonicalLocales(candidate)[0] ?? 'und'; } catch { return 'und'; }
}

/**
 * Exact hosts or explicit streaming DNS families. `anyPublicHost` is the operator's opt-in to
 * trust the allowed providers' CDNs; local names and literal addresses stay refused.
 */
export function permittedMediaUrl(raw: string, allowedHosts: string[], allowedStreamDomains: string[] = [], anyPublicHost = false): string | undefined {
  try {
    const url = new URL(raw);
    const hostname = url.hostname.toLowerCase();
    if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443') || url.hash) return undefined;
    const permitted = anyPublicHost || allowedHosts.includes(hostname) || allowedStreamDomains.some(domain => hostname === domain || hostname.endsWith(`.${domain}`));
    if (!permitted || !hostname.includes('.') ||
        /(?:^|\.)(?:localhost|local|internal|invalid|test|lan|home|onion|arpa)$/.test(hostname) ||
        /^\d+(?:\.\d+){3}$/.test(hostname) || hostname.includes(':')) return undefined;
    return url.toString();
  } catch { return undefined; }
}

export function normalizeTokoSource(source: TokoStream, config: TokoConfig, index = 0): StreamingSource | undefined {
  const providerId = normalizeProviderKey(source.providerKey || source.providerName);
  if (!config.contentAuthorized || !providerId || !config.allowedProviders.includes(providerId) || source.requiresHeaders && !source.headers) return undefined;
  if (source.type !== 'hls' && source.type !== 'mp4') return undefined;
  let url = permittedMediaUrl(source.url, config.allowedMediaHosts, config.allowedStreamDomains, config.trustProviderMedia);
  if (!url) return undefined;
  try { url = streamMediaGateway.issue(config, providerId, url, source.type, source.headers); }
  catch { return undefined; }
  const audioLanguage = normalizeTokoLanguage(source.audioLanguage);
  const subtitles = source.subtitles.flatMap((track, trackIndex): StreamSubtitle[] => {
    let subtitleUrl = permittedMediaUrl(track.url, config.allowedMediaHosts, config.allowedStreamDomains, config.trustProviderMedia);
    if (!subtitleUrl) return [];
    const inferred = /\.(srt|ass|ssa|vtt)$/i.exec(new URL(track.url).pathname)?.[1].toLowerCase();
    const suppliedFormat = track.format !== undefined ? track.format.trim().toLowerCase() : inferred ?? 'vtt';
    const format = suppliedFormat === 'ssa' ? 'ass' : suppliedFormat;
    if (!['vtt', 'srt', 'ass'].includes(format)) return [];
    // Trusted hosts are unknown CDNs: the gateway avoids browser CORS failures and direct requests to them.
    if (source.requiresHeaders || track.headers || config.trustProviderMedia) {
      try { subtitleUrl = streamMediaGateway.issue(config, providerId, subtitleUrl, 'subtitle', track.headers ?? source.headers); }
      catch { return []; }
    }
    return [{
      id: `toko-${providerId}-${index}-${trackIndex}`, url: subtitleUrl,
      label: track.label, language: normalizeTokoLanguage(track.language),
      kind: 'subtitles', default: track.default, format: format as StreamSubtitle['format'],
    }];
  });
  // Resolution is a provider label only; the HLS player discovers actual levels.
  return {
    providerId, providerName: source.providerName || providerId,
    url, type: source.type, label: [source.providerName || providerId, audioLanguage !== 'und' ? audioLanguage : undefined, source.quality].filter(Boolean).join(' · '),
    quality: source.quality, audioLanguage, subtitles, available: true,
  };
}

function errorState(error: unknown): ProviderState {
  if (error instanceof ApiError) {
    if (error.code === 'TOKO_UNAUTHORIZED') return 'unauthorized';
    if (error.code === 'TOKO_NOT_READY' || error.code === 'TOKO_DISABLED' || error.status === 404) return 'unavailable';
  }
  return 'connection_error';
}

export class TokoStreamingProvider implements AnimeStreamingProvider {
  readonly id: string;
  readonly name: string;
  readonly config: TokoConfig;
  readonly client: TokoHttpClient;
  private readonly probe: NonNullable<TokoStreamingOptions['probe']>;
  private readonly probeBudgetMs: number;
  private readonly readSubtitle: NonNullable<TokoStreamingOptions['readSubtitle']>;
  private readonly subtitleLanguages = new Map<string, string>();

  constructor(options: TokoStreamingOptions = {}) {
    this.id = options.id ?? 'toko';
    if (!['toko', 'tatakai'].includes(this.id)) throw new Error('Identidade de provedor inválida.');
    this.name = options.name ?? 'Toko externo';
    this.config = options.config ?? options.client?.config ?? integrationsConfig.toko;
    this.client = options.client ?? new TokoHttpClient(this.config);
    this.probe = options.probe ?? ((source, signal) => streamMediaGateway.probe(source.url, signal));
    this.readSubtitle = options.readSubtitle ?? (async url => {
      const token = /^\/api\/streaming\/media\/([^/?#]+)$/.exec(url)?.[1];
      return token ? (await streamMediaGateway.media(token)).bytes : undefined;
    });
    this.probeBudgetMs = Math.max(1, Math.min(8_000, options.probeBudgetMs ?? 8_000));
  }

  private get contentPermitted(): boolean {
    return this.config.contentAuthorized && this.config.allowedProviders.length > 0
      && (this.config.allowedMediaHosts.length > 0 || (this.config.allowedStreamDomains?.length ?? 0) > 0 || this.config.trustProviderMedia === true);
  }

  private status(state: ProviderState, technicalAvailable: boolean, message: string): ProviderDiagnostic {
    return {
      id: this.id, name: this.name, enabled: this.config.enabled,
      state, technicalAvailable, authorized: this.contentPermitted,
      checkedAt: new Date().toISOString(), message,
      capabilities: ['anime-streams', 'languages', 'episode-index', 'manga-http-contract', 'novel-http-contract'],
    };
  }

  async diagnostic(): Promise<ProviderDiagnostic> {
    if (!this.config.enabled) return this.status('unavailable', false, 'Adaptador para um servidor Toko separado (TOKO_ENABLED), não usado. O bundle .kai instalado roda no “Toko local”.');
    try {
      await this.client.ready();
      return this.contentPermitted
        ? this.status('available', true, 'Bundle do Toko disponível. Cada resultado ainda precisa corresponder ao provedor permitido e passar pela verificação do vídeo.')
        : this.status('unauthorized', true, 'Toko respondeu, mas nenhuma permissão completa de reprodução foi configurada. Saúde técnica não concede direitos de conteúdo.');
    } catch (error) {
      return this.status(errorState(error), false, error instanceof ApiError ? error.message : 'Falha ao verificar a disponibilidade do Toko.');
    }
  }

  async episodes(animeId: string, titles?: string[]): Promise<StreamingAvailability> {
    if (!/^[1-9]\d{0,9}$/.test(animeId) || Number(animeId) > 2_147_483_647) throw new ApiError(400, 'INVALID_ANIME_ID', 'Informe um identificador AniList válido.');
    const diagnostic = await this.diagnostic();
    if (diagnostic.state !== 'available') return { available: false, episodes: [], state: diagnostic.state, message: diagnostic.message, diagnostics: [diagnostic] };
    try {
      const index = await this.client.episodes(Number(animeId), titles);
      const indexed = [...new Map(index.episodes.map((episode) => [episode.number, episode])).values()].sort((a, b) => a.number - b.number);
      if (!indexed.length) {
        const empty = this.status('empty', true, 'O Toko está disponível, mas não retornou episódios para este título.');
        return { available: false, episodes: [], state: 'empty', message: empty.message, diagnostics: [empty] };
      }
      // A provider's episode index alone is not evidence of authorized playback.
      const first = indexed[0];
      // Keep a genuine source index visible even when its first video's CDN
      // fails. Other entries are resolved independently when selected.
      const probe = await this.firstPlayable(Number(animeId), first.number, titles)
        .catch(error => ({
          sources: [] as StreamingSource[], failureState: errorState(error),
          message: error instanceof ApiError ? error.message : undefined,
        }));
      const available = probe.sources.length > 0;
      const state = available ? 'available' : probe.failureState;
      const episodes: StreamingEpisode[] = indexed.map((episode) => ({
        id: `${this.id}:${animeId}:${episode.number}`, number: episode.number,
        title: episode.title || `Episódio ${episode.number}`,
        ...(episode.thumbnail ? { thumbnail: episode.thumbnail } : {}),
        // A failed initial check can be transient. Keep indexed entries open
        // for individual resolution rather than disabling their links.
        ...(episode.number === first.number && available ? { available: true } : {}),
      }));
      const message = available
        ? 'Fonte permitida confirmada para o primeiro episódio; os demais são verificados ao abrir o player.'
        : 'message' in probe && probe.message ? probe.message
        : state === 'unauthorized' ? 'Foram encontradas fontes técnicas, mas nenhuma atende às permissões de reprodução e acesso direto configuradas.'
          : state === 'connection_error' ? 'As fontes responderam, mas a verificação do manifesto e do primeiro trecho de vídeo falhou. Tente novamente ou escolha outra fonte.'
          : 'O índice contém episódios, mas não há mídia disponível no momento.';
      return { available, episodes, state, message, diagnostics: [this.status(state, true, message)] };
    } catch (error) {
      const state = errorState(error);
      const message = error instanceof ApiError ? error.message : 'Não foi possível consultar os episódios do Toko.';
      return { available: false, episodes: [], state, message, diagnostics: [this.status(state, state === 'unauthorized', message)] };
    }
  }

  /** Stream providers the operator allowed; empty when the host cannot list them. */
  async streamProviders(): Promise<string[]> {
    if (!this.config.enabled || !this.contentPermitted) return [];
    const listed = await this.client.providers();
    return listed.filter(item => item.kind === 'stream' && this.config.allowedProviders.includes(item.name)).map(item => item.name);
  }

  /** Availability needs one confirmed source, so the first provider delivering one settles it. */
  private async firstPlayable(anilistId: number, episode: number, titles?: string[]) {
    const providers = await this.streamProviders().catch(() => [] as string[]);
    if (providers.length < 2) return this.resolveSources(anilistId, episode, titles);
    try {
      return await Promise.any(providers.map(async provider => {
        const result = await this.resolveSources(anilistId, episode, titles, false, provider);
        if (!result.sources.length) throw result;
        return result;
      }));
    } catch (error) {
      const failures = (error as AggregateError).errors as unknown[];
      const states = failures.map(failure => failure && typeof failure === 'object' && 'failureState' in failure
        ? failure.failureState as ProviderState : errorState(failure));
      return {
        sources: [] as StreamingSource[],
        failureState: (['unauthorized', 'connection_error', 'unavailable'] as const).find(state => states.includes(state)) ?? 'empty' as ProviderState,
        message: failures.find((failure): failure is ApiError => failure instanceof ApiError)?.message,
      };
    }
  }

  private async resolveSources(anilistId: number, episode: number, titles?: string[], refresh = false, provider?: string) {
    const result = provider ? await this.client.providerStreams(provider, anilistId, episode, titles, refresh)
      : refresh ? await this.client.streams(anilistId, episode, titles, true)
        : await this.client.streams(anilistId, episode, titles);
    const eligible = result.sources.filter(source => !isKnownSourceMismatch({
      anilistId, episode, providerId: normalizeProviderKey(source.providerKey || source.providerName),
      audioLanguage: normalizeTokoLanguage(source.audioLanguage), type: source.type,
    }));
    // Embedded pages and torrents cannot play here: that is absence, not a permission problem.
    const direct = eligible.filter(source => source.type === 'hls' || source.type === 'mp4');
    const candidates = direct.flatMap((source, index) => {
      const normalized = normalizeTokoSource(source, this.config, index);
      return normalized ? [normalized] : [];
    });
    const confirmed = new Set<StreamingSource>(); let cursor = 0; const failures: unknown[] = [];
    const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), this.probeBudgetMs);
    const stopped = new Promise<never>((_resolve, reject) => controller.signal.addEventListener('abort', () => reject(new ApiError(504, 'STREAM_MEDIA_UNAVAILABLE', 'A verificação inicial do vídeo excedeu o tempo disponível.')), { once: true }));
    const worker = async () => {
      while (cursor < candidates.length && !controller.signal.aborted) {
        const source = candidates[cursor++];
        try { await Promise.race([this.probe(source, controller.signal), stopped]); confirmed.add(source); }
        catch (error) { failures.push(error); }
      }
    };
    try { await Promise.all([worker(), worker()]); }
    finally { clearTimeout(timer); }
    const sources = candidates.filter(source => confirmed.has(source));
    const failureState: ProviderState = !direct.length ? 'empty'
      : !candidates.length || failures.some(error => error instanceof ApiError && error.code === 'STREAM_MEDIA_NOT_PERMITTED') ? 'unauthorized' : 'connection_error';
    return { sources, returnedSources: direct.length, failureState };
  }

  /** Tracks without a trustworthy label are read and named by their dialogue. */
  private async identifySubtitles(sources: StreamingSource[]): Promise<StreamingSource[]> {
    const queue = [...new Map(sources.flatMap(source => source.subtitles ?? [])
      .filter(track => unlabelledSubtitle(track) && !this.subtitleLanguages.has(track.url)).map(track => [track.url, track])).values()].slice(0, 24);
    const unreadable = new Set(queue.map(track => track.url));
    const worker = async () => {
      for (let track = queue.shift(); track; track = queue.shift()) {
        try {
          const bytes = await this.readSubtitle(track.url);
          // A direct URL is not fetched here; its provider label is kept.
          if (bytes) this.subtitleLanguages.set(track.url, detectSubtitleLanguage(new TextDecoder().decode(bytes), track.format) ?? 'und');
          unreadable.delete(track.url);
        } catch { /* Stays unidentified. */ }
      }
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([Promise.all([worker(), worker(), worker(), worker()]), new Promise(resolve => { timer = setTimeout(resolve, 4_000); })]);
    clearTimeout(timer);
    queue.length = 0;
    while (this.subtitleLanguages.size > 500) this.subtitleLanguages.delete(this.subtitleLanguages.keys().next().value!);
    return sources.map(source => !source.subtitles ? source : { ...source, subtitles: source.subtitles.map(track => {
      const language = !unlabelledSubtitle(track) ? undefined : this.subtitleLanguages.get(track.url) ?? (unreadable.has(track.url) ? 'und' : undefined);
      return language ? { ...track, language, label: subtitleLanguageLabel(language) } : track;
    }) });
  }

  async playback(episodeId: string, titles?: string[], refresh = false, provider?: string): Promise<Playback> {
    const prefix = `${this.id}:`;
    const token = episodeId.startsWith(prefix) ? episodeId.slice(prefix.length) : '';
    const match = /^([1-9]\d{0,9}):((?:0|[1-9]\d{0,5})(?:\.\d{1,3})?)$/.exec(token);
    if (!match || Number(match[1]) > 2_147_483_647 || Number(match[2]) <= 0 || Number(match[2]) > 100_000) throw new ApiError(400, 'INVALID_EPISODE_ID', 'Identificador de episódio Toko inválido.');
    if (!this.config.enabled) throw new ApiError(503, 'TOKO_DISABLED', 'A integração Toko está desativada.');
    if (!this.contentPermitted) throw new ApiError(503, 'TOKO_UNAUTHORIZED', 'Nenhuma fonte autorizada foi configurada para reprodução no Toko.');
    await this.client.ready();
    // A long series can require many index pages. Playback is confirmed by the
    // scoped media probes, so optional titles/neighbours must not delay it.
    // Keep the existing bounded, deduplicated index request running for the
    // sidebar and use its metadata when it finishes before the video sources.
    const episodeIndex: { value?: TokoEpisodeIndex } = {};
    void this.client.episodes(Number(match[1]), titles).then(
      value => { episodeIndex.value = value; },
      () => { /* An unavailable index does not invalidate verified media. */ },
    );
    const result = await this.resolveSources(Number(match[1]), Number(match[2]), titles, refresh, provider);
    if (!result.sources.length) {
      if (result.failureState === 'unauthorized') throw new ApiError(503, 'TOKO_UNAUTHORIZED', 'As fontes retornadas não atendem às permissões de domínio, provedor ou cabeçalhos configuradas.');
      if (result.returnedSources > 0) throw new ApiError(502, 'STREAM_MEDIA_UNAVAILABLE', 'Nenhuma fonte passou na verificação inicial de vídeo. Reabra o episódio ou escolha outra fonte.');
      throw new ApiError(404, 'EPISODE_UNAVAILABLE', 'O Toko não encontrou mídia disponível para este episódio.');
    }
    const sources = await this.identifySubtitles(result.sources);
    const subtitles = [...new Map(sources.flatMap((source) => source.subtitles ?? []).map((track) => [`${track.url}:${track.language}`, track])).values()];
    subtitles.sort((a, b) => Number(b.language === 'pt-BR') - Number(a.language === 'pt-BR'));
    const indexed = [...new Map((episodeIndex.value?.episodes ?? []).map((episode) => [episode.number, episode])).values()].sort((a, b) => a.number - b.number);
    const position = indexed.findIndex((episode) => episode.number === Number(match[2]));
    const previous = position > 0 ? indexed[position - 1] : undefined;
    const next = position >= 0 ? indexed[position + 1] : undefined;
    return {
      episode: { id: episodeId, title: indexed[position]?.title || `Episódio ${match[2]}`, number: Number(match[2]), available: true,
        ...(indexed[position]?.thumbnail ? { thumbnail: indexed[position].thumbnail } : {}),
      },
      sources, subtitles,
      audioLanguages: [...new Set(sources.map((source) => source.audioLanguage).filter((language): language is string => !!language && language !== 'und'))],
      isDemo: false,
      ...(previous ? { previousEpisodeId: `${this.id}:${match[1]}:${previous.number}` } : {}),
      ...(next ? { nextEpisodeId: `${this.id}:${match[1]}:${next.number}` } : {}),
      diagnostics: [{ ...this.status('available', true, 'Manifesto e primeiro trecho de vídeo verificados por uma fonte e domínio de mídia permitidos.'),
        ...(provider ? { id: `${this.id}:${provider}`, name: `${this.name} · ${provider}` } : {}) }],
    };
  }
}
