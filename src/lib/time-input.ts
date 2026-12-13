import { minutesToTime, timeToMinutes } from "@/lib/schedule-time"

const STEP = 15
const END_OF_DAY = 24 * 60

/**
 * A typed time as "HH:MM", or null when it isn't one. "7", "730", "7:30" and "19:30" are 24-hour;
 * a trailing a/am or p/pm makes it 12-hour ("730p" is 19:30). "24:00" only when it's an end
 */
export function parseTypedTime(text: string, { allowEndOfDay = false }: { allowEndOfDay?: boolean } = {}): string | null {
    const match = text.trim().toLowerCase().replace(/\s+/g, "").match(/^(\d{1,2})(?::?(\d{2}))?(a|am|p|pm)?$/)
    if (!match) return null
    let hours = Number(match[1])
    const minutes = match[2] === undefined ? 0 : Number(match[2])
    const suffix = match[3]
    if (minutes > 59) return null
    if (suffix) {
        if (hours < 1 || hours > 12) return null
        if (hours === 12) hours = 0
        if (suffix.startsWith("p")) hours += 12
    } else if (hours === 24 && minutes === 0 && allowEndOfDay) {
        return minutesToTime(END_OF_DAY)
    }
    if (hours > 23) return null
    return minutesToTime(hours * 60 + minutes)
}

/** Every quarter hour of the day for a start; for an end, every quarter hour after `after`, up to 24:00 */
export function timeOptions(after?: string): string[] {
    const first = after === undefined ? 0 : (Math.floor(timeToMinutes(after) / STEP) + 1) * STEP
    const last = after === undefined ? END_OF_DAY - STEP : END_OF_DAY
    const options: string[] = []
    for (let minutes = first; minutes <= last; minutes += STEP) options.push(minutesToTime(minutes))
    return options
}

/** The end after the start moves from `oldStart` to `newStart`, so the block keeps its length; never past 24:00 */
export function keepLength(oldStart: string, newStart: string, end: string): string {
    const moved = timeToMinutes(end) + timeToMinutes(newStart) - timeToMinutes(oldStart)
    return minutesToTime(Math.min(moved, END_OF_DAY))
}

/** 90 reads "1 h 30 min" */
export function formatLength(minutes: number): string {
    const hours = Math.floor(minutes / 60)
    const rest = minutes % 60
    return [hours ? `${hours} h` : "", rest ? `${rest} min` : ""].filter(Boolean).join(" ")
}