import type { Playback, StreamSubtitle } from '../../../shared/providers.js';
import { ApiError } from '../config/apiError.js';
import type { StremioAddonConfig } from './stremio.js';

/*
 * O addon Stremio local (filmes e séries) entrega o vídeo em 127.0.0.1, um endereço que só
 * existe neste PC. No celular e na TV ele aponta para o próprio aparelho, por isso a API
 * troca esses endereços por um caminho dela e busca a mídia aqui.
 */
const PREFIX = '/api/streaming/media/local';
/** Somente o relay assinado do addon: ele recusa endereços que não tenha emitido. */
const RELAY_PATH = /^hls-relay\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\.[A-Za-z0-9]+$/;
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]']);
const PLAYLIST_TYPES = new Set(['application/vnd.apple.mpegurl', 'application/x-mpegurl', 'audio/mpegurl', 'audio/x-mpegurl']);
/** Nada que o navegador possa executar é repassado com a origem do site. */
const MEDIA_TYPES = new Set(['video/mp2t', 'video/mp4', 'audio/mp4', 'audio/aac', 'audio/mpeg', 'application/octet-stream', 'binary/octet-stream', 'text/vtt']);
const MAX_PLAYLIST_BYTES = 8_000_000;
const HEADERS_TIMEOUT_MS = 35_000;

const unavailable = () => new ApiError(502, 'STREAM_MEDIA_UNAVAILABLE', 'A fonte não disponibilizou esta mídia. Escolha outra fonte ou tente novamente.');
const wholeFile = (contentRange: string | null) => {
  const match = /^bytes 0-(\d+)\/(\d+)$/.exec(contentRange ?? '');
  return !!match && Number(match[1]) + 1 === Number(match[2]);
};

async function playlistText(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) throw unavailable();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    size += part.value.byteLength;
    if (size > MAX_PLAYLIST_BYTES) { await reader.cancel(); throw unavailable(); }
    chunks.push(part.value);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  if (!text.startsWith('#EXTM3U')) throw unavailable();
  return text;
}

export class LocalRelay {
  private readonly origins = new Map<string, string>();
  private readonly fetcher: typeof fetch;

  constructor({ addons = [], allowLoopback = false, fetcher = fetch }: { addons?: StremioAddonConfig[]; allowLoopback?: boolean; fetcher?: typeof fetch } = {}) {
    this.fetcher = fetcher;
    if (!allowLoopback) return;
    for (const addon of addons) {
      // Uma configuração inválida já é recusada pelo provedor Stremio.
      if (addon?.authorized !== true || !/^[a-z][a-z0-9-]{0,63}$/.test(addon.id) || !URL.canParse(addon.manifestUrl)) continue;
      const url = new URL(addon.manifestUrl);
      if (LOOPBACK.has(url.hostname)) this.origins.set(addon.id, url.origin);
    }
  }

  private publicUrl(value: string): string {
    for (const [addon, origin] of this.origins) {
      const path = value.startsWith(`${origin}/`) ? value.slice(origin.length + 1) : '';
      if (RELAY_PATH.test(path)) return `${PREFIX}/${addon}/${path}`;
    }
    return value;
  }

  /** Aplicado a toda resposta de reprodução que sai da API. */
  playback<T extends Playback>(playback: T): T {
    if (!this.origins.size) return playback;
    const track = (item: StreamSubtitle) => ({ ...item, url: this.publicUrl(item.url) });
    return {
      ...playback,
      sources: playback.sources.map(source => ({ ...source, url: this.publicUrl(source.url), ...(source.subtitles ? { subtitles: source.subtitles.map(track) } : {}) })),
      subtitles: playback.subtitles.map(track),
    };
  }

  async media(addon: string, path: string, request: { method: 'GET' | 'HEAD'; range?: string; signal?: AbortSignal }): Promise<Response> {
    const origin = this.origins.get(addon);
    if (!origin || !RELAY_PATH.test(path)) throw new ApiError(404, 'STREAM_MEDIA_NOT_FOUND', 'Mídia não encontrada.');
    const controller = new AbortController();
    const abort = () => controller.abort();
    request.signal?.addEventListener('abort', abort, { once: true });
    const deadline = setTimeout(abort, HEADERS_TIMEOUT_MS);
    const send = (range?: string) => this.fetcher(`${origin}/${path}`, {
      method: request.method, redirect: 'error', signal: controller.signal, headers: range ? { Range: range } : {},
    });
    let upstream: Response;
    try {
      // O addon repete o Content-Length da CDN mesmo quando o arquivo veio comprimido, e entrega o
      // trecho cortado. Com Range, o fetch dele é obrigado a pedir sem compressão.
      upstream = await send(request.range ?? 'bytes=0-');
      if (!request.range && upstream.status === 206 && !wholeFile(upstream.headers.get('content-range'))) {
        await upstream.body?.cancel();
        upstream = await send();
      }
    } catch { throw unavailable(); }
    finally { clearTimeout(deadline); }
    const type = upstream.headers.get('content-type')?.split(';')[0].trim().toLowerCase() ?? '';
    const playlist = PLAYLIST_TYPES.has(type);
    if (![200, 206].includes(upstream.status) || !playlist && !MEDIA_TYPES.has(type)) {
      await upstream.body?.cancel();
      // A assinatura vale enquanto o addon estiver aberto; depois de reiniciar, é preciso consultar de novo.
      if (upstream.status === 403) throw new ApiError(404, 'STREAM_MEDIA_EXPIRED', 'Esta fonte expirou. Reabra o episódio.');
      throw unavailable();
    }
    const headers: Record<string, string> = { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff' };
    if (playlist) {
      // Os trechos listados também apontam para 127.0.0.1.
      const body = request.method === 'HEAD' ? null
        : (await playlistText(upstream)).split(`${origin}/hls-relay/`).join(`${PREFIX}/${addon}/hls-relay/`);
      return new Response(body, { status: 200, headers: { ...headers, 'Cache-Control': 'private, no-store' } });
    }
    // Quem não pediu um intervalo recebe o arquivo inteiro como resposta comum.
    const partial = upstream.status === 206 && request.range !== undefined;
    for (const name of ['Content-Length', 'Accept-Ranges', ...(partial ? ['Content-Range'] : [])]) {
      const value = upstream.headers.get(name);
      if (value) headers[name] = value;
    }
    return new Response(upstream.body, { status: partial ? 206 : 200, headers: { ...headers, 'Cache-Control': 'private, max-age=3600' } });
  }
}
