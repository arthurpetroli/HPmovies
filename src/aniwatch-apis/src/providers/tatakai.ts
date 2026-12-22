import type { AnimeStreamingProvider, Playback, ProviderDiagnostic, StreamingAvailability } from '../../../shared/providers.js';
import { ApiError } from '../config/apiError.js';
import { namesSexualisedMinors } from './adult-safety.js';
import { integrationsConfig } from '../config/integrations.js';
import type { TatakaiConfig, TokoConfig } from '../config/integrations.js';
import { baseProvider, TokoHttpClient } from './toko-http.js';
import type { TokoTorrent } from './toko-http.js';
import { TokoStreamingProvider } from './toko.js';
import type { TokoStreamingOptions } from './toko.js';

interface TatakaiOptions { client?: TokoHttpClient; probe?: TokoStreamingOptions['probe'] }

/** The documented local extension host from Tatakai, rather than its unrelated public website API. */
export class TatakaiStreamingProvider implements AnimeStreamingProvider {
  readonly client: TokoHttpClient;
  readonly contentConfig: TokoConfig;
  private readonly adapter: TokoStreamingProvider;

  constructor(readonly config: TatakaiConfig = integrationsConfig.tatakai, options: TatakaiOptions = {}) {
    this.contentConfig = {
      enabled: config.enabled,
      baseUrl: config.baseUrl ?? 'http://127.0.0.1:8099',
      timeoutMs: config.timeoutMs ?? 8000,
      retries: config.retries ?? 0,
      contentAuthorized: config.contentAuthorized ?? false,
      allowedProviders: config.allowedProviders ?? [],
      allowedMediaHosts: config.allowedMediaHosts ?? [],
      allowedStreamDomains: config.allowedStreamDomains ?? [],
      allowedRequestOrigins: config.allowedRequestOrigins ?? [],
      trustProviderMedia: config.trustProviderMedia ?? false,
    };
    this.client = options.client ?? new TokoHttpClient(this.contentConfig, { apiMode: 'extension-host', namespace: config.namespace ?? 'toko' });
    this.adapter = new TokoStreamingProvider({ client: this.client, config: this.contentConfig, id: 'tatakai', name: 'Toko local', probe: options.probe });
  }

  async diagnostic(): Promise<ProviderDiagnostic> {
    const base: ProviderDiagnostic = {
      id: 'tatakai', name: 'Toko local', enabled: this.config.enabled,
      state: 'unavailable', technicalAvailable: false,
      authorized: this.contentConfig.contentAuthorized && this.contentConfig.allowedProviders.length > 0,
      checkedAt: new Date().toISOString(),
      message: 'Host de extensões Tatakai desativado.', capabilities: ['extension-host'],
    };
    if (!this.config.enabled) return base;
    // A legacy URL without a declared namespace is not a verified content contract.
    if (!this.config.namespace) return { ...base, state: 'unauthorized', message: 'Configure o host local e um namespace de extensão compatível; api.tatakai.me não é o host de conteúdo.' };
    try {
      const health = await this.client.health();
      base.technicalAvailable = health.ok;
      if (!health.ok) return { ...base, message: 'O host de extensões não está saudável.' };
      if (!health.toko) return { ...base, message: `O host Tatakai está ativo, mas não possui uma extensão compatível no namespace “${this.config.namespace}”. Configure um pacote local confiável para fornecer conteúdo.` };
      const stream = await this.adapter.diagnostic();
      return { ...stream, id: 'tatakai', name: 'Toko local', technicalAvailable: true, capabilities: ['extension-host', 'anime-streams', 'manga-chapters', 'manga-pages', 'novel-chapters', 'novel-text'] };
    } catch (error) {
      return { ...base, state: 'connection_error', message: error instanceof ApiError ? error.message : 'Não foi possível conectar ao host local Tatakai.' };
    }
  }

  async episodes(animeId: string, titles?: string[]): Promise<StreamingAvailability> {
    const diagnostic = await this.diagnostic();
    if (diagnostic.state !== 'available') return { available: false, episodes: [], state: diagnostic.state, message: diagnostic.message, diagnostics: [diagnostic] };
    return this.adapter.episodes(animeId, titles);
  }

  async playback(episodeId: string, titles?: string[], refresh = false): Promise<Playback> {
    if (!this.config.enabled || !this.config.namespace) throw new ApiError(503, 'TATAKAI_UNAVAILABLE', 'Configure um host local Tatakai e seu namespace para resolver a reprodução.');
    return refresh ? this.adapter.playback(episodeId, titles, true) : this.adapter.playback(episodeId, titles);
  }

  /**
   * One lookup per allowed stream source, so each answers as soon as it can. The
   * aggregate request is kept when the host lists fewer than two.
   */
  async lookups(episodeId: string, titles?: string[], refresh = false): Promise<Promise<Playback>[]> {
    const providers = this.config.enabled && this.config.namespace ? await this.adapter.streamProviders().catch(() => [] as string[]) : [];
    const tasks = providers.length < 2
      ? [refresh ? this.playback(episodeId, titles, true) : this.playback(episodeId, titles)]
      : providers.map(provider => this.adapter.playback(episodeId, titles, refresh, provider));
    // Callers attach their handlers after this promise resolves.
    for (const task of tasks) task.catch(() => {});
    return tasks;
  }

  /** Magnet links for the viewer's own BitTorrent client; this server never joins a swarm. */
  async torrents(anilistId: number, episode: number, titles?: string[]): Promise<TokoTorrent[]> {
    if (!this.config.enabled || !this.config.namespace) throw new ApiError(503, 'TATAKAI_UNAVAILABLE', 'Configure um host local Tatakai e seu namespace para buscar torrents.');
    const results = await this.client.torrents(anilistId, episode, titles);
    return results.filter(item => this.contentConfig.allowedProviders.includes(baseProvider(item.providerKey || item.providerName)) && !namesSexualisedMinors(item.title))
      .sort((a, b) => (b.seeders ?? 0) - (a.seeders ?? 0)).slice(0, 60);
  }
}
