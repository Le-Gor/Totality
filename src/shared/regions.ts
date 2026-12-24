/**
 * The user's region: picks the Amazon store for store links and the country
 * whose release dates are used (release alerts, TMDB search). Stored in the
 * `store_region` setting as one of these lowercase codes.
 */
export const STORE_REGIONS = ['us', 'uk', 'ca', 'au', 'de', 'fr', 'it', 'es', 'jp', 'br', 'mx', 'in', 'nl'] as const

export type StoreRegion = (typeof STORE_REGIONS)[number]

export function isStoreRegion(value: unknown): value is StoreRegion {
  return typeof value === 'string' && (STORE_REGIONS as readonly string[]).includes(value)
}

/** ISO 3166-1 code for TMDB release dates ('uk' is 'GB' there); US when unset */
export function releaseCountry(region: string | null | undefined): string {
  const code = (region || 'us').toUpperCase()
  return code === 'UK' ? 'GB' : code
}
