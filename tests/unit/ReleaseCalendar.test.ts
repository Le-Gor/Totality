import { describe, it, expect } from 'vitest'
import { movieEntries, episodeEntries } from '../../src/main/services/ReleaseCalendarService'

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
    const entries = movieEntries(movie, releases, 'ES', '2026-12', false, false)
    expect(entries).toEqual([
      expect.objectContaining({ date: '2026-12-11', kind: 'platform', platform: 'Netflix', mediaType: 'movie', tmdbId: 1 }),
    ])
    expect(movieEntries(movie, releases, 'ES', '2027-01', false, false)).toEqual([
      expect.objectContaining({ date: '2027-01-15', kind: 'digital', platform: undefined }),
    ])
  })

  it('adds cinema releases only when asked, once per day', () => {
    const cinema = movieEntries(movie, releases, 'ES', '2026-12', true, true).filter(e => e.kind === 'cinema')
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
