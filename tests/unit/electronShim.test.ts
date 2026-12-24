import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, it, expect, beforeAll } from 'vitest'

// The server build's stand-in for `electron` (imported by path: tests/setup.ts mocks 'electron')
type Shim = typeof import('../../src/server/electron-shim')
let shim: Shim
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'totality-shim-'))

beforeAll(async () => {
  process.env.TOTALITY_DATA_DIR = dataDir
  delete process.env.TOTALITY_SECRET_KEY
  shim = await import('../../src/server/electron-shim')
})

describe('server electron shim', () => {
  it('round-trips credentials and rejects tampered ones', () => {
    const enc = shim.safeStorage.encryptString('plex-token-123')
    expect(enc.toString('utf8')).not.toContain('plex-token-123')
    expect(shim.safeStorage.decryptString(enc)).toBe('plex-token-123')

    const tampered = Buffer.from(enc)
    tampered[tampered.length - 1] ^= 1
    expect(() => shim.safeStorage.decryptString(tampered)).toThrow()
  })

  it('keeps the generated key in the data dir, owner-only', () => {
    const keyFile = path.join(dataDir, 'secret.key')
    expect(Buffer.from(fs.readFileSync(keyFile, 'utf8'), 'base64')).toHaveLength(32)
    if (process.platform !== 'win32') expect(fs.statSync(keyFile).mode & 0o777).toBe(0o600)
  })

  it('collects ipcMain handlers for the web server and has no windows', () => {
    const fn = () => 42
    shim.ipcMain.handle('test:channel', fn)
    expect(shim.ipcHandlers.get('test:channel')).toBe(fn)
    expect(shim.BrowserWindow.getAllWindows()).toEqual([])
    expect(shim.app.getPath('userData')).toBe(dataDir)
  })
})
