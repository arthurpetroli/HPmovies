import { createHash } from 'node:crypto';
import { ApiError } from '../config/apiError.js';
import { loopbackServiceUrl } from './automatic-subtitles.js';
import { detectTextLanguage } from './subtitle-language.js';

export interface SynopsisTranslation { text: string; translated: boolean }
interface Options { enabled?: boolean; baseUrl?: string; fetcher?: typeof fetch; timeoutMs?: number }

export const SYNOPSIS_LIMIT = 6000;
const SENTENCE_LIMIT = 900;
const BATCH = 32; // limite de textos por pedido do serviço local
const CACHE_LIMIT = 400;

const unavailable = () => new ApiError(503, 'SYNOPSIS_TRANSLATION_UNAVAILABLE', 'A tradução local de sinopses está indisponível.');
// eslint-disable-next-line no-control-regex -- Deliberately remove control and bidi characters.
const clean = (value: string) => value.replace(/[\u0000-\u0008\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '');

function chunks(sentence: string): string[] {
  const parts: string[] = [];
  let rest = sentence;
  while (rest.length > SENTENCE_LIMIT) {
    const window = rest.slice(0, SENTENCE_LIMIT);
    const cut = Math.max(window.lastIndexOf('; '), window.lastIndexOf(', ')) + 1 || window.lastIndexOf(' ') + 1 || SENTENCE_LIMIT;
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}

/** One sentence at a time: the local model silently drops the end of long paragraphs. */
export function synopsisSentences(paragraph: string): string[] {
  return paragraph.split(/(?<=[.!?…]["”'’)\]]?)\s+(?=["“‘'([]?[\p{Lu}\p{N}])/u).flatMap(chunks);
}

/** The work's own title must not be translated ("One Piece" is not "uma peça"). */
function protect(sentence: string, titles: string[]) {
  return titles.reduce((text, title, index) => text.replaceAll(title, `ZXQ${index}`), sentence);
}

function restore(translated: string, masked: string, titles: string[]): string | undefined {
  let text = translated;
  for (const [index, title] of titles.entries()) {
    const token = `ZXQ${index}`;
    if (masked.split(token).length !== text.split(token).length) return undefined;
    text = text.replaceAll(token, title);
  }
  return text;
}

/** Synopses in Brazilian Portuguese, translated only by the local Argos service. */
export class SynopsisTranslator {
  private readonly enabled: boolean;
  private readonly baseUrl: string;
  private readonly fetcher: typeof fetch;
  private readonly timeout: number;
  private readonly cached = new Map<string, SynopsisTranslation>();
  private readonly pending = new Map<string, Promise<SynopsisTranslation>>();

  constructor(options: Options = {}) {
    this.enabled = options.enabled ?? process.env.AUTOMATIC_SUBTITLES_ENABLED !== 'false';
    this.baseUrl = loopbackServiceUrl(options.baseUrl ?? process.env.AUTOMATIC_SUBTITLES_URL ?? 'http://127.0.0.1:5000', 'AUTOMATIC_SUBTITLES_URL');
    this.fetcher = options.fetcher ?? fetch;
    this.timeout = options.timeoutMs ?? 20_000;
  }

  async translate(input: string, keep: string[] = []): Promise<SynopsisTranslation> {
    const text = clean(input.replace(/\r\n?/g, '\n')).trim();
    if (!text) return { text: '', translated: false };
    if (text.length > SYNOPSIS_LIMIT) throw new ApiError(400, 'SYNOPSIS_TOO_LARGE', 'A sinopse excede o limite da tradução.');
    // O modelo local só traduz do inglês; outros idiomas ficam como estão.
    const language = detectTextLanguage(text);
    if (language && language !== 'en') return { text, translated: false };
    if (!this.enabled) throw unavailable();
    const titles = [...new Set(keep.map(title => clean(title).trim()).filter(title => title.length >= 4 && title.length <= 200 && !title.includes('ZXQ')))]
      .sort((first, second) => second.length - first.length).slice(0, 5);
    const key = createHash('sha256').update(text).update('\0').update(titles.join('\0')).digest('hex');
    const cached = this.cached.get(key);
    if (cached) { this.cached.delete(key); this.cached.set(key, cached); return cached; }
    const running = this.pending.get(key);
    if (running) return running;
    if (this.pending.size >= 8) throw unavailable();
    const task = this.generate(text, titles).then(result => {
      this.cached.set(key, result);
      while (this.cached.size > CACHE_LIMIT) this.cached.delete(this.cached.keys().next().value!);
      return result;
    }).finally(() => this.pending.delete(key));
    this.pending.set(key, task);
    return task;
  }

  private async generate(text: string, titles: string[]): Promise<SynopsisTranslation> {
    const paragraphs = text.split(/\n+/).map(paragraph => paragraph.trim()).filter(Boolean).map(synopsisSentences);
    const sentences = paragraphs.flat();
    const masked = sentences.map(sentence => protect(sentence, titles));
    const results = (await this.request(masked)).map((value, index) => restore(value, masked[index], titles));
    // A sentence whose protected title did not survive is translated again without the mask.
    const retry = results.flatMap((value, index) => value === undefined ? [index] : []);
    if (retry.length) (await this.request(retry.map(index => sentences[index]))).forEach((value, position) => { results[retry[position]] = value; });
    let offset = 0;
    return { text: paragraphs.map(paragraph => results.slice(offset, offset += paragraph.length).join(' ')).join('\n\n'), translated: true };
  }

  private async request(texts: string[]): Promise<string[]> {
    const translated: string[] = [];
    try {
      for (let offset = 0; offset < texts.length; offset += BATCH) {
        const batch = texts.slice(offset, offset + BATCH);
        const response = await this.fetcher(`${this.baseUrl}/translate`, {
          method: 'POST', redirect: 'error', signal: AbortSignal.timeout(this.timeout),
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ q: batch, source: 'en', target: 'pt', format: 'text' }),
        });
        if (!response.ok) { await response.body?.cancel(); throw unavailable(); }
        const value = (await response.json() as { translatedText?: unknown }).translatedText;
        if (!Array.isArray(value) || value.length !== batch.length
          || value.some((item, index) => typeof item !== 'string' || !item.trim() || item.length > batch[index].length * 4 + 200)) throw unavailable();
        translated.push(...(value as string[]).map(item => clean(item).replace(/\s+/g, ' ').trim()));
      }
    } catch (error) { if (error instanceof ApiError) throw error; throw unavailable(); }
    return translated;
  }
}
