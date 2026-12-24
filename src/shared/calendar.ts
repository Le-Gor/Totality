/** One day's release in the release calendar (calendar:get) */
export interface CalendarEntry {
  /** YYYY-MM-DD: the release day in the user's country (movies) or the air date (TV) */
  date: string
  /**
   * platform: movie premiering on a streaming service (TMDB digital release with a platform note)
   * digital:  movie released to buy/rent digitally
   * cinema:   theatrical release (only when asked for)
   * episode:  new episode(s) of a show in the library
   * series:   new series on a streaming platform in the user's country
   */
  kind: 'platform' | 'digital' | 'cinema' | 'episode' | 'series'
  mediaType: 'movie' | 'tv'
  tmdbId: number
  title: string
  year?: number
  /** e.g. "S2 E5 · Episode title", "S3 E1–E8", "IMAX" */
  detail?: string
  /** Streaming service or TV network, when known */
  platform?: string
  posterUrl: string | null
  inLibrary: boolean
}

export interface CalendarOptions {
  /** Include theatrical releases (off by default) */
  cinema?: boolean
}
