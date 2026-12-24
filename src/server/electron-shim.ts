/**
 * Headless stand-in for the `electron` (and `electron-updater`) modules.
 *
 * The server build (scripts/build-server.mjs) aliases both imports to this file,
 * so the main-process code runs on plain Node without a window. Only the API
 * surface the main process actually uses is implemented.
 */

import crypto from 'node:crypto'
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import path from 'node:path'

declare const __TOTALITY_VERSION__: string

const DATA_DIR = path.resolve(process.env.TOTALITY_DATA_DIR || path.join(process.cwd(), 'data'))

type Handler = (event: unknown, ...args: unknown[]) => unknown

/** Every ipcMain.handle() registration ends up here; the web server dispatches RPCs from it. */
export const ipcHandlers = new Map<string, Handler>()

export const ipcMain = {
  handle(channel: string, handler: Handler): void {
    ipcHandlers.set(channel, handler)
  },
  removeHandler(channel: string): void {
    ipcHandlers.delete(channel)
  },
  on(): void {},
  once(): void {},
}

export const app = {
  // false keeps AutoUpdateService dormant: updates come from new images, not electron-updater
  isPackaged: false,
  getPath(name: string): string {
    const dir = name === 'userData' || name === 'appData' ? DATA_DIR : path.join(DATA_DIR, name)
    fs.mkdirSync(dir, { recursive: true })
    return dir
  },
  getVersion: (): string => __TOTALITY_VERSION__,
  whenReady: (): Promise<void> => Promise.resolve(),
  on(): void {},
  quit: (): void => process.exit(0),
  exit: (code = 0): void => process.exit(code),
}

/** No windows exist: callers fall back to safeSend(null, …), which still broadcasts to web clients. */
export class BrowserWindow {
  static getAllWindows(): BrowserWindow[] { return [] }
  static getFocusedWindow(): BrowserWindow | null { return null }
  static fromWebContents(): BrowserWindow | null { return null }
}

export const dialog = {
  showOpenDialog: async () => ({ canceled: true, filePaths: [] as string[] }),
  showSaveDialog: async () => ({ canceled: true, filePath: undefined }),
  showMessageBox: async () => ({ response: 0 }),
  showErrorBox: (title: string, content: string): void => console.error(`[${title}] ${content}`),
}

export const shell = {
  openExternal: async (): Promise<void> => {},
  openPath: async (): Promise<string> => 'Not available in server mode',
}

/**
 * AES-256-GCM replacement for the OS keychain. The key comes from TOTALITY_SECRET_KEY
 * (any string, hashed to 32 bytes) or is generated once into <data>/secret.key.
 */
function loadKey(): Buffer {
  if (process.env.TOTALITY_SECRET_KEY) {
    return crypto.createHash('sha256').update(process.env.TOTALITY_SECRET_KEY).digest()
  }
  const keyFile = path.join(DATA_DIR, 'secret.key')
  try {
    return Buffer.from(fs.readFileSync(keyFile, 'utf8').trim(), 'base64')
  } catch {
    const key = crypto.randomBytes(32)
    fs.mkdirSync(DATA_DIR, { recursive: true })
    fs.writeFileSync(keyFile, key.toString('base64'), { mode: 0o600, flag: 'wx' })
    return key
  }
}

let key: Buffer | null = null

export const safeStorage = {
  isEncryptionAvailable: (): boolean => true,
  encryptString(plain: string): Buffer {
    key ??= loadKey()
    const iv = crypto.randomBytes(12)
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
    const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
    return Buffer.concat([iv, cipher.getAuthTag(), body])
  },
  decryptString(data: Buffer): string {
    key ??= loadKey()
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, data.subarray(0, 12))
    decipher.setAuthTag(data.subarray(12, 28))
    return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString('utf8')
  },
}

/** electron-updater stand-in (never started: app.isPackaged is false). */
export const autoUpdater = Object.assign(new EventEmitter(), {
  autoDownload: false,
  autoInstallOnAppQuit: false,
  checkForUpdates: async () => null,
  downloadUpdate: async () => [],
  quitAndInstall: (): void => {},
})
