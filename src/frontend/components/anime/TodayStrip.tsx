import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, Film } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { AnimeAiring } from '../../../shared/providers';
import { useCatalogRequest } from '../../hooks/useCatalogRequest';
import { scheduleService } from '../../services/schedule';
import { relativeAiring, scheduleDateKey, scheduleTime, scheduleWeek } from '../../services/scheduleDates';
import { AnimeWatchLink } from './AnimeWatchLink';
import './todayStrip.css';

function AiringCard({ item, now }: { item: AnimeAiring; now: number }) {
  const [failed, setFailed] = useState(false);
  const aired = item.airingAt * 1000 <= now;
  const time = scheduleTime(item.airingAt);
  const status = relativeAiring(item.airingAt, now);
  const content = <>
    <span className="today-poster" aria-hidden="true">{item.anime.poster && !failed ? <img src={item.anime.poster} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} /> : <Film size={22} />}</span>
    <span className="today-copy"><strong>{item.anime.title}</strong><span>Episódio {item.episode}</span><small>{status}</small></span>
  </>;
  const label = `${item.anime.title}, episódio ${item.episode}, ${time}. ${status}`;
  return <li className={`today-item${aired ? ' is-aired' : ''}`}>
    <time className="today-time" dateTime={new Date(item.airingAt * 1000).toISOString()}>{time}</time>
    {aired
      ? <AnimeWatchLink anime={item.anime} episodeNumber={item.episode} className="today-card" aria-label={`Assistir ${label}`}>{content}</AnimeWatchLink>
      : <Link to={`/anime/${encodeURIComponent(item.anime.id)}`} className="today-card" aria-label={label}>{content}</Link>}
  </li>;
}

/** Hoje como uma linha do tempo: o que já estreou, o agora e o que ainda vem. */
export function TodayStrip() {
  const [now, setNow] = useState(() => Date.now());
  const track = useRef<HTMLOListElement>(null);
  const marker = useRef<HTMLLIElement>(null);
  const [arrows, setArrows] = useState({ left: false, right: false });
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const week = scheduleWeek(now);
  const loader = useCallback(() => scheduleService.week(week.start, week.end), [week.start, week.end]);
  const { data, loading, error } = useCatalogRequest(`today:${week.start}`, loader);
  const today = week.days.find(day => day.key === scheduleDateKey(now));
  const start = today?.start ?? 0, end = today?.end ?? 0;
  const items = useMemo(() => (data?.items || []).filter(item => item.airingAt >= start && item.airingAt < end)
    .sort((first, second) => first.airingAt - second.airingAt || first.anime.title.localeCompare(second.anime.title, 'pt-BR')), [data, start, end]);
  const aired = items.filter(item => item.airingAt * 1000 <= now).length;

  useEffect(() => {
    const element = track.current;
    if (!element) return;
    const update = () => setArrows({ left: element.scrollLeft > 2, right: element.scrollLeft + element.clientWidth < element.scrollWidth - 2 });
    const observer = new ResizeObserver(update);
    observer.observe(element);
    element.addEventListener('scroll', update, { passive: true });
    update();
    return () => { observer.disconnect(); element.removeEventListener('scroll', update); };
  }, [items]);
  // Ao abrir, o "agora" fica à vista: um pouco do que já passou à esquerda.
  useLayoutEffect(() => {
    const element = track.current, current = marker.current;
    if (element && current) element.scrollLeft = Math.max(0, current.offsetLeft - element.clientWidth * .28);
  }, [items]);

  if (error || (!loading && !items.length)) return null;
  const scroll = (direction: number) => track.current?.scrollBy({ left: direction * track.current.clientWidth * .8, behavior: 'smooth' });
  return <section className="today-strip" aria-labelledby="today-title">
    <div className="section-heading">
      <div><h2 id="today-title">Hoje no ar</h2><p>No horário de Brasília. Nas fontes, o episódio pode demorar um pouco.</p></div>
      <div className="row-actions"><Link to="/schedule" className="text-link">Semana completa <ArrowRight size={15} aria-hidden="true" /></Link>
        <div className="carousel-arrows">
          <button type="button" className="icon-button" onClick={() => scroll(-1)} disabled={!arrows.left} aria-label="Estreias anteriores"><ChevronLeft size={19} aria-hidden="true" /></button>
          <button type="button" className="icon-button" onClick={() => scroll(1)} disabled={!arrows.right} aria-label="Próximas estreias"><ChevronRight size={19} aria-hidden="true" /></button>
        </div>
      </div>
    </div>
    {loading ? <div className="today-loading" aria-label="Carregando estreias de hoje">{Array.from({ length: 4 }, (_, index) => <span className="skeleton" key={index} />)}</div>
      : <ol ref={track} className="today-track scrollbar-hide" data-can-prev={arrows.left} data-can-next={arrows.right}>
        {items.slice(0, aired).map(item => <AiringCard key={item.id} item={item} now={now} />)}
        <li ref={marker} className="today-now" aria-label={`Agora são ${scheduleTime(Math.floor(now / 1000))}`}><span aria-hidden="true">Agora</span><time aria-hidden="true">{scheduleTime(Math.floor(now / 1000))}</time></li>
        {items.slice(aired).map(item => <AiringCard key={item.id} item={item} now={now} />)}
      </ol>}
  </section>;
}
