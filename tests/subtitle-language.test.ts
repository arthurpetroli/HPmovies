import { describe, expect, it, vi } from 'vitest';
import { loadIntegrationsConfig } from '../src/aniwatch-apis/src/config/integrations.js';
import { detectSubtitleLanguage, unlabelledSubtitle } from '../src/aniwatch-apis/src/providers/subtitle-language.js';
import { TokoHttpClient, type TokoStream } from '../src/aniwatch-apis/src/providers/toko-http.js';
import { TokoStreamingProvider } from '../src/aniwatch-apis/src/providers/toko.js';

// Original sentences written for these fixtures.
const srt = (...lines: string[]) => lines.map((line, index) => `${index + 1}\n00:00:0${index},000 --> 00:00:0${index},900\n${line}\n`).join('\n');
const portuguese = srt('Você não precisa fazer isso agora.', 'Eu sei, mas ela está esperando por nós.', 'Então vamos embora antes que escureça.');

describe('subtitle language taken from the dialogue', () => {
  it.each([
    ['pt', portuguese],
    ['en', srt('You do not have to do this now.', 'I know, but she is waiting for us.', 'Then we should leave before it gets dark.')],
    ['es', srt('No tienes que hacer esto ahora.', 'Ya lo sé, pero ella nos está esperando.', 'Entonces vámonos antes de que oscurezca.')],
    ['fr', srt('Tu ne dois pas faire ça maintenant.', 'Je sais, mais elle nous attend encore.', 'Alors partons avant que la nuit tombe.')],
    ['id', srt('Kamu tidak perlu melakukan ini sekarang.', 'Aku tahu, tapi dia sedang menunggu kita.', 'Kalau begitu ayo pergi sebelum gelap.')],
    ['ar', srt('ليس عليك أن تفعل هذا الآن.', 'أعرف ذلك، لكنها تنتظرنا منذ وقت طويل.', 'إذن لنذهب قبل أن يحل الظلام.')],
    ['ur', srt('تمہیں یہ ابھی کرنے کی ضرورت نہیں ہے۔', 'مجھے معلوم ہے، لیکن وہ ہمارا انتظار کر رہی ہے۔', 'تو پھر اندھیرا ہونے سے پہلے چلتے ہیں۔')],
    ['ru', srt('Тебе не нужно делать это сейчас.', 'Я знаю, но она нас всё ещё ждёт.', 'Тогда пойдём, пока не стемнело.')],
    ['hi', srt('तुम्हें यह अभी करने की ज़रूरत नहीं है।', 'मुझे पता है, लेकिन वह हमारा इंतज़ार कर रही है।', 'तो अंधेरा होने से पहले चलते हैं।')],
    ['zh', srt('你现在不必这样做，我们还有很多时间。', '我知道，可是她一直在外面等着我们回去。', '那我们趁天还没有黑赶快出发吧，别让她担心。')],
    ['ja', srt('今はそんなことをしなくてもいいんだよ。', 'わかってる、でも彼女が私たちを待っているの。', 'じゃあ暗くなる前に一緒に出かけよう。')],
  ])('recognises %s', (language, text) => expect(detectSubtitleLanguage(text, 'srt')).toBe(language));

  it('stays undecided with too little or unrecognised text', () => {
    expect(detectSubtitleLanguage(srt('Ah!', 'Oh?'), 'srt')).toBeUndefined();
    expect(detectSubtitleLanguage(srt('Zorblax quintar velomis drakon peluvin ostragar menkoli tarvus.'), 'srt')).toBeUndefined();
    expect(detectSubtitleLanguage('not a subtitle')).toBeUndefined();
  });

  it('only second-guesses labels that say nothing', () => {
    expect(['Subtitle', 'Subtitle 2', '', 'Legenda sem identificação'].every(label => unlabelledSubtitle({ label, language: 'en' }))).toBe(true);
    expect(unlabelledSubtitle({ label: 'English', language: 'und' })).toBe(true);
    expect(unlabelledSubtitle({ label: 'English (signs)', language: 'en' })).toBe(false);
  });

  it('renames mislabelled tracks during playback and leaves named or direct ones alone', async () => {
    const track = (file: string, label = 'Subtitle') => ({ url: `https://media.example.org/${file}.srt`, label, language: 'en', default: false });
    const sources: TokoStream[] = [{ url: 'https://media.example.org/episode.mp4', type: 'mp4', providerKey: 'moviebox', providerName: 'MovieBox', audioLanguage: 'en', requiresHeaders: false,
      subtitles: [track('translated'), track('broken'), track('named', 'English'), track('direct')] }];
    const config = loadIntegrationsConfig({ TOKO_ENABLED: 'true', TOKO_API_URL: 'http://127.0.0.1:8099', TOKO_RETRIES: '0',
      TOKO_CONTENT_AUTHORIZED: 'true', TOKO_ALLOWED_PROVIDERS: 'moviebox', TOKO_ALLOWED_STREAM_DOMAINS: 'media.example.org' }).toko;
    const json = (data: unknown) => new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } });
    const client = new TokoHttpClient(config, { fetcher: (async (raw: string) => {
      const path = new URL(raw).pathname;
      if (path === '/api/v3/health') return json({ ok: true, toko: true, service: 'toko-api' });
      return json(path.endsWith('/index/episodes') ? { provider: 'moviebox', episodeCount: 1, episodes: [{ number: 1 }] } : { sources });
    }) as typeof fetch });
    const readSubtitle = vi.fn(async (url: string) => {
      if (url.includes('broken')) throw new Error('unreachable');
      return url.includes('direct') ? undefined : new TextEncoder().encode(portuguese);
    });
    const provider = new TokoStreamingProvider({ client, probe: async () => {}, readSubtitle });
    const playback = await provider.playback('toko:42:1');
    expect(playback.sources[0].subtitles?.map(item => [item.language, item.label])).toEqual([
      ['pt', 'Português (detectado)'], ['und', 'Idioma não identificado'], ['en', 'English'], ['en', 'Subtitle'],
    ]);
    expect(playback.subtitles.some(item => item.language === 'pt')).toBe(true);
    expect(readSubtitle).not.toHaveBeenCalledWith(expect.stringContaining('named'));
  });
});
