import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/aniwatch-apis/src/app';
import { SynopsisTranslator, synopsisSentences } from '../src/aniwatch-apis/src/providers/synopsis-translation';

/** Stands in for the local Argos service: marks every text as translated. */
const service = (translate: (text: string) => string = text => `PT ${text}`) => vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
  const { q } = JSON.parse(String(init?.body)) as { q: string[] };
  return new Response(JSON.stringify({ translatedText: q.map(translate) }), { headers: { 'content-type': 'application/json' } });
});
const synopsis = 'Gold Roger was known as the Pirate King. His last words revealed the treasure, One Piece.\n\nLuffy sets sail.';

describe('local synopsis translation', () => {
  it('translates sentence by sentence, keeps paragraphs and leaves the work title alone', async () => {
    const fetcher = service();
    const translator = new SynopsisTranslator({ enabled: true, fetcher: fetcher as typeof fetch });
    const result = await translator.translate(synopsis, ['One Piece']);
    expect(result).toEqual({ translated: true, text: 'PT Gold Roger was known as the Pirate King. PT His last words revealed the treasure, One Piece.\n\nPT Luffy sets sail.' });
    const sent = JSON.parse(String(fetcher.mock.calls[0][1]?.body)) as { q: string[]; source: string; target: string };
    expect(sent).toMatchObject({ source: 'en', target: 'pt' });
    expect(sent.q).toHaveLength(3);
    expect(sent.q[1]).not.toContain('One Piece');
    await translator.translate(synopsis, ['One Piece']);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('translates a sentence again when the protected title is lost', async () => {
    const fetcher = service(text => text.replace(/ZXQ\d/, 'algo'));
    const translator = new SynopsisTranslator({ enabled: true, fetcher: fetcher as typeof fetch });
    const result = await translator.translate('The pirates want to find One Piece before the navy does.', ['One Piece']);
    expect(result.text).toBe('The pirates want to find One Piece before the navy does.');
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('does not touch Portuguese text and reports an unavailable service', async () => {
    const fetcher = service();
    const translator = new SynopsisTranslator({ enabled: true, fetcher: fetcher as typeof fetch });
    const portuguese = 'Uma garota que não quer voltar para casa encontra um mundo com magia e uma nova família para ela.';
    await expect(translator.translate(portuguese)).resolves.toEqual({ text: portuguese, translated: false });
    expect(fetcher).not.toHaveBeenCalled();
    const offline = new SynopsisTranslator({ enabled: true, fetcher: (async () => { throw new TypeError('offline'); }) as typeof fetch });
    await expect(offline.translate(synopsis)).rejects.toMatchObject({ status: 503, code: 'SYNOPSIS_TRANSLATION_UNAVAILABLE' });
    await expect(new SynopsisTranslator({ enabled: false }).translate(synopsis)).rejects.toMatchObject({ status: 503 });
    expect(() => new SynopsisTranslator({ baseUrl: 'https://translator.example.com' })).toThrow('serviço local');
  });

  it('keeps every piece under the model limit', () => {
    const long = `${'word, '.repeat(400)}end. Another sentence follows.`;
    const parts = synopsisSentences(long);
    expect(parts.length).toBeGreaterThan(2);
    expect(parts.every(part => part.length <= 900)).toBe(true);
    expect(parts.join(' ')).toBe(long);
  });

  it('serves only this site and validates the request', async () => {
    const app = createApp({ synopsisTranslator: new SynopsisTranslator({ enabled: true, fetcher: service() as typeof fetch }) });
    const post = (body: string, headers: Record<string, string> = {}) => app.request('/api/translate/synopsis', { method: 'POST', body, headers: { 'content-type': 'application/json', ...headers } });
    const response = await post(JSON.stringify({ text: 'Luffy sets sail.' }), { origin: 'http://localhost:5173' });
    expect(response.status).toBe(200);
    expect((await response.json()).data).toEqual({ text: 'PT Luffy sets sail.', translated: true });
    expect((await post('{"text":"Luffy sets sail."}', { origin: 'https://evil.example' })).status).toBe(403);
    for (const body of ['not json', '{}', '{"text":1}', '{"text":"a","keep":"b"}', '{"text":"a","keep":[1]}']) expect((await post(body)).status).toBe(400);
    expect((await post(JSON.stringify({ text: 'a'.repeat(40_000) }))).status).toBe(413);
  });
});
