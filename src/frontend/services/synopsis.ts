import { useEffect, useState } from 'react';
import { API_BASE_URL } from './http';

export interface Synopsis { text: string; translated: boolean }

const results = new Map<string, Synopsis>();
const pending = new Map<string, Promise<Synopsis>>();
let pausedUntil = 0;

async function request(text: string, keep: string[]): Promise<Synopsis> {
  const response = await fetch(`${API_BASE_URL}/translate/synopsis`, {
    method: 'POST', signal: AbortSignal.timeout(30_000),
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ text, keep }),
  });
  // Tradutor desligado: não insiste a cada cartão; tenta de novo em um minuto.
  if (response.status === 503) pausedUntil = Date.now() + 60_000;
  if (!response.ok) throw new Error('Tradução indisponível.');
  const value = (await response.json() as { data?: Partial<Synopsis> }).data;
  if (typeof value?.text !== 'string' || typeof value.translated !== 'boolean') throw new Error('Tradução indisponível.');
  return { text: value.text, translated: value.translated };
}

export function translateSynopsis(text: string, keep: string[]): Promise<Synopsis> {
  const known = results.get(text);
  if (known) return Promise.resolve(known);
  if (Date.now() < pausedUntil) return Promise.reject(new Error('Tradução indisponível.'));
  let running = pending.get(text);
  if (!running) {
    running = request(text, keep).then(value => {
      results.set(text, value);
      if (results.size > 200) results.delete(results.keys().next().value!);
      return value;
    }).finally(() => pending.delete(text));
    pending.set(text, running);
  }
  return running;
}

/** Sinopse em português quando o tradutor local está disponível; o texto original continua como reserva. */
export function useSynopsis(description: string | undefined, title?: string, enabled = true) {
  const [translation, setTranslation] = useState<{ source: string; value: Synopsis }>();
  useEffect(() => {
    if (!enabled || !description || results.has(description)) return;
    let active = true;
    translateSynopsis(description, title ? [title] : []).then(value => { if (active) setTranslation({ source: description, value }); }).catch(() => undefined);
    return () => { active = false; };
  }, [description, title, enabled]);
  const value = !description ? undefined : results.get(description) ?? (translation?.source === description ? translation.value : undefined);
  return { text: value?.text ?? description, translated: !!value?.translated };
}
