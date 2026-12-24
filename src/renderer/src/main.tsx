import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import CalendarApp from './CalendarApp'
import './styles/index.css'

async function boot() {
  // Detect web mode (no Electron preload) and install WebSocket transport
  if (typeof window.electronAPI === 'undefined') {
    const { initWebTransport } = await import('./services/webTransport')
    await initWebTransport()
  }

  // The release calendar on its own (web mode): /calendar
  const calendarOnly = location.pathname.replace(/\/+$/, '') === '/calendar'

  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      {calendarOnly ? <CalendarApp /> : <App />}
    </React.StrictMode>,
  )
}

boot()
