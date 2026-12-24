/**
 * CalendarPanel — a month of upcoming releases in the user's country (TMDB):
 * movies on streaming platforms and digital, new episodes of library shows, new series.
 * Cinema and physical (disc) releases sit behind filters that are off by default.
 * Clicking a title opens it in the library when it's there, otherwise a TMDB summary.
 */
import { useState, useEffect, useMemo, useRef } from 'react'
import { X, CalendarDays, ChevronLeft, ChevronRight, Loader2, Check } from 'lucide-react'
import { Button } from '../ui/Button'
import { Badge } from '../ui/Badge'
import { AddToWishlistButton } from '../wishlist/AddToWishlistButton'
import { MissingItemPopup } from '../library/MissingItemPopup'
import type { NavigationTarget } from '../../contexts/NavigationContext'
import { useWishlist } from '../../contexts/WishlistContext'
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
/** abroad: movies listed on their US date (no digital date in the user's country yet) */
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

function loadFilters(): Filters {
  try {
    return { ...DEFAULT_FILTERS, ...JSON.parse(localStorage.getItem(FILTERS_KEY) || '{}') }
  } catch {
    return DEFAULT_FILTERS
  }
}

interface CalendarPanelProps {
  isOpen: boolean
  onClose?: () => void
  /** Full-screen inside the mobile layout instead of a floating panel */
  inline?: boolean
  /** The whole page (the standalone /calendar site): no close button */
  page?: boolean
  /** Open a library title (a movie by media item id, a show by title) */
  onOpenInLibrary?: (target: NavigationTarget) => void
}

export function CalendarPanel({ isOpen, onClose, inline = false, page = false, onOpenInLibrary }: CalendarPanelProps) {
  const today = localDay()
  const [month, setMonth] = useState(today.slice(0, 7))
  const [filters, setFilters] = useState(loadFilters)
  const [entries, setEntries] = useState<CalendarEntry[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<CalendarEntry | null>(null)
  const firstUpcomingRef = useRef<HTMLDivElement>(null)
  const { region } = useWishlist()

  useEffect(() => {
    localStorage.setItem(FILTERS_KEY, JSON.stringify(filters))
  }, [filters])

  useEffect(() => {
    if (!isOpen) return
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
  }, [isOpen, month, filters.cinema, filters.physical, region])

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
    if (onOpenInLibrary && e.libraryId) onOpenInLibrary({ type: 'movie', id: e.libraryId })
    else if (onOpenInLibrary && e.libraryTitle) onOpenInLibrary({ type: 'tv', id: e.libraryTitle, seasonNumber: e.seasonNumber })
    else setSelected(e)
  }

  const monthLabel = new Date(`${month}-01T00:00:00`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
  const country = regionNames.of(releaseCountry(region)) ?? releaseCountry(region)

  const content = (
    <>
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-border/30">
        <div className="flex items-center gap-2 min-w-0">
          <CalendarDays className="w-4 h-4 text-muted-foreground flex-shrink-0" />
          <h2 className="text-label font-semibold">Calendar</h2>
          <span className="text-caption text-muted-foreground truncate">Releases in {country}</span>
        </div>
        {!page && <Button variant="tertiary" size="icon-sm" onClick={onClose} icon={<X className="w-4 h-4" />} aria-label="Close calendar" />}
      </div>

      {/* Month navigation */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-border/30">
        <Button variant="tertiary" size="icon-sm" onClick={() => setMonth(m => shiftMonth(m, -1))} icon={<ChevronLeft className="w-4 h-4" />} aria-label="Previous month" />
        <button
          className="text-label font-medium capitalize hover:underline disabled:no-underline"
          onClick={() => setMonth(today.slice(0, 7))}
          disabled={month === today.slice(0, 7)}
          title="Back to this month"
        >
          {monthLabel}
        </button>
        <Button variant="tertiary" size="icon-sm" onClick={() => setMonth(m => shiftMonth(m, 1))} icon={<ChevronRight className="w-4 h-4" />} aria-label="Next month" />
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-1.5 px-3 py-2 border-b border-border/30" role="group" aria-label="Release types">
        {KINDS.map(k => (
          <button
            key={k.id}
            onClick={() => setFilters(f => ({ ...f, [k.id]: !f[k.id] }))}
            aria-pressed={filters[k.id]}
            className={`px-2.5 py-1 rounded-full text-caption transition-colors border ${
              filters[k.id] ? 'bg-foreground text-background border-foreground' : 'text-muted-foreground border-border/50 hover:text-foreground'
            }`}
          >
            {k.filter}
          </button>
        ))}
        {entries.some(e => e.country) && (
          <button
            onClick={() => setFilters(f => ({ ...f, abroad: !f.abroad }))}
            aria-pressed={filters.abroad}
            title={`Movies with no release date in ${country} yet, on their US date`}
            className={`px-2.5 py-1 rounded-full text-caption transition-colors border ${
              filters.abroad ? 'bg-foreground text-background border-foreground' : 'text-muted-foreground border-border/50 hover:text-foreground'
            }`}
          >
            US dates
          </button>
        )}
      </div>

      {/* Days */}
      <div className={`flex-1 overflow-y-auto ${inline && !page ? 'pb-[84px]' : ''}`}>
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-caption text-muted-foreground">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading releases…
          </div>
        ) : error ? (
          <p className="px-6 py-12 text-center text-caption text-muted-foreground">{error}</p>
        ) : days.length === 0 ? (
          <p className="px-6 py-12 text-center text-caption text-muted-foreground">No releases this month for the selected types.</p>
        ) : (
          days.map(([date, items]) => (
            <div key={date} ref={date === firstUpcoming ? firstUpcomingRef : undefined} className={date < today ? 'opacity-60' : ''}>
              <div className="sticky top-0 z-10 bg-card/95 backdrop-blur px-4 py-1.5 border-b border-border/20 flex items-center gap-2">
                <span className="text-caption font-semibold text-foreground capitalize">
                  {new Date(`${date}T00:00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })}
                </span>
                {date === today && <Badge variant="primary">Today</Badge>}
              </div>
              <ul>
                {items.map(e => (
                  <li key={`${e.kind}-${e.mediaType}-${e.tmdbId}-${e.detail ?? ''}`} className="flex items-center gap-3 px-4 py-2 hover:bg-muted/40 transition-colors">
                    <button
                      onClick={() => open(e)}
                      className="flex items-center gap-3 min-w-0 flex-1 text-left"
                      title={e.libraryId || e.libraryTitle ? 'Open in library' : 'Details'}
                    >
                      {e.posterUrl
                        ? <img src={e.posterUrl} alt="" loading="lazy" className="w-10 h-15 rounded object-cover bg-muted flex-shrink-0" />
                        : <div className="w-10 h-15 rounded bg-muted flex-shrink-0" />}
                      <div className="min-w-0 flex-1">
                        <p className="text-label text-foreground truncate">
                          {e.title}
                          {e.mediaType === 'movie' && e.year && <span className="text-muted-foreground"> ({e.year})</span>}
                        </p>
                        <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
                          <Badge variant={KIND[e.kind].badge}>{KIND[e.kind].label}</Badge>
                          {e.country && (
                            <span title={`${e.country} date: no ${e.kind === 'physical' ? 'disc' : 'digital'} release date in ${country} yet`}><Badge>{e.country}</Badge></span>
                          )}
                          <span className="text-caption text-muted-foreground truncate">
                            {[e.platform, e.detail].filter(Boolean).join(' · ')}
                          </span>
                          {e.inLibrary && <Badge variant="success"><Check className="w-3 h-3" />In library</Badge>}
                        </div>
                      </div>
                    </button>
                    {e.mediaType === 'movie' && !e.inLibrary && (
                      <AddToWishlistButton
                        compact
                        mediaType="movie"
                        title={e.title}
                        year={e.year}
                        tmdbId={String(e.tmdbId)}
                        posterUrl={e.posterUrl ?? undefined}
                        reason="missing"
                      />
                    )}
                  </li>
                ))}
              </ul>
            </div>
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
          posterUrl={selected.posterUrl?.replace('/w92/', '/w342/')}
          tmdbId={String(selected.tmdbId)}
          onClose={() => setSelected(null)}
        />
      )}
    </>
  )

  if (inline || page) return <div className="flex flex-col h-full">{content}</div>

  return (
    <>
      <div
        className={`fixed inset-0 bg-black/40 z-[45] transition-opacity duration-300 ${isOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
        onClick={onClose}
      />
      <div
        role="complementary"
        aria-label="Calendar"
        className={`fixed top-[76px] bottom-4 right-4 w-[480px] bg-card border border-border rounded-2xl shadow-xl z-[46] slide-panel flex flex-col overflow-hidden transition-opacity duration-200 ease-out ${
          isOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
        onKeyDown={e => { if (e.key === 'Escape') onClose?.() }}
      >
        {content}
      </div>
    </>
  )
}
