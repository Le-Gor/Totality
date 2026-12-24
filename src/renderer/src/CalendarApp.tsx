/**
 * The release calendar on its own page (web mode, /calendar): log in with the PIN, then just the calendar.
 * Library titles open in the full app in a new tab, at /app (any path but /calendar serves the full app,
 * and /app is never redirected, unlike / on a host that sends / to the calendar).
 */
import { useState, useEffect } from 'react'
import { ErrorBoundary } from './components/ErrorBoundary'
import { WebLoginScreen } from './components/auth/WebLoginScreen'
import { CalendarPanel } from './components/calendar/CalendarPanel'
import { ToastProvider } from './contexts/ToastContext'
import { ThemeProvider } from './contexts/ThemeContext'
import { WishlistProvider } from './contexts/WishlistContext'
import type { NavigationTarget } from './contexts/NavigationContext'
import { isAuthenticated, authenticate } from './services/webTransport'
import { stateToHash } from './services/hashRouting'
import logoImage from './assets/logo.png'

function openInTotality(target: NavigationTarget) {
  const hash = target.type === 'movie'
    ? stateToHash({ view: 'library', tab: 'movies', mediaId: Number(target.id) })
    : stateToHash({ view: 'library', tab: 'tv', showTitle: String(target.id), seasonNumber: target.seasonNumber })
  window.open(`/app${hash}`, '_blank', 'noopener')
}

export default function CalendarApp() {
  const [authed, setAuthed] = useState(isAuthenticated)

  useEffect(() => {
    document.title = 'Release calendar'
  }, [])

  return (
    <ErrorBoundary>
      <ThemeProvider>
        {!authed ? (
          <WebLoginScreen onAuthenticated={() => setAuthed(true)} authenticate={authenticate} logoSrc={logoImage} />
        ) : (
          <ToastProvider>
            <WishlistProvider>
              <div className="h-dvh bg-background text-foreground">
                <div className="h-full max-w-3xl mx-auto flex flex-col bg-card sm:border-x border-border/30">
                  <CalendarPanel isOpen page onOpenInLibrary={openInTotality} />
                </div>
              </div>
            </WishlistProvider>
          </ToastProvider>
        )}
      </ThemeProvider>
    </ErrorBoundary>
  )
}
