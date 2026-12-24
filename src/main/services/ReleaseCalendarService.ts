/**
 * ReleaseCalendarService — one month of upcoming releases in the user's country:
 * - movies premiering on streaming platforms or released digitally (and in cinemas or on disc, on request),
 *   most popular first, plus every movie on the wishlist (TMDB). Movies with no digital date in the
 *   user's country yet are listed on their US date, marked as such: TMDB's data outside the US is thin
 * - new episodes of the shows in the library (TMDB)
 * - new series on streaming platforms (TMDB) and season/series premieres (Trakt)
 *
 * TMDB requests are cached for 24 h by TMDBService; the assembled month for an hour here.
 */

import { getDatabase } from '../database/getDatabase'
import { getTMDBService } from './TMDBService'
import { WatchlistSyncService } from './WatchlistSyncService'
import { fetchJSON } from './utils/httpClient'
import { releaseCountry } from '../../shared/regions'
import type { CalendarEntry, CalendarOptions } from '../../shared/calendar'

const MAX_PAGES = 5 // 20 titles per discover page
const CACHE_MS = 60 * 60 * 1000

interface ReleaseDates {
  results: Array<{ iso_3166_1: string; release_dates: Array<{ type: number; release_date: string; note?: string }> }>
}
interface MovieRef { id: number; title: string; year?: number; posterUrl: string | null }
interface EpisodeRef { season_number: number; episode_number: number; name?: string; air_date: string | null }
interface ShowRef { id: number; name: string; posterUrl: string | null; platform?: string; inLibrary: boolean; libraryTitle?: string }
type EpisodeBrief = { season_number: number; air_date?: string | null } | null | undefined
export interface TraktPremiere {
  first_aired: string
  episode: { season: number }
  show: { title: string; year?: number; network?: string | null; ids: { tmdb?: number | null } }
}

const pad = (n: number) => String(n).padStart(2, '0')
/** YYYY-MM-DD in local time (the server's TZ) */
const localDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

const yearOf = (date?: string): number | undefined => (date ? parseInt(date.slice(0, 4), 10) || undefined : undefined)

/**
 * A movie's entries for `month` (YYYY-MM) from its release dates in `country`.
 * TMDB release types: 2/3 = theatrical, 4 = digital (the note names the platform: "Netflix"…),
 * 5 = physical (the note names the formats: "4K Ultra HD / Blu-ray / DVD").
 * What `country` lacks this month comes from `fallbackCountry`, marked: digital and physical, never cinema.
 */
export function movieEntries(
  movie: MovieRef, releaseDates: ReleaseDates, country: string, month: string, options: CalendarOptions, inLibrary: boolean,
  fallbackCountry?: string
): CalendarEntry[] {
  const local = releasesIn(movie, releaseDates, country, month, options, inLibrary)
  if (!fallbackCountry || fallbackCountry === country) return local
  const abroad = releaseDates.results.find(r => r.iso_3166_1 === fallbackCountry)?.release_dates ?? []
  // Digital: only a first release there, as an earlier one means an old movie moving between platforms.
  // Physical reissues stay: a new 4K disc of an old movie is a real release.
  const digital = !local.some(e => e.kind === 'platform' || e.kind === 'digital')
    && !abroad.some(r => r.type === 4 && r.release_date.slice(0, 7) < month)
  const physical = options.physical === true && !local.some(e => e.kind === 'physical')
  const extra = releasesIn(movie, releaseDates, fallbackCountry, month, { physical }, inLibrary)
    .filter(e => (e.kind === 'physical' ? physical : digital))
  return [...local, ...extra.map(e => ({ ...e, country: fallbackCountry }))]
}

function releasesIn(
  movie: MovieRef, releaseDates: ReleaseDates, country: string, month: string, options: CalendarOptions, inLibrary: boolean
): CalendarEntry[] {
  const releases = releaseDates.results.find(r => r.iso_3166_1 === country)?.release_dates ?? []
  const entries = new Map<string, CalendarEntry>()
  for (const r of releases) {
    const date = r.release_date.slice(0, 10)
    const note = r.note?.trim() || undefined
    const kind = r.type === 4 ? (note ? 'platform' : 'digital')
      : (r.type === 2 || r.type === 3) && options.cinema ? 'cinema'
      : r.type === 5 && options.physical ? 'physical'
      : null
    if (!kind || !date.startsWith(month) || entries.has(`${kind}:${date}`)) continue
    entries.set(`${kind}:${date}`, {
      date, kind, mediaType: 'movie', tmdbId: movie.id, title: movie.title, year: movie.year,
      platform: kind === 'platform' ? note : undefined,
      detail: kind === 'cinema' || kind === 'physical' ? note : undefined,
      posterUrl: movie.posterUrl, inLibrary,
    })
  }
  return [...entries.values()]
}

/** A show's episodes airing in `month`, one entry per day and season (a whole season dropped at once: "S2 E1–E8") */
export function episodeEntries(show: ShowRef, episodes: EpisodeRef[], month: string): CalendarEntry[] {
  const groups = new Map<string, EpisodeRef[]>()
  for (const e of episodes) {
    if (!e.air_date?.startsWith(month)) continue
    const key = `${e.air_date}|${e.season_number}`
    groups.set(key, [...(groups.get(key) ?? []), e])
  }
  return [...groups.values()].map(eps => {
    eps.sort((a, b) => a.episode_number - b.episode_number)
    const first = eps[0]
    const last = eps[eps.length - 1]
    const detail = eps.length === 1
      ? `S${first.season_number} E${first.episode_number}${first.name ? ` · ${first.name}` : ''}`
      : `S${first.season_number} E${first.episode_number}–E${last.episode_number}`
    return {
      date: first.air_date!, kind: 'episode', mediaType: 'tv', tmdbId: show.id, title: show.name, detail,
      platform: show.platform, posterUrl: show.posterUrl, inLibrary: show.inLibrary,
      seasonNumber: first.season_number, libraryTitle: show.libraryTitle,
    }
  })
}

/** Trakt season premieres in `month` (local time), minus the shows in `skip`; posters are filled in later */
export function premiereEntries(items: TraktPremiere[], month: string, skip: Set<number>): CalendarEntry[] {
  const seen = new Set<number>()
  return items.flatMap((p): CalendarEntry[] => {
    const id = p.show.ids.tmdb
    const date = localDay(new Date(p.first_aired))
    if (!id || skip.has(id) || seen.has(id) || !date.startsWith(month)) return []
    seen.add(id)
    const season = p.episode.season
    return [{
      date, kind: season === 1 ? 'series' : 'season', mediaType: 'tv', tmdbId: id, title: p.show.title, year: p.show.year,
      detail: season === 1 ? undefined : `Season ${season}`, platform: p.show.network || undefined, posterUrl: null, inLibrary: false,
      seasonNumber: season,
    }]
  })
}

export class ReleaseCalendarService {
  private cache = new Map<string, { at: number; entries: CalendarEntry[] }>()

  async getMonth(month: string, options: CalendarOptions = {}): Promise<CalendarEntry[]> {
    const db = getDatabase()
    const country = releaseCountry(db.getSetting('store_region'))
    const opts = { cinema: options.cinema === true, physical: options.physical === true }
    const key = `${month}|${country}|${opts.cinema}|${opts.physical}`
    const cached = this.cache.get(key)
    if (cached && Date.now() - cached.at < CACHE_MS) return cached.entries

    const [y, m] = month.split('-').map(Number)
    const first = `${month}-01`
    const last = `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`
    const library = db.getLibraryTmdbIds()
    const ownedMovies = new Map(library.movies.map(r => [Number(r.tmdbId), r.id]))
    const libraryShows = new Map(library.shows.map(r => [Number(r.tmdbId), r.title]))
    const ownedShows = new Set(libraryShows.keys())

    const results = await Promise.all([
      this.movies(country, first, last, month, opts, ownedMovies),
      this.libraryEpisodes(first, month, libraryShows),
      this.newSeries(country, first, last, ownedShows)
        .then(async series => [...series, ...await this.premieres(y, m, month, new Set([...ownedShows, ...series.map(s => s.tmdbId)]))]),
    ])
    const entries = results.flat().sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title))
    this.cache.set(key, { at: Date.now(), entries })
    return entries
  }

  /** First page plus up to MAX_PAGES - 1 more, in parallel */
  private async pages<T>(fetchPage: (page: string) => Promise<{ results: T[]; total_pages: number }>): Promise<T[]> {
    const firstPage = await fetchPage('1')
    const more = Math.min(firstPage.total_pages, MAX_PAGES) - 1
    const rest = await Promise.all(Array.from({ length: Math.max(more, 0) }, (_, i) => fetchPage(String(i + 2))))
    return [firstPage, ...rest].flatMap(p => p.results)
  }

  private async movies(country: string, first: string, last: string, month: string, options: CalendarOptions, owned: Map<number, number>): Promise<CalendarEntry[]> {
    const tmdb = getTMDBService()
    const found = new Map<number, MovieRef>()
    const fallback = country === 'US' ? undefined : 'US'
    const searches = [
      [country, '4'], ...(options.cinema ? [[country, '2|3']] : []), ...(options.physical ? [[country, '5']] : []),
      ...(fallback ? [[fallback, '4'], ...(options.physical ? [[fallback, '5']] : [])] : []),
    ]
    for (const [region, types] of searches) {
      const movies = await this.pages(page => tmdb.discoverMoviesRaw({
        region, with_release_type: types, 'release_date.gte': first, 'release_date.lte': last,
        sort_by: 'popularity.desc', include_adult: 'false', page,
      }))
      for (const mv of movies) {
        found.set(mv.id, { id: mv.id, title: mv.title, year: yearOf(mv.release_date), posterUrl: tmdb.buildImageUrl(mv.poster_path, 'w300') })
      }
    }
    // Wishlist movies too, however obscure
    for (const w of getDatabase().getWishlistItems({ status: 'active', limit: 500 })) {
      const id = Number(w.tmdb_id)
      if (w.media_type === 'movie' && id && !found.has(id)) found.set(id, { id, title: w.title, year: w.year, posterUrl: w.poster_url ?? null })
    }

    const perMovie = await Promise.all([...found.values()].map(async mv => {
      try {
        const libraryId = owned.get(mv.id)
        return movieEntries(mv, await tmdb.getMovieReleaseDates(String(mv.id)), country, month, options, libraryId !== undefined, fallback)
          .map(e => (libraryId === undefined ? e : { ...e, libraryId }))
      } catch {
        return []
      }
    }))
    return perMovie.flat()
  }

  private async libraryEpisodes(first: string, month: string, shows: Map<number, string>): Promise<CalendarEntry[]> {
    const tmdb = getTMDBService()
    const perShow = await Promise.all([...shows].map(async ([id, libraryTitle]) => {
      try {
        const show = await tmdb.getTVShowDetails(String(id)) as Awaited<ReturnType<typeof tmdb.getTVShowDetails>> & {
          next_episode_to_air?: EpisodeBrief
          last_episode_to_air?: EpisodeBrief
        }
        // Nothing upcoming and nothing aired since the start of the month: skip the season lookups
        if (!show.next_episode_to_air && (show.last_episode_to_air?.air_date ?? '') < first) return []
        const seasons = new Set([show.next_episode_to_air?.season_number, show.last_episode_to_air?.season_number]
          .filter((n): n is number => typeof n === 'number'))
        const episodes = (await Promise.all([...seasons].map(s => tmdb.getSeasonDetails(String(id), s)))).flatMap(s => s.episodes)
        return episodeEntries({
          id, name: show.name, posterUrl: tmdb.buildImageUrl(show.poster_path, 'w300'),
          platform: show.networks?.[0]?.name, inLibrary: true, libraryTitle,
        }, episodes, month)
      } catch {
        return []
      }
    }))
    return perShow.flat()
  }

  private async newSeries(country: string, first: string, last: string, owned: Set<number>): Promise<CalendarEntry[]> {
    const tmdb = getTMDBService()
    const shows = await this.pages(page => tmdb.discoverTVRaw({
      'first_air_date.gte': first, 'first_air_date.lte': last, watch_region: country,
      with_watch_monetization_types: 'flatrate', sort_by: 'popularity.desc', page,
    }))
    // Shows already in the library show up as episodes instead
    const fresh = shows.filter(s => !owned.has(s.id) && s.first_air_date >= first && s.first_air_date <= last)
    return Promise.all(fresh.map(async (s): Promise<CalendarEntry> => {
      let platform: string | undefined
      try { platform = (await tmdb.getTVShowDetails(String(s.id))).networks?.[0]?.name } catch { /* listed without it */ }
      return {
        date: s.first_air_date, kind: 'series', mediaType: 'tv', tmdbId: s.id, title: s.name, year: yearOf(s.first_air_date),
        platform, posterUrl: tmdb.buildImageUrl(s.poster_path, 'w300'), inLibrary: false, seasonNumber: 1,
      }
    }))
  }

  /** Season and series premieres from Trakt's calendar (US-centric, all networks), with TMDB posters */
  private async premieres(y: number, m: number, month: string, skip: Set<number>): Promise<CalendarEntry[]> {
    const tmdb = getTMDBService()
    // Trakt's days are UTC: start a day early so late-evening premieres on the 1st (local) are included
    const start = new Date(Date.UTC(y, m - 1, 0)).toISOString().slice(0, 10)
    const days = new Date(Date.UTC(y, m, 0)).getUTCDate() + 1
    let items: TraktPremiere[]
    try {
      items = await fetchJSON<TraktPremiere[]>(`https://api.trakt.tv/calendars/all/shows/premieres/${start}/${days}`, {
        params: { extended: 'full' }, timeoutMs: 15000,
        headers: { 'trakt-api-version': '2', 'trakt-api-key': WatchlistSyncService.TRAKT_CLIENT_ID, 'User-Agent': 'Totality/1.0' },
      })
    } catch {
      return [] // Trakt down: the TMDB parts still show
    }
    return Promise.all(premiereEntries(items, month, skip).map(async e => {
      try {
        const show = await tmdb.getTVShowDetails(String(e.tmdbId))
        return { ...e, posterUrl: tmdb.buildImageUrl(show.poster_path, 'w300'), platform: e.platform ?? show.networks?.[0]?.name }
      } catch {
        return e
      }
    }))
  }
}

let instance: ReleaseCalendarService | null = null

export function getReleaseCalendarService(): ReleaseCalendarService {
  instance ??= new ReleaseCalendarService()
  return instance
}
