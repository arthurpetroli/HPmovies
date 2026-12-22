import type { CatalogAnime } from '../../shared/providers';
import type { WatchProgress } from './library';
import { cinemaForEpisode, stremioWatchIdentity } from './watchCinemaContext';

export function animeEpisodeNumber(progress: WatchProgress): number | undefined {
  const match = /^(?:toko|tatakai):[1-9]\d{0,8}:((?:0|[1-9]\d{0,5})(?:\.\d{1,3})?)$/.exec(progress.episodeId);
  const value = match ? Number(match[1]) : progress.episodeNumber;
  return typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 100000 ? value : undefined;
}

export function progressEpisodeLabel(progress: WatchProgress): string | undefined {
  const identity = stremioWatchIdentity(progress.episodeId);
  if (identity?.type === 'movie') return 'Filme';
  if (identity?.type === 'series') return `Temporada ${identity.season} · Episódio ${identity.episode}`;
  const episode = animeEpisodeNumber(progress);
  return episode === undefined ? undefined : `Episódio ${episode}`;
}

export function progressDisplayTitle(progress: WatchProgress): string {
  const cinema = cinemaForEpisode(progress.episodeId, progress.cinema);
  if (cinema) return cinema.title;
  if (progress.anime) return progress.anime.title;
  const identity = stremioWatchIdentity(progress.episodeId);
  if (!identity) return progress.title;
  const generic = /^(?:Filme\s*[·:-]\s*tt\d+|Episódio\s+\d+\s*[·:-]\s*temporada\s+\d+|stremio:.*|tt\d+)$/i.test(progress.title.trim());
  return generic || !progress.title.trim() ? identity.type === 'movie' ? 'Filme' : 'Série' : progress.title;
}

export function historyWatchLocation(progress: WatchProgress) {
  const cinema = cinemaForEpisode(progress.episodeId, progress.cinema);
  const identity = stremioWatchIdentity(progress.episodeId);
  const params = new URLSearchParams();
  if (identity) {
    params.set('cinema', identity.type);
    const title = progressDisplayTitle(progress);
    if (title !== 'Filme' && title !== 'Série') params.set('title', title);
  }
  return { to: `/watch/${encodeURIComponent(progress.episodeId)}${params.size ? `?${params}` : ''}`,
    state: { anime: progress.anime, cinema, resume: true },
  };
}

/** The next aired episode of an anime, only when the catalog shows that it exists. */
export function nextAiredEpisode(anime: CatalogAnime, episode: number): number | undefined {
  if (!Number.isInteger(episode)) return undefined;
  const next = episode + 1;
  if (anime.airedEpisodes !== undefined) return next <= anime.airedEpisodes ? next : undefined;
  if (anime.status === 'RELEASING' || anime.status === 'NOT_YET_RELEASED') return undefined;
  return anime.episodeCount !== undefined && next <= anime.episodeCount ? next : undefined;
}

export interface ContinueItem { progress: WatchProgress; anime?: CatalogAnime; next?: number }

/**
 * One card per work, newest first: resume the latest episode or, after finishing it,
 * offer the following one. `fresh` carries newer catalog data than the saved copy.
 */
export function continueWatchingItems(history: WatchProgress[], fresh: CatalogAnime[] = []): ContinueItem[] {
  const catalog = new Map(fresh.map(anime => [anime.id, anime]));
  const works = new Set<string>();
  return history.flatMap<ContinueItem>(progress => {
    if (!progress.completed && progress.currentTime <= 0) return [];
    const identity = stremioWatchIdentity(progress.episodeId);
    const key = progress.anime ? `anime:${progress.anime.id}` : identity ? `cinema:${identity.imdb}` : progress.episodeId;
    if (works.has(key)) return [];
    works.add(key);
    if (!progress.completed) return [{ progress }];
    const anime = progress.anime && !identity ? catalog.get(progress.anime.id) ?? progress.anime : undefined;
    const episode = animeEpisodeNumber(progress);
    const next = anime && episode !== undefined ? nextAiredEpisode(anime, episode) : undefined;
    return next === undefined ? [] : [{ progress, anime, next }];
  });
}
