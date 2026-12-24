/**
 * ReleaseCalendarService — one month of upcoming releases in the user's country, from TMDB:
 * - movies premiering on streaming platforms or released digitally (and in cinemas, on request),
 *   most popular first, plus every movie on the wishlist
 * - new episodes of the shows in the library
 * - new series on streaming platforms
 *
 * TMDB requests are cached for 24 h by TMDBService; the assembled month for an hour here.
 */

import { getDatabase } from '../database/getDatabase'
import { getTMDBService } from './TMDBService'
import { releaseCountry } from '../../shared/regions'
import type { CalendarEntry, CalendarOptions } from '../../shared/calendar'

const MAX_PAGES = 5 // 20 titles per discover page
const CACHE_MS = 60 * 60 * 1000

interface ReleaseDates {
  results: Array<{ iso_3166_1: string; release_dates: Array<{ type: number; release_date: string; note?: string }> }>
}
interface MovieRef { id: number; title: string; year?: number; posterUrl: string | null }
interface EpisodeRef { season_number: number; episode_number: number; name?: string; air_date: string | null }
interface ShowRef { id: number; name: string; posterUrl: string | null; platform?: string; inLibrary: boolean }
type EpisodeBrief = { season_number: number; air_date?: string | null } | null | undefined

const yearOf = (date?: string): number | undefined => (date ? parseInt(date.slice(0, 4), 10) || undefined : undefined)

/**
 * A movie's entries for `month` (YYYY-MM) from its release dates in `country`.
 * TMDB release types: 2/3 = theatrical, 4 = digital (the note names the platform: "Netflix"…).
 */
export function movieEntries(
  movie: MovieRef, releaseDates: ReleaseDates, country: string, month: string, cinema: boolean, inLibrary: boolean
): CalendarEntry[] {
  const releases = releaseDates.results.find(r => r.iso_3166_1 === country)?.release_dates ?? []
  const entries = new Map<string, CalendarEntry>()
  for (const r of releases) {
    const date = r.release_date.slice(0, 10)
    const note = r.note?.trim() || undefined
    const kind = r.type === 4 ? (note ? 'platform' : 'digital') : (r.type === 2 || r.type === 3) && cinema ? 'cinema' : null
    if (!kind || !date.startsWith(month) || entries.has(`${kind}:${date}`)) continue
    entries.set(`${kind}:${date}`, {
      date, kind, mediaType: 'movie', tmdbId: movie.id, title: movie.title, year: movie.year,
      platform: kind === 'platform' ? note : undefined,
      detail: kind === 'cinema' ? note : undefined,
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
    }
  })
}

export class ReleaseCalendarService {
  private cache = new Map<string, { at: number; entries: CalendarEntry[] }>()

  async getMonth(month: string, options: CalendarOptions = {}): Promise<CalendarEntry[]> {
    const db = getDatabase()
    const country = releaseCountry(db.getSetting('store_region'))
    const cinema = options.cinema === true
    const key = `${month}|${country}|${cinema}`
    const cached = this.cache.get(key)
    if (cached && Date.now() - cached.at < CACHE_MS) return cached.entries

    const [y, m] = month.split('-').map(Number)
    const first = `${month}-01`
    const last = `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`
    const library = db.getLibraryTmdbIds()
    const ownedMovies = new Set(library.movies.map(Number))
    const ownedShows = new Set(library.shows.map(Number))

    const results = await Promise.all([
      this.movies(country, first, last, month, cinema, ownedMovies),
      this.libraryEpisodes(first, month, ownedShows),
      this.newSeries(country, first, last, ownedShows),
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

  private async movies(country: string, first: string, last: string, month: string, cinema: boolean, owned: Set<number>): Promise<CalendarEntry[]> {
    const tmdb = getTMDBService()
    const found = new Map<number, MovieRef>()
    for (const types of cinema ? ['4', '2|3'] : ['4']) {
      const movies = await this.pages(page => tmdb.discoverMoviesRaw({
        region: country, with_release_type: types, 'release_date.gte': first, 'release_date.lte': last,
        sort_by: 'popularity.desc', include_adult: 'false', page,
      }))
      for (const mv of movies) {
        found.set(mv.id, { id: mv.id, title: mv.title, year: yearOf(mv.release_date), posterUrl: tmdb.buildImageUrl(mv.poster_path, 'w92') })
      }
    }
    // Wishlist movies too, however obscure
    for (const w of getDatabase().getWishlistItems({ status: 'active', limit: 500 })) {
      const id = Number(w.tmdb_id)
      if (w.media_type === 'movie' && id && !found.has(id)) found.set(id, { id, title: w.title, year: w.year, posterUrl: w.poster_url ?? null })
    }

    const perMovie = await Promise.all([...found.values()].map(async mv => {
      try {
        return movieEntries(mv, await tmdb.getMovieReleaseDates(String(mv.id)), country, month, cinema, owned.has(mv.id))
      } catch {
        return []
      }
    }))
    return perMovie.flat()
  }

  private async libraryEpisodes(first: string, month: string, shows: Set<number>): Promise<CalendarEntry[]> {
    const tmdb = getTMDBService()
    const perShow = await Promise.all([...shows].map(async id => {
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
          id, name: show.name, posterUrl: tmdb.buildImageUrl(show.poster_path, 'w92'),
          platform: show.networks?.[0]?.name, inLibrary: true,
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
        platform, posterUrl: tmdb.buildImageUrl(s.poster_path, 'w92'), inLibrary: false,
      }
    }))
  }
}

let instance: ReleaseCalendarService | null = null

export function getReleaseCalendarService(): ReleaseCalendarService {
  instance ??= new ReleaseCalendarService()
  return instance
}
