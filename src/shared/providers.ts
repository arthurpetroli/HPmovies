export interface CatalogAnime {
  id: string;
  title: string;
  titleOriginal?: string;
  titleNative?: string;
  /** Alternative titles; only the adult catalog requests them, for source matching. */
  synonyms?: string[];
  studios?: string[];
  /** Number of AniList users who have this title on a list, not a ranking. */
  popularity?: number;
  countryOfOrigin?: string;
  startDate?: { year?: number; month?: number; day?: number };
  endDate?: { year?: number; month?: number; day?: number };
  trailer?: { id: string; site: 'youtube' | 'dailymotion'; thumbnail?: string };
  characters?: Array<{ id: string; name: string; image?: string; role?: string }>;
  season?: string;
  poster: string;
  banner?: string;
  description?: string;
  score?: number;
  year?: number;
  format?: string;
  status?: string;
  genres: string[];
  episodeCount?: number;
  /** Episodes already aired while a title is releasing (AniList next airing number - 1). */
  airedEpisodes?: number;
  duration?: number;
  relations?: Array<{ relation: string; anime: CatalogAnime }>;
  recommendations?: CatalogAnime[];
  externalLinks?: Array<{ site: string; url: string }>;
}

export interface CatalogQuery {
  season?: 'WINTER' | 'SPRING' | 'SUMMER' | 'FALL';
  search?: string;
  genre?: string;
  year?: number;
  format?: string;
  sort?: 'popular' | 'score' | 'trending' | 'newest';
  status?: string;
  page?: number;
}

export interface CatalogPage {
  items: CatalogAnime[];
  page: number;
  hasNextPage: boolean;
  total?: number;
}

export interface CatalogHome {
  trending: CatalogAnime[];
  popular: CatalogAnime[];
  airing: CatalogAnime[];
  topRated: CatalogAnime[];
  upcoming: CatalogAnime[];
}

/** Original airing metadata from the catalog; this is not a playable episode. */
export interface AnimeAiring {
  id: string;
  airingAt: number;
  episode: number;
  anime: CatalogAnime;
}

export interface CatalogSchedule {
  start: number;
  end: number;
  items: AnimeAiring[];
  truncated?: boolean;
}

export interface AnimeCatalogProvider {
  home(): Promise<CatalogHome>;
  search(query: CatalogQuery): Promise<CatalogPage>;
  details(id: string): Promise<CatalogAnime>;
  genres(): Promise<string[]>;
  schedule?(start: number, end: number): Promise<CatalogSchedule>;
}

export interface StreamSubtitle {
  format?: 'vtt' | 'srt' | 'ass';
  id: string;
  url: string;
  label: string;
  language: string;
  kind?: 'subtitles' | 'captions';
  default?: boolean;
  machineTranslated?: boolean;
  /** Opaque server offer bound to this existing subtitle, never a remote URL. */
  translationToken?: string;
  /** Explains why a manual subtitle cannot currently use the optional local translator. */
  translationMessage?: string;
}

export interface AutomaticSubtitleJob {
  id: string;
  state: 'pending' | 'complete' | 'failed';
  subtitle?: StreamSubtitle;
  message?: string;
}

export interface StreamSource {
  url: string;
  type: 'hls' | 'mp4';
  label?: string;
  height?: number;
  providerId?: string;
  providerName?: string;
  quality?: string;
  audioLanguage?: string;
  subtitles?: StreamSubtitle[];
  available?: boolean;
}

export interface StreamingEpisode {
  id: string;
  title: string;
  number?: number;
  thumbnail?: string;
  duration?: number;
  available?: boolean;
}

export interface Playback {
  episode: StreamingEpisode;
  sources: StreamSource[];
  subtitles: StreamSubtitle[];
  audioLanguages: string[];
  intro?: { start: number; end: number };
  ending?: { start: number; end: number };
  nextEpisodeId?: string;
  previousEpisodeId?: string;
  expiresAt?: string;
  attribution?: { label: string; url: string; license: string };
  isDemo: boolean;
  diagnostics?: ProviderDiagnostic[];
  /** Some sources were still answering; request the episode again with `complete=1`. */
  pendingSources?: boolean;
}

/** A magnet link for the viewer's own BitTorrent client. */
export interface TorrentRelease {
  magnet: string;
  title: string;
  providerName: string;
  providerKey: string;
  size?: string;
  quality?: string;
  seeders?: number;
  leechers?: number;
  language?: string;
}

export interface StreamingAvailability {
  available: boolean;
  episodes: StreamingEpisode[];
  message?: string;
  state?: ProviderState;
  diagnostics?: ProviderDiagnostic[];
  /** The list came from catalog metadata because no source index answered; media is checked per episode. */
  catalogFallback?: boolean;
}

export interface AnimeStreamingProvider {
  episodes(animeId: string, titles?: string[]): Promise<StreamingAvailability>;
  playback(episodeId: string, titles?: string[], refresh?: boolean): Promise<Playback>;
}

export type ProviderState = 'available' | 'unavailable' | 'checking' | 'empty' | 'unauthorized' | 'connection_error';

export interface ProviderDiagnostic {
  id: string;
  name: string;
  enabled: boolean;
  state: ProviderState;
  technicalAvailable: boolean;
  authorized: boolean;
  checkedAt: string;
  message: string;
  capabilities: string[];
}

/** A permitted, direct playback source after external provider normalization. */
export interface StreamingSource extends StreamSource {
  providerId: string;
  providerName: string;
  subtitles: StreamSubtitle[];
  available: boolean;
}
