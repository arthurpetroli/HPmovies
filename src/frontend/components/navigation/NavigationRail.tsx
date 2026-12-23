import { useEffect } from 'react';
import type { LucideIcon } from 'lucide-react';
import { BookOpen, BookText, CalendarDays, ChevronLeft, ChevronRight, Compass, Film, Library, Menu, Monitor, Radio, Settings2, VenetianMask, X } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { BrandMark } from '../ui/Brand';
import { useAdultMode } from '../../services/adultMode';
import { isAndroidApp } from '../../services/tvNavigation';
import './navigationRail.css';

interface Destination { to: string; label: string; short: string; icon: LucideIcon; bar?: boolean }

/** `bar` marca os atalhos da barra inferior do celular; o restante vive na gaveta. O logo leva ao início. */
const destinations: Destination[] = [
  { to: '/explore', label: 'Explorar animes', short: 'Explorar', icon: Compass, bar: true },
  { to: '/cinema', label: 'Filmes e séries', short: 'Filmes', icon: Film, bar: true },
  { to: '/schedule', label: 'Agenda de lançamentos', short: 'Agenda', icon: CalendarDays, bar: true },
  { to: '/library', label: 'Minha lista', short: 'Lista', icon: Library, bar: true },
  { to: '/manga', label: 'Mangás', short: 'Mangás', icon: BookOpen },
  { to: '/novels', label: 'Light novels', short: 'Novels', icon: BookText },
];
/** Shown only after the person enabled adult content in Sua experiência. */
const adultDestination: Destination = { to: '/adult', label: 'Conteúdo adulto', short: 'Adulto', icon: VenetianMask };

/** Páginas que pertencem a um destino sem terem o mesmo endereço. */
const sections: Record<string, string[]> = {
  '/explore': ['/search', '/category/', '/genre/'],
  '/cinema': ['/cinema/'],
  '/manga': ['/manga/'],
  '/novels': ['/novel/'],
  '/adult': ['/adult/'],
};

const isCompactLayout = () => window.matchMedia('(max-width: 900px)').matches;

export function NavigationRail({ expanded, onToggle, onSettings }: { expanded: boolean; onToggle: () => void; onSettings: () => void }) {
  const { pathname } = useLocation();
  const adult = useAdultMode();
  const shown = adult.enabled ? [...destinations, adultDestination] : destinations;
  const activeDestination = (to: string) => pathname === to || !!sections[to]?.some(prefix => pathname.startsWith(prefix));
  useEffect(() => {
    if (!expanded) return;
    // Com um diálogo modal aberto (ex.: configurações), Escape fecha somente o diálogo.
    // preventDefault avisa o app de celular/TV que o "Voltar" já foi usado aqui.
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape' && !event.defaultPrevented && !document.querySelector('dialog[open]')) { event.preventDefault(); onToggle(); } };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [expanded, onToggle]);
  const closeDrawer = () => { if (expanded && isCompactLayout()) onToggle(); };
  const labels = (item: Pick<Destination, 'label' | 'short'>) => <><span className="rail-label">{item.label}</span><span className="rail-short" aria-hidden="true">{item.short}</span></>;
  return <>
    <aside className={`navigation-rail${expanded ? ' is-expanded' : ''}`} aria-label="Menu lateral">
      <Link to="/" className="rail-brand" aria-label="HPmovies — início" aria-current={pathname === '/' ? 'page' : undefined} onClick={closeDrawer}><BrandMark />{expanded && <span className="rail-wordmark">HP<span>movies</span></span>}</Link>
      <button type="button" className="rail-expand" aria-label={expanded ? 'Recolher navegação' : 'Expandir navegação'} aria-expanded={expanded} onClick={onToggle}>
        <span className="rail-expand-icon rail-expand-icon--desktop" aria-hidden="true">{expanded ? <ChevronLeft size={19} /> : <ChevronRight size={19} />}</span>
        <span className="rail-expand-icon rail-expand-icon--mobile" aria-hidden="true">{expanded ? <X size={22} /> : <Menu size={22} />}</span>
        {expanded && <span className="rail-expand-label">Recolher menu</span>}
        <span className="rail-short" aria-hidden="true">Menu</span>
      </button>
      <nav aria-label="Navegação lateral">
        {shown.map(({ to, label, short, icon: Icon, bar }) => <div className="rail-item" data-bar={bar ? 'true' : undefined} key={label}>
          <Link className="rail-link" to={to} aria-label={label} aria-current={activeDestination(to) ? 'page' : undefined} onClick={event => { if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) closeDrawer(); }}><Icon size={22} aria-hidden="true" />{labels({ label, short })}</Link>
        </div>)}
      </nav>
      <div className="rail-bottom">
        <Link className="rail-link" to="/providers" aria-label="Fontes e disponibilidade" onClick={closeDrawer}><Radio size={22} aria-hidden="true" /><span className="rail-label">Fontes e disponibilidade</span></Link>
        {/* O app Android trata este link especial para trocar o PC conectado. */}
        {isAndroidApp() && <a className="rail-link" href="hpmovies://server" aria-label="Conexão com o PC"><Monitor size={22} aria-hidden="true" /><span className="rail-label">Conexão com o PC</span></a>}
        <button type="button" className="rail-link" aria-label="Configurações" onClick={onSettings}><Settings2 size={22} aria-hidden="true" /><span className="rail-label">Configurações</span></button>
      </div>
    </aside>
    {expanded && <div className="rail-scrim" aria-hidden="true" onClick={onToggle} />}
  </>;
}
