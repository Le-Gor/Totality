/**
 * Headless server entry point (Docker).
 *
 * Same startup as src/main/index.ts minus the window, tray and local-artwork
 * protocol: the built-in web server is the only UI. Built by
 * scripts/build-server.mjs with `electron` aliased to ./electron-shim.
 *
 * Environment:
 *   TOTALITY_PIN         web login PIN (required unless one is already stored)
 *   TOTALITY_PORT        listen port (default 9470)
 *   TOTALITY_HTTPS       "true" for the built-in self-signed HTTPS (default: plain HTTP for a reverse proxy)
 *   TOTALITY_DATA_DIR    database, logs, artwork and secret.key (default ./data; /data in the image)
 *   TOTALITY_SECRET_KEY  optional: key for encrypting stored credentials (default: generated <data>/secret.key)
 */

import { app, ipcMain, ipcHandlers } from './electron-shim'
import { getDatabaseServiceAsync, getDatabaseServiceSync } from '../main/database/DatabaseFactory'
import { getDatabase } from '../main/database/getDatabase'
import { getSourceManager } from '../main/services/SourceManager'
import { registerDatabaseHandlers } from '../main/ipc/database'
import { registerQualityHandlers } from '../main/ipc/quality'
import { registerSeriesHandlers } from '../main/ipc/series'
import { registerCollectionHandlers } from '../main/ipc/collections'
import { registerSourceHandlers } from '../main/ipc/sources'
import { registerJellyfinHandlers } from '../main/ipc/jellyfin'
import { registerMusicHandlers } from '../main/ipc/music'
import { registerWishlistHandlers } from '../main/ipc/wishlist'
import { registerMonitoringHandlers } from '../main/ipc/monitoring'
import { registerNotificationHandlers } from '../main/ipc/notifications'
import { registerTaskQueueHandlers } from '../main/ipc/taskQueue'
import { registerLoggingHandlers } from '../main/ipc/logging'
import { registerAutoUpdateHandlers } from '../main/ipc/autoUpdate'
import { registerMoodHandlers } from '../main/ipc/mood'
import { registerBarcodeHandlers } from '../main/ipc/barcode'
import { registerCalendarHandlers } from '../main/ipc/calendar'
import { registerWebAccessHandlers } from '../main/ipc/webAccess'
import { getLiveMonitoringService } from '../main/services/LiveMonitoringService'
import { getTaskQueueService } from '../main/services/TaskQueueService'
import { getLoggingService } from '../main/services/LoggingService'
import { initWebServerService, getWebServerService } from '../main/services/WebServerService'
import { getReleaseAlertService } from '../main/services/ReleaseAlertService'
import { SETTING_KEYS } from '../shared/settingKeys'

process.on('uncaughtException', (error) => {
  console.error('[CRASH] Uncaught exception:', error)
  try { getDatabaseServiceSync().endBatch() } catch { /* ignore */ }
  process.exit(1)
})
process.on('unhandledRejection', (reason) => {
  console.error('[CRASH] Unhandled rejection:', reason)
})

async function start(): Promise<void> {
  getLoggingService().initialize()

  const db = await getDatabaseServiceAsync()
  await db.initialize()
  console.log(`[Server] Totality ${app.getVersion()}, data in ${app.getPath('userData')}`)

  getLoggingService().setDatabaseGetter(() => getDatabase())
  await getLoggingService().initializeFileLogging()

  // Web access settings come from the environment; the web UI can't change them.
  const pin = process.env.TOTALITY_PIN?.trim()
  if (pin) db.setSetting(SETTING_KEYS.web_access_pin, pin)
  if (!db.getSetting(SETTING_KEYS.web_access_pin)) {
    throw new Error('Set TOTALITY_PIN: the web UI needs a PIN')
  }
  const port = parseInt(process.env.TOTALITY_PORT || '9470', 10)
  db.setSetting(SETTING_KEYS.web_access_port, String(port))
  db.setSetting(SETTING_KEYS.web_access_https, process.env.TOTALITY_HTTPS === 'true' ? 'true' : 'false')
  db.setSetting(SETTING_KEYS.web_access_enabled, 'true')

  await getSourceManager().initialize()

  ipcMain.handle('app:getVersion', () => app.getVersion())
  registerDatabaseHandlers()
  registerQualityHandlers()
  registerSeriesHandlers()
  registerCollectionHandlers()
  registerSourceHandlers()
  registerJellyfinHandlers()
  registerMusicHandlers()
  registerWishlistHandlers()
  registerMonitoringHandlers()
  registerNotificationHandlers()
  registerTaskQueueHandlers()
  registerLoggingHandlers()
  registerAutoUpdateHandlers()
  registerMoodHandlers()
  registerBarcodeHandlers()
  registerCalendarHandlers()
  registerWebAccessHandlers()

  await initWebServerService(ipcHandlers, undefined, { serverMode: true }).start(port)

  await getLiveMonitoringService().initialize()
  getReleaseAlertService().start().catch(err => console.error('[ReleaseAlertService] Failed to start:', err))
  getTaskQueueService().loadPersistedHistory()
  console.log('[Server] Ready')
}

let stopping = false
async function shutdown(signal: string): Promise<void> {
  if (stopping) return
  stopping = true
  console.log(`[Server] ${signal}: shutting down`)
  getWebServerService()?.stop()
  getLiveMonitoringService().stop()
  try {
    const { getFFprobeWorkerPool } = await import('../main/services/FFprobeWorkerPool')
    await getFFprobeWorkerPool().shutdown()
  } catch { /* pool never started */ }
  await getLoggingService().shutdown()
  getTaskQueueService().persistInterruptedTasks()
  await getDatabaseServiceSync().close()
  process.exit(0)
}
process.on('SIGTERM', () => void shutdown('SIGTERM'))
process.on('SIGINT', () => void shutdown('SIGINT'))

start().catch((error) => {
  console.error('[Server] Failed to start:', error)
  process.exit(1)
})
