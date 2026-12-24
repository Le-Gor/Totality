/**
 * CalendarView — the Calendar section: a month of upcoming releases in the user's country.
 * Movies on streaming platforms and digital, new episodes of library shows, new seasons and series;
 * cinema and physical (disc) releases sit behind filters that are off by default.
 * Clicking a title opens it in the library when it's there, otherwise a TMDB summary.
 */
import { useState, useEffect, useMemo, useRef } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, Loader2, Check } from 'lucide-react'
import { Button } from '../ui/Button'
import { Badge } from '../ui/Badge'
import { AddToWishlistButton } from '../wishlist/AddToWishlistButton'
import { MissingItemPopup } from '../library/MissingItemPopup'
import { useWishlist } from '../../contexts/WishlistContext'
import type { NavigationTarget } from '../../contexts/NavigationContext'
import { releaseCountry } from '../../../../shared/regions'
import type { CalendarEntry } from '../../../../shared/calendar'

type Kind = CalendarEntry['kind']

const KINDS: Array<{ id: Kind; label: string; filter: string; badge: 'primary' | 'default' | 'warning' }> = [
  { id: 'platform', label: 'Streaming', filter: 'Streaming', badge: 'primary' },
  { id: 'digital', label: 'Digital', filter: 'Digital', badge: 'default' },
  { id: 'episode', label: 'Episode', filter: 'My shows', badge: 'default' },
  { id: 'season', label: 'New season', filter: 'New seasons', badge: 'primary' },
  { id: 'series', label: 'New series', filter: 'New series', badge: 'primary' },
  { id: 'cinema', label: 'Cinema', filter: 'Cinema', badge: 'warning' },
  { id: 'physical', label: 'Physical', filter: 'Physical', badge: 'default' },
]
const KIND = Object.fromEntries(KINDS.map(k => [k.id, k])) as Record<Kind, (typeof KINDS)[number]>
/** abroad: movies listed on their US date (no such release date in the user's country yet) */
type Filters = Record<Kind | 'abroad', boolean>
const DEFAULT_FILTERS: Filters = { platform: true, digital: true, episode: true, season: true, series: true, cinema: false, physical: false, abroad: true }
const FILTERS_KEY = 'calendar_filters'

const pad = (n: number) => String(n).padStart(2, '0')
const localDay = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const shiftMonth = (month: string, delta: number) => {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(y, m - 1 + delta, 1)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`
}
const regionNames = new Intl.DisplayNames(undefined, { type: 'region' })
const chipClass = (on: boolean) => `px-2.5 py-1 rounded-full text-caption transition-colors border ${
  on ? 'bg-foreground text-background border-foreground' : 'text-muted-foreground border-border/50 hover:text-foreground'
}`

function loadFilters(): Filters {
  try {
    return { ...DEFAULT_FILTERS, ...JSON.parse(localStorage.getItem(FILTERS_KEY) || '{}') }
  } catch {
    return DEFAULT_FILTERS
  }
}

interface CalendarViewProps {
  /** Open a library title (a movie by media item id, a show by title) */
  onOpenInLibrary: (target: NavigationTarget) => void
  isMobile?: boolean
}

export function CalendarView({ onOpenInLibrary, isMobile = false }: CalendarViewProps) {
  const today = localDay()
  const [month, setMonth] = useState(today.slice(0, 7))
  const [filters, setFilters] = useState(loadFilters)
  const [entries, setEntries] = useState<CalendarEntry[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<CalendarEntry | null>(null)
  const firstUpcomingRef = useRef<HTMLElement>(null)
  const { region } = useWishlist()

  useEffect(() => {
    localStorage.setItem(FILTERS_KEY, JSON.stringify(filters))
  }, [filters])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    ;(async () => {
      if (!(await window.electronAPI.getSetting('tmdb_api_key'))) {
        throw new Error('Add a TMDB API key in Settings → Services to see upcoming releases.')
      }
      return window.electronAPI.calendarGet(month, { cinema: filters.cinema, physical: filters.physical })
    })()
      .then(result => { if (!cancelled) setEntries(result) })
      .catch((err: Error) => {
        if (cancelled) return
        setEntries([])
        setError(err.message.startsWith('Add a TMDB') ? err.message : 'Could not load the calendar. Try again in a moment.')
      })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [month, filters.cinema, filters.physical, region])

  const days = useMemo(() => {
    const byDay = new Map<string, CalendarEntry[]>()
    for (const e of entries) {
      if (filters[e.kind] && (filters.abroad || !e.country)) byDay.set(e.date, [...(byDay.get(e.date) ?? []), e])
    }
    return [...byDay.entries()]
  }, [entries, filters])
  const firstUpcoming = days.find(([date]) => date >= today)?.[0]

  // Open the current month at today, not at the 1st
  useEffect(() => {
    if (!loading && month === today.slice(0, 7)) firstUpcomingRef.current?.scrollIntoView({ block: 'start' })
  }, [loading, month, today, days.length])

  const open = (e: CalendarEntry) => {
    if (e.libraryId) onOpenInLibrary({ type: 'movie', id: e.libraryId })
    else if (e.libraryTitle) onOpenInLibrary({ type: 'tv', id: e.libraryTitle, seasonNumber: e.seasonNumber })
    else setSelected(e)
  }

  const monthLabel = new Date(`${month}-01T00:00:00`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
  const country = regionNames.of(releaseCountry(region)) ?? releaseCountry(region)

  return (
    <div className="h-full flex flex-col">
      {/* Header: month and filters */}
      <div className="shrink-0 px-4 pt-2 pb-3 space-y-3 border-b border-border/30">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-2 min-w-0 mr-auto">
            <CalendarDays className="w-5 h-5 text-muted-foreground flex-shrink-0" />
            <h1 className="text-lg font-semibold">Calendar</h1>
            <span className="text-caption text-muted-foreground truncate">Releases in {country}</span>
          </div>
          <div className="flex items-center gap-1">
            <Button variant="tertiary" size="icon-sm" onClick={() => setMonth(m => shiftMonth(m, -1))} icon={<ChevronLeft className="w-4 h-4" />} aria-label="Previous month" />
            <button
              className="min-w-40 text-center text-label font-medium capitalize hover:underline disabled:no-underline"
              onClick={() => setMonth(today.slice(0, 7))}
              disabled={month === today.slice(0, 7)}
              title="Back to this month"
            >
              {monthLabel}
            </button>
            <Button variant="tertiary" size="icon-sm" onClick={() => setMonth(m => shiftMonth(m, 1))} icon={<ChevronRight className="w-4 h-4" />} aria-label="Next month" />
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Release types">
          {KINDS.map(k => (
            <button
              key={k.id}
              onClick={() => setFilters(f => ({ ...f, [k.id]: !f[k.id] }))}
              aria-pressed={filters[k.id]}
              className={chipClass(filters[k.id])}
            >
              {k.filter}
            </button>
          ))}
          {entries.some(e => e.country) && (
            <button
              onClick={() => setFilters(f => ({ ...f, abroad: !f.abroad }))}
              aria-pressed={filters.abroad}
              title={`Movies with no release date in ${country} yet, on their US date`}
              className={chipClass(filters.abroad)}
            >
              US dates
            </button>
          )}
        </div>
      </div>

      {/* Days */}
      <div className={`flex-1 overflow-y-auto ${isMobile ? 'pb-[84px]' : 'pb-4'}`}>
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-caption text-muted-foreground">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading releases…
          </div>
        ) : error ? (
          <p className="px-6 py-16 text-center text-caption text-muted-foreground">{error}</p>
        ) : days.length === 0 ? (
          <p className="px-6 py-16 text-center text-caption text-muted-foreground">No releases this month for the selected types.</p>
        ) : (
          days.map(([date, items]) => (
            <section key={date} ref={date === firstUpcoming ? firstUpcomingRef : undefined} className={date < today ? 'opacity-60' : ''}>
              <div className="sticky top-0 z-10 bg-background/95 backdrop-blur px-4 py-2 flex items-center gap-2">
                <h2 className="text-label font-semibold text-foreground capitalize">
                  {new Date(`${date}T00:00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
                </h2>
                {date === today && <Badge variant="primary">Today</Badge>}
                <span className="text-caption text-muted-foreground">{items.length}</span>
              </div>
              <ul className="grid grid-cols-[repeat(auto-fill,minmax(104px,1fr))] sm:grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-x-3 gap-y-5 px-4 pt-1 pb-5">
                {items.map(e => (
                  <li key={`${e.kind}-${e.mediaType}-${e.tmdbId}-${e.detail ?? ''}`} className="group relative min-w-0">
                    <button
                      onClick={() => open(e)}
                      className="block w-full text-left"
                      title={e.libraryId || e.libraryTitle ? 'Open in library' : 'Details'}
                    >
                      <div className="aspect-2/3 rounded-lg overflow-hidden bg-muted shadow-md shadow-black/20 ring-foreground/40 group-hover:ring-2 transition-shadow">
                        {e.posterUrl && <img src={e.posterUrl} alt="" loading="lazy" className="w-full h-full object-cover" />}
                      </div>
                      <p className="mt-1.5 text-label text-foreground truncate">{e.title}</p>
                      <p className="text-caption text-muted-foreground truncate">
                        {[e.platform, e.detail].filter(Boolean).join(' · ') || e.year}
                      </p>
                      <div className="flex flex-wrap items-center gap-1 mt-1">
                        <Badge variant={KIND[e.kind].badge}>{KIND[e.kind].label}</Badge>
                        {e.country && (
                          <span title={`${e.country} date: no ${e.kind === 'physical' ? 'disc' : 'digital'} release date in ${country} yet`}>
                            <Badge>{e.country}</Badge>
                          </span>
                        )}
                        {e.inLibrary && <Badge variant="success"><Check className="w-3 h-3" />In library</Badge>}
                      </div>
                    </button>
                    {e.mediaType === 'movie' && !e.inLibrary && (
                      <div className="absolute top-1 right-1 rounded-full bg-black/60 backdrop-blur-sm text-white [&_button]:min-h-9 [&_button]:min-w-9">
                        <AddToWishlistButton
                          compact
                          mediaType="movie"
                          title={e.title}
                          year={e.year}
                          tmdbId={String(e.tmdbId)}
                          posterUrl={e.posterUrl ?? undefined}
                          reason="missing"
                        />
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </div>

      {selected && (
        <MissingItemPopup
          type={selected.mediaType === 'movie' ? 'movie' : 'season'}
          title={selected.title}
          year={selected.year}
          airDate={selected.date}
          seasonNumber={selected.mediaType === 'tv' ? selected.seasonNumber : undefined}
          seriesTitle={selected.mediaType === 'tv' ? selected.title : undefined}
          posterUrl={selected.posterUrl ?? undefined}
          tmdbId={String(selected.tmdbId)}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  )
}
