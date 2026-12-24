import { describe, it, expect } from 'vitest'
import { releaseCountry, isStoreRegion, STORE_REGIONS } from '../../src/shared/regions'
import { StoreRegionSchema } from '../../src/main/validation/schemas'

describe('regions', () => {
  it('maps store regions to TMDB release countries', () => {
    expect(releaseCountry('es')).toBe('ES')
    expect(releaseCountry('uk')).toBe('GB')
    expect(releaseCountry(null)).toBe('US')
  })

  it('validation accepts exactly the shared list', () => {
    for (const r of STORE_REGIONS) expect(StoreRegionSchema.parse(r)).toBe(r)
    expect(isStoreRegion('es')).toBe(true)
    expect(isStoreRegion('gb')).toBe(false)
    expect(() => StoreRegionSchema.parse('gb')).toThrow()
  })
})
