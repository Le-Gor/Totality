/**
 * Release calendar IPC handler
 */

import { ipcMain } from 'electron'
import { z } from 'zod'
import { validateInput } from '../validation/schemas'
import { getReleaseCalendarService } from '../services/ReleaseCalendarService'

const MonthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Expected YYYY-MM')
const CalendarOptionsSchema = z.object({ cinema: z.boolean().optional(), physical: z.boolean().optional() }).optional()

export function registerCalendarHandlers() {
  /** Releases for one month (YYYY-MM) in the user's country, sorted by date */
  ipcMain.handle('calendar:get', async (_event, month: unknown, options: unknown) => {
    const validMonth = validateInput(MonthSchema, month, 'calendar:get')
    const validOptions = validateInput(CalendarOptionsSchema, options, 'calendar:get.options')
    return getReleaseCalendarService().getMonth(validMonth, validOptions)
  })
}
