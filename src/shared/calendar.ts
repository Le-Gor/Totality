/** One day's release in the release calendar (calendar:get) */
export interface CalendarEntry {
  /** YYYY-MM-DD: the release day in the user's country (movies) or the air date (TV) */
  date: string
  /**
   * platform: movie premiering on a streaming service (TMDB digital release with a platform note)
   * digital:  movie released to buy/rent digitally
   * cinema:   theatrical release (only when asked for)
   * physical: DVD/Blu-ray/4K disc release (only when asked for); detail names the formats
   * episode:  new episode(s) of a show in the library
   * series:   new series on a streaming platform in the user's country, or premiering on TV (Trakt)
   * season:   new season of a show not in the library (Trakt premieres)
   */
  kind: 'platform' | 'digital' | 'cinema' | 'physical' | 'episode' | 'series' | 'season'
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
  /** TV: the season the entry is about */
  seasonNumber?: number
  /** In the library: the movie's media item id, or the show's title there (to open it in Totality) */
  libraryId?: number
  libraryTitle?: string
  /** Set when the date is another country's (US): the movie has no such release date in the user's country yet */
  country?: string
}

export interface CalendarOptions {
  /** Include theatrical releases (off by default) */
  cinema?: boolean
  /** Include DVD/Blu-ray/4K releases (off by default) */
  physical?: boolean
}
