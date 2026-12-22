import type { StreamSubtitle } from '../../../shared/providers.js';
import { subtitleToVtt } from '../../../shared/subtitles.js';

/**
 * Some aggregators tag every track "en" and call it "Subtitle". When the label
 * says nothing, the dialogue itself decides the language.
 */
const SCRIPTS: ReadonlyArray<readonly [string, RegExp]> = [
  ['latin', /\p{Script=Latin}/gu], ['kana', /[\p{Script=Hiragana}\p{Script=Katakana}]/gu], ['zh', /\p{Script=Han}/gu],
  ['ko', /\p{Script=Hangul}/gu], ['ar', /\p{Script=Arabic}/gu], ['ru', /\p{Script=Cyrillic}/gu], ['hi', /\p{Script=Devanagari}/gu],
  ['bn', /\p{Script=Bengali}/gu], ['pa', /\p{Script=Gurmukhi}/gu], ['ta', /\p{Script=Tamil}/gu], ['te', /\p{Script=Telugu}/gu],
  ['th', /\p{Script=Thai}/gu], ['he', /\p{Script=Hebrew}/gu], ['el', /\p{Script=Greek}/gu],
];

/** Frequent words per Latin-script language. A word shared by several counts less. */
const WORDS: Readonly<Record<string, string>> = {
  en: 'the you and is are what to it of that this i we not have be your me my was',
  pt: 'que não uma você para com isso está mas por eu os um de do da em ele ela meu sua foi vai então',
  es: 'que no una usted para con eso está pero por yo los las un de del en él ella mi su fue entonces',
  fr: 'que ne pas une vous pour avec ça est mais je les des un de du il elle mon tu',
  de: 'der die das ich du ist nicht und ein eine zu mit auf für sie wir was',
  it: 'che non una per con questo è ma io gli le un di del il lei mio sono cosa',
  id: 'yang dan tidak ini itu aku kau saya kamu ada akan dengan untuk apa',
  fil: 'ang ng sa mga ako ka na hindi siya ito kung mo ko ay',
  vi: 'không là tôi bạn của và một có những đã sẽ được anh em',
  tr: 'bir bu ve ne için ben sen değil mi çok ama gibi',
  pl: 'nie to się jest że na w z do co jak tak ale mnie',
  nl: 'het een de ik je is niet dat en van wat we zijn',
};
const WEIGHTS = (() => {
  const owners = new Map<string, string[]>();
  for (const [language, words] of Object.entries(WORDS)) for (const word of words.split(' ')) owners.set(word, [...owners.get(word) ?? [], language]);
  return owners;
})();

const count = (text: string, pattern: RegExp) => text.match(pattern)?.length ?? 0;

export function detectSubtitleLanguage(input: string, format: NonNullable<StreamSubtitle['format']> = 'vtt'): string | undefined {
  let vtt: string;
  try { vtt = subtitleToVtt(input, format); } catch { return undefined; }
  const dialogue = vtt.split('\n').filter(line => line && !line.includes('-->') && !/^(?:WEBVTT|NOTE|STYLE|REGION|\d+$)/.test(line))
    .join(' ').replace(/<[^>]*>|\{[^}]*\}|\\[Nnh]/g, ' ');
  return detectTextLanguage(dialogue);
}

/** Same evidence for plain prose, such as a synopsis. */
export function detectTextLanguage(input: string): string | undefined {
  const dialogue = input.slice(0, 30_000).toLowerCase();
  const scripts = new Map(SCRIPTS.map(([name, pattern]) => [name, count(dialogue, pattern)]));
  const letters = [...scripts.values()].reduce((total, value) => total + value, 0);
  if (letters < 40) return undefined;
  const kana = scripts.get('kana')!;
  if (kana > (kana + scripts.get('zh')!) * 0.1 && kana + scripts.get('zh')! > letters / 2) return 'ja';
  const [script, size] = [...scripts].sort((a, b) => b[1] - a[1])[0];
  if (size < letters / 2) return undefined;
  if (script === 'ar') return count(dialogue, /[ٹڈڑےں]/g) > size * 0.01 ? 'ur' : count(dialogue, /[پچژگ]/g) > size * 0.02 ? 'fa' : 'ar';
  if (script === 'ru') return count(dialogue, /[іїєґ]/g) > size * 0.01 ? 'uk' : 'ru';
  if (script !== 'latin') return script === 'kana' ? 'ja' : script;
  const words = dialogue.match(/[\p{L}’']+/gu) ?? [];
  const scores = new Map<string, number>();
  for (const word of words) {
    const owners = WEIGHTS.get(word);
    if (owners) for (const language of owners) scores.set(language, (scores.get(language) ?? 0) + 1 / owners.length);
  }
  const [best, second] = [...scores].sort((a, b) => b[1] - a[1]);
  return best && best[1] >= words.length * 0.08 && best[1] >= (second?.[1] ?? 0) * 1.2 ? best[0] : undefined;
}

export function subtitleLanguageLabel(language: string): string {
  if (language === 'und') return 'Idioma não identificado';
  const name = new Intl.DisplayNames(['pt-BR'], { type: 'language' }).of(language) ?? language;
  return `${name.charAt(0).toLocaleUpperCase('pt-BR')}${name.slice(1)} (detectado)`;
}

export const unlabelledSubtitle = (track: Pick<StreamSubtitle, 'label' | 'language'>) => track.language === 'und'
  || /^(?:subtitles?|captions?|legendas?(?: sem identificação)?|unknown|default)?(?: \d+)?$/i.test(track.label.trim());
