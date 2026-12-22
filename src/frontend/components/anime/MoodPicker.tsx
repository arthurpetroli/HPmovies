import { useRef, useState } from 'react';
import { Bookmark, Check, Coffee, Dices, Ghost, Heart, HeartCrack, Laugh, Play, Star, Wand2, Zap } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { CatalogAnime } from '../../../shared/providers';
import { catalogService } from '../../services/catalog';
import { libraryService, useLibrary } from '../../services/library';
import { useSynopsis } from '../../services/synopsis';
import { genreLabel } from '../filters/genreLabels';
import { AnimeWatchLink } from './AnimeWatchLink';
import './moodPicker.css';

const moods: Array<{ genre: string; label: string; icon: LucideIcon }> = [
  { genre: 'Action', label: 'Adrenalina', icon: Zap },
  { genre: 'Comedy', label: 'Dar risada', icon: Laugh },
  { genre: 'Drama', label: 'Me emocionar', icon: HeartCrack },
  { genre: 'Fantasy', label: 'Outro mundo', icon: Wand2 },
  { genre: 'Romance', label: 'Um romance', icon: Heart },
  { genre: 'Horror', label: 'Um arrepio', icon: Ghost },
  { genre: 'Slice of Life', label: 'Relaxar', icon: Coffee },
];

/** One of the first pages of the most popular titles: well known, but not always the same. */
const randomPage = () => 1 + Math.floor(Math.random() * 3);

function shuffle<T>(items: T[]) {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}

function Pick({ anime, onAgain }: { anime: CatalogAnime; onAgain: () => void }) {
  const { list } = useLibrary();
  const saved = list.some(entry => entry.anime.id === anime.id);
  const synopsis = useSynopsis(anime.description, anime.title);
  const facts = [anime.year, anime.episodeCount != null && anime.format !== 'MOVIE' ? `${anime.episodeCount} episódios` : undefined, anime.format === 'MOVIE' ? 'Filme' : undefined].filter(Boolean);
  return <article className="mood-pick">
    <AnimeWatchLink anime={anime} className="mood-pick-poster" aria-label={`Assistir ${anime.title}`} tabIndex={-1}><img src={anime.poster} alt="" decoding="async" /></AnimeWatchLink>
    <div className="mood-pick-copy">
      <h3>{anime.title}</h3>
      <p className="mood-pick-meta">{anime.score != null && <span className="mood-pick-score"><Star size={14} fill="currentColor" aria-hidden="true" />{(anime.score / 10).toFixed(1)}</span>}{facts.map(value => <span key={String(value)}>{value}</span>)}{anime.genres.slice(0, 2).map(genre => <span key={genre}>{genreLabel(genre)}</span>)}</p>
      {synopsis.text && <p className="mood-pick-synopsis">{synopsis.text}</p>}
      <div className="mood-pick-actions">
        <AnimeWatchLink anime={anime} className="button-primary"><Play size={17} fill="currentColor" aria-hidden="true" />Assistir agora</AnimeWatchLink>
        <button type="button" className="button-secondary" onClick={onAgain}><Dices size={17} aria-hidden="true" />Sortear outro</button>
        <button type="button" className="mood-pick-save" onClick={() => libraryService.toggle(anime)} aria-pressed={saved} aria-label={saved ? 'Na minha lista' : 'Adicionar à minha lista'} title={saved ? 'Remover da minha lista' : 'Adicionar à minha lista'}>{saved ? <Check size={20} aria-hidden="true" /> : <Bookmark size={20} aria-hidden="true" />}</button>
      </div>
    </div>
  </article>;
}

/** "O que assistir hoje?": escolha um clima e o catálogo sorteia uma história ainda não vista. */
export function MoodPicker({ samples }: { samples: CatalogAnime[] }) {
  const [mood, setMood] = useState('');
  const [pick, setPick] = useState<CatalogAnime>();
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const queue = useRef<CatalogAnime[]>([]);
  const request = useRef(0);

  const load = async (genre: string) => {
    const current = ++request.current;
    setStatus('loading');
    try {
      const result = await catalogService.search({ genre, sort: 'popular', page: randomPage() });
      if (current !== request.current) return;
      const known = new Set([...libraryService.getHistory().map(entry => entry.anime?.id), ...libraryService.getList().map(entry => entry.anime.id)]);
      const fresh = result.items.filter(anime => anime.poster && !known.has(anime.id));
      const pool = shuffle(fresh.length ? fresh : result.items.filter(anime => anime.poster));
      const [first, ...rest] = pool;
      queue.current = rest;
      setPick(first);
      setStatus(first ? 'ready' : 'error');
    } catch {
      if (current === request.current) setStatus('error');
    }
  };
  const choose = (genre: string) => { setMood(genre); setPick(undefined); queue.current = []; void load(genre); };
  const again = () => {
    const [first, ...rest] = queue.current;
    if (!first) { void load(mood); return; }
    queue.current = rest;
    setPick(first);
  };
  const backdrop = pick?.banner;

  return <section className="mood-picker" aria-labelledby="mood-title">
    {backdrop && <img key={backdrop} className="mood-backdrop" src={backdrop} alt="" aria-hidden="true" />}
    <div className="mood-intro">
      <h2 id="mood-title">Não sabe o que assistir?</h2>
      <p>Escolha o clima. O HPmovies sorteia uma história que ainda não está na sua lista.</p>
      <div className="mood-options" role="group" aria-label="Escolha o clima">
        {moods.map(({ genre, label, icon: Icon }) => <button type="button" key={genre} aria-pressed={mood === genre} onClick={() => choose(genre)}><Icon size={17} aria-hidden="true" />{label}</button>)}
      </div>
    </div>
    <div className="mood-result" aria-live="polite">
      {status === 'ready' && pick ? <Pick key={pick.id} anime={pick} onAgain={again} />
        : <div className="mood-deck" data-shuffling={status === 'loading'}>
          {samples.slice(0, 3).map(anime => <img key={anime.id} src={anime.poster} alt="" loading="lazy" decoding="async" />)}
          <p>{status === 'loading' ? 'Sorteando…' : status === 'error' ? 'Não deu para sortear agora. Escolha outro clima ou tente de novo.' : 'Seu sorteio aparece aqui.'}</p>
        </div>}
    </div>
  </section>;
}
