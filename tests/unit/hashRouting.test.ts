import { describe, it, expect, vi } from 'vitest'

vi.mock('../../src/renderer/src/services/webTransport', () => ({ isWebMode: () => true }))

import { stateToHash, parseHash } from '../../src/renderer/src/services/hashRouting'

describe('hash routing', () => {
  it('round-trips the calendar section', () => {
    expect(stateToHash({ view: 'calendar' })).toBe('#/calendar')
    expect(parseHash('#/calendar')).toEqual({ view: 'calendar' })
  })

  it('keeps library deep links (used to open calendar titles)', () => {
    expect(parseHash(stateToHash({ view: 'library', tab: 'movies', mediaId: 267 }))).toMatchObject({ view: 'library', tab: 'movies', mediaId: 267 })
    expect(parseHash(stateToHash({ view: 'library', tab: 'tv', showTitle: 'Percy Jackson', seasonNumber: 3 })))
      .toMatchObject({ view: 'library', tab: 'tv', showTitle: 'Percy Jackson', seasonNumber: 3 })
  })
})
