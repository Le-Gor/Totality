import { describe, it, expect } from 'vitest'
import { movieEntries, episodeEntries, premiereEntries } from '../../src/main/services/ReleaseCalendarService'

const movie = { id: 1, title: 'Proxies', year: 2026, posterUrl: null }
const releases = {
  results: [
    {
      iso_3166_1: 'ES',
      release_dates: [
        { type: 3, release_date: '2026-12-04T00:00:00.000Z' },
        { type: 2, release_date: '2026-12-04T00:00:00.000Z', note: 'IMAX' },
        { type: 4, release_date: '2026-12-11T00:00:00.000Z', note: 'Netflix' },
        { type: 4, release_date: '2027-01-15T00:00:00.000Z' },
        { type: 5, release_date: '2026-12-20T00:00:00.000Z' },
      ],
    },
    { iso_3166_1: 'US', release_dates: [{ type: 4, release_date: '2026-12-01T00:00:00.000Z' }] },
  ],
}

describe('release calendar', () => {
  it('maps a movie to streaming/digital entries in the country and month only', () => {
    const entries = movieEntries(movie, releases, 'ES', '2026-12', {}, false)
    expect(entries).toEqual([
      expect.objectContaining({ date: '2026-12-11', kind: 'platform', platform: 'Netflix', mediaType: 'movie', tmdbId: 1 }),
    ])
    expect(movieEntries(movie, releases, 'ES', '2027-01', {}, false)).toEqual([
      expect.objectContaining({ date: '2027-01-15', kind: 'digital', platform: undefined }),
    ])
  })

  it('falls back to US digital dates, marked, when the country has none that month', () => {
    const us = { results: [
      { iso_3166_1: 'ES', release_dates: [{ type: 3, release_date: '2026-12-04T00:00:00.000Z' }] },
      { iso_3166_1: 'US', release_dates: [
        { type: 3, release_date: '2026-12-01T00:00:00.000Z' },
        { type: 4, release_date: '2026-12-18T00:00:00.000Z', note: 'Netflix' },
      ] },
    ] }
    expect(movieEntries(movie, us, 'ES', '2026-12', { cinema: true }, false, 'US').map(e => [e.kind, e.date, e.country])).toEqual([
      ['cinema', '2026-12-04', undefined],
      ['platform', '2026-12-18', 'US'],
    ])
    // An old movie moving between US platforms is not a release
    const moved = { results: [{ iso_3166_1: 'US', release_dates: [
      { type: 4, release_date: '2023-05-01T00:00:00.000Z' },
      { type: 4, release_date: '2026-12-01T00:00:00.000Z', note: 'HBO Max' },
    ] }] }
    expect(movieEntries(movie, moved, 'ES', '2026-12', {}, false, 'US')).toEqual([])
    // A digital date of its own wins
    expect(movieEntries(movie, releases, 'ES', '2026-12', {}, false, 'US').every(e => !e.country)).toBe(true)
  })

  it('adds physical releases only when asked, with formats, falling back to US dates (reissues included)', () => {
    const disc = { results: [
      { iso_3166_1: 'ES', release_dates: [{ type: 4, release_date: '2026-12-11T00:00:00.000Z', note: 'Netflix' }] },
      { iso_3166_1: 'US', release_dates: [
        { type: 5, release_date: '2019-03-01T00:00:00.000Z', note: 'Blu-ray' },
        { type: 5, release_date: '2026-12-15T00:00:00.000Z', note: '4K Ultra HD / Blu-ray' },
      ] },
    ] }
    expect(movieEntries(movie, disc, 'ES', '2026-12', {}, false, 'US').map(e => e.kind)).toEqual(['platform'])
    expect(movieEntries(movie, disc, 'ES', '2026-12', { physical: true }, false, 'US').map(e => [e.kind, e.date, e.detail, e.country]))
      .toEqual([['platform', '2026-12-11', undefined, undefined], ['physical', '2026-12-15', '4K Ultra HD / Blu-ray', 'US']])
    // The country's own disc date wins
    expect(movieEntries(movie, releases, 'ES', '2026-12', { physical: true }, false, 'US').filter(e => e.kind === 'physical')
      .map(e => [e.date, e.country])).toEqual([['2026-12-20', undefined]])
  })

  it('maps Trakt premieres to new seasons/series, skipping owned and duplicate shows', () => {
    const show = (tmdb: number | null, title: string) => ({ title, network: 'HBO', ids: { tmdb } })
    const items = [
      { first_aired: '2026-12-10T02:00:00.000Z', episode: { season: 3 }, show: show(10, 'Old Show') },
      { first_aired: '2026-12-10T02:00:00.000Z', episode: { season: 3 }, show: show(10, 'Old Show') },
      { first_aired: '2026-12-12T20:00:00.000Z', episode: { season: 1 }, show: show(11, 'New Show') },
      { first_aired: '2026-12-12T20:00:00.000Z', episode: { season: 2 }, show: show(12, 'Owned') },
      { first_aired: '2026-12-12T20:00:00.000Z', episode: { season: 2 }, show: show(null, 'No TMDB id') },
      { first_aired: '2027-01-05T20:00:00.000Z', episode: { season: 2 }, show: show(13, 'Next month') },
    ]
    expect(premiereEntries(items, '2026-12', new Set([12])).map(e => [e.kind, e.tmdbId, e.detail, e.platform, e.seasonNumber])).toEqual([
      ['season', 10, 'Season 3', 'HBO', 3],
      ['series', 11, undefined, 'HBO', 1],
    ])
  })

  it('adds cinema releases only when asked, once per day', () => {
    const cinema = movieEntries(movie, releases, 'ES', '2026-12', { cinema: true }, true).filter(e => e.kind === 'cinema')
    expect(cinema).toEqual([expect.objectContaining({ date: '2026-12-04', inLibrary: true })])
  })

  it('groups a season dropped at once and keeps single episodes named', () => {
    const show = { id: 7, name: 'Show', posterUrl: null, platform: 'Netflix', inLibrary: true }
    const eps = [
      { season_number: 2, episode_number: 2, name: 'Two', air_date: '2026-12-05' },
      { season_number: 2, episode_number: 1, name: 'One', air_date: '2026-12-05' },
      { season_number: 2, episode_number: 3, name: 'Three', air_date: '2026-12-12' },
      { season_number: 2, episode_number: 4, name: 'Four', air_date: '2027-01-02' },
      { season_number: 2, episode_number: 5, name: 'TBA', air_date: null },
    ]
    expect(episodeEntries(show, eps, '2026-12').map(e => [e.date, e.detail])).toEqual([
      ['2026-12-05', 'S2 E1–E2'],
      ['2026-12-12', 'S2 E3 · Three'],
    ])
  })
})
