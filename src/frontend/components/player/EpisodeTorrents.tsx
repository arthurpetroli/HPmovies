import { useState } from 'react';
import { Loader2, Magnet } from 'lucide-react';
import type { TorrentRelease } from '../../../shared/providers';
import { episodeTorrents } from '../../services/streaming';

const FIRST_RESULTS = 8;
// WebViews anteriores ao Chrome 81 não têm DisplayNames; sem a guarda a página inteira falharia.
const languageNames = typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames(['pt-BR'], { type: 'language' }) : undefined;
function languageLabel(code: string | undefined): string {
  if (!code || !/^[a-z]{2,3}(?:-[a-z0-9]{2,8})?$/i.test(code)) return '';
  return languageNames ? languageNames.of(code) ?? '' : code.toUpperCase();
}

/** Pelo endereço da rede (HTTP, sem contexto seguro) o navegador não expõe `navigator.clipboard`. */
function copyText(text: string): Promise<void> {
  if (navigator.clipboard) return navigator.clipboard.writeText(text);
  const field = document.createElement('textarea');
  field.value = text;
  field.readOnly = true;
  field.style.cssText = 'position:fixed;opacity:0';
  document.body.appendChild(field);
  field.select();
  const copied = document.execCommand('copy');
  field.remove();
  return copied ? Promise.resolve() : Promise.reject(new Error('CLIPBOARD_UNAVAILABLE'));
}

/** Magnet links only: the download happens in the viewer's own torrent program, on demand. */
export function EpisodeTorrents({ animeId, episode, titles }: { animeId: string; episode: number; titles: string[] }) {
  const [result, setResult] = useState<{ loading: boolean; items?: TorrentRelease[]; error?: string }>({ loading: false });
  const [copied, setCopied] = useState('');
  const [showAll, setShowAll] = useState(false);
  const search = () => {
    setResult({ loading: true });
    episodeTorrents(animeId, episode, titles).then(
      items => setResult({ loading: false, items }),
      (error: unknown) => setResult({ loading: false, error: error instanceof Error ? error.message : 'Não foi possível buscar torrents.' }),
    );
  };
  const copy = (magnet: string) => {
    void copyText(magnet).then(() => setCopied(magnet), () => setCopied(''));
  };
  const items = result.items ?? [];

  return <section className="watch-torrents" aria-labelledby="watch-torrents-title">
    <h2 id="watch-torrents-title">Torrents deste episódio</h2>
    <p>Abrem no seu programa de torrent, como o qBittorrent. O HPmovies não baixa nada; ao baixar, seu IP fica visível para os outros participantes. Os resultados vêm de indexadores públicos: confira o nome antes.</p>
    <button type="button" className="button-secondary" onClick={search} disabled={result.loading}>
      {result.loading ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <Magnet size={15} aria-hidden="true" />}
      {result.loading ? 'Buscando torrents…' : result.items || result.error ? 'Buscar novamente' : 'Buscar torrents'}
    </button>
    {result.error && <p role="alert">{result.error}</p>}
    {result.items && <p role="status">{items.length ? `${items.length} torrent(s), do mais semeado para o menos.` : 'Nenhum torrent encontrado para este episódio.'}</p>}
    {items.length > 0 && <ul>
      {(showAll ? items : items.slice(0, FIRST_RESULTS)).map((item, index) => <li key={`${index}:${item.magnet}`}>
        <div>
          <span>{item.title}</span>
          <small>{[item.providerName, item.size, item.seeders === undefined ? '' : `${item.seeders} semeadores`, languageLabel(item.language)].filter(Boolean).join(' · ')}</small>
        </div>
        <div className="watch-torrents-actions">
          <a className="button-secondary" href={item.magnet} aria-label={`Abrir magnet: ${item.title}`}>Abrir</a>
          <button type="button" className="button-ghost" onClick={() => copy(item.magnet)} aria-label={`Copiar link magnet: ${item.title}`}>{copied === item.magnet ? 'Copiado' : 'Copiar'}</button>
        </div>
      </li>)}
    </ul>}
    <span className="sr-only" role="status">{copied ? 'Link magnet copiado.' : ''}</span>
    {!showAll && items.length > FIRST_RESULTS && <button type="button" className="button-ghost" onClick={() => setShowAll(true)}>Mostrar todos os {items.length}</button>}
  </section>;
}
