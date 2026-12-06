"use server"

import { prisma } from "@/lib/prisma"
import { auth } from "@/lib/auth"
import { Prisma, type Habit } from "@prisma/client"
import { getUserToday } from "@/lib/user-today"
import { z } from "zod"
import { parseDateOnly, toDateInputValue } from "@/lib/dates"

const habitSchema = z.object({
  title: z.string().min(1),
  category: z.string().optional(),
  frequency: z.enum(["daily", "weekly"]),
  targetPerWeek: z.string(),
  targetPerDay: z.coerce.number().int().min(1).max(20).default(1),
})

// A real calendar day as "YYYY-MM-DD". The round trip rejects days like "2026-02-30", which Date would roll forward.
// One refine, not .regex() then .refine(): zod still runs a refine after a failed regex, and a bad string would throw
const dateSchema = z.string().refine(day => /^\d{4}-\d{2}-\d{2}$/.test(day) && toDateInputValue(parseDateOnly(day)) === day)

/** The habit form's fields. A form with no per-day field (an older page) gets 1 */
const parseHabitForm = (formData: FormData) =>
  habitSchema.safeParse({
    title: formData.get("title"),
    category: formData.get("category") || undefined,
    frequency: formData.get("frequency"),
    targetPerWeek: formData.get("targetPerWeek"),
    targetPerDay: formData.get("targetPerDay") ?? undefined,
  })

/** A habit's settings as a day's log saves them, so changing a setting later never rewrites that day */
const settingsOf = (habit: Pick<Habit, "targetPerDay" | "targetPerWeek" | "frequency">) => ({
  target: habit.targetPerDay,
  weekTarget: habit.targetPerWeek,
  frequency: habit.frequency,
})

/** The most a single day can count */
const MAX_DAY_COUNT = 99

export async function createHabit(formData: FormData) {
  const session = await auth()
  if (!session?.user?.id) return { error: "Unauthorized" }

  const parsed = parseHabitForm(formData)

  if (!parsed.success) return { error: "Invalid input" }

  const habit = await prisma.habit.create({
    data: {
      userId: session.user.id,
      title: parsed.data.title,
      category: parsed.data.category || null,
      frequency: parsed.data.frequency,
      targetPerWeek: parseInt(parsed.data.targetPerWeek),
      targetPerDay: parsed.data.targetPerDay,
      isActive: true,
    },
  })

  return { habit: { ...habit, logs: [] } }
}

export async function updateHabit(habitId: string, formData: FormData) {
  const session = await auth()
  if (!session?.user?.id) return { error: "Unauthorized" }

  const parsed = parseHabitForm(formData)
  if (!parsed.success) return { error: "Invalid input" }

  // Only the owner's habit: someone else's id finds nothing
  const owned = await prisma.habit.findFirst({ where: { id: habitId, userId: session.user.id } })
  if (!owned) return { error: "Not found" }

  const habit = await prisma.habit.update({
    where: { id: habitId },
    data: {
      title: parsed.data.title,
      category: parsed.data.category || null,
      frequency: parsed.data.frequency,
      targetPerWeek: parseInt(parsed.data.targetPerWeek),
      targetPerDay: parsed.data.targetPerDay,
    },
  })

  // Today's log takes the new settings; earlier days keep the ones they had
  const today = parseDateOnly(await getUserToday())
  await prisma.habitLog.updateMany({ where: { habitId, completedOn: today }, data: settingsOf(habit) })

  return { habit }
}

export async function deleteHabit(habitId: string) {
  const session = await auth()
  if (!session?.user?.id) return { error: "Unauthorized" }

  await prisma.habit.delete({
    where: { id: habitId, userId: session.user.id },
  })
}

export async function toggleHabitLog(habitId: string, date: string) {
  const session = await auth()
  if (!session?.user?.id) return { error: "Unauthorized" }

  const habit = await prisma.habit.findFirst({
    where: { id: habitId, userId: session.user.id },
  })
  if (!habit) return { error: "Not found" }

  if (!dateSchema.safeParse(date).success) return { error: "Invalid date" }
  // The page disables future days, but a request can still name one
  if (date > (await getUserToday())) return { error: "Can't log a future day" }
  const completedOn = parseDateOnly(date)

  // A unique index allows one log per habit per day. Checking for a log and then adding one let two quick clicks
  // both see nothing and both add. Now the remove comes first, and a second add is stopped by the index
  const removed = await prisma.habitLog.deleteMany({ where: { habitId, completedOn } })
  if (removed.count > 0) return { action: "removed", date }

  try {
    const log = await prisma.habitLog.create({ data: { habitId, completedOn, ...settingsOf(habit) } })
    return { action: "added", date, log }
  } catch (error) {
    // Another request added this day's log between the remove and the add: either way the day is logged
    if (isUniqueViolation(error)) return { action: "added", date }
    throw error
  }
}

/**
 * Add one to a day's count or take one away, for habits with a target above 1 a day. A day at 0 has no log.
 * Returns the day's count after the step
 */
export async function stepHabitCount(habitId: string, date: string, delta: number) {
  const session = await auth()
  if (!session?.user?.id) return { error: "Unauthorized" }

  const habit = await prisma.habit.findFirst({ where: { id: habitId, userId: session.user.id } })
  if (!habit) return { error: "Not found" }

  if (!dateSchema.safeParse(date).success) return { error: "Invalid date" }
  const today = await getUserToday()
  if (date > today) return { error: "Can't log a future day" }
  if (delta !== 1 && delta !== -1) return { error: "Invalid step" }

  const completedOn = parseDateOnly(date)
  const where = { habitId_completedOn: { habitId, completedOn } }
  // Today follows the habit's current settings; an earlier day keeps the ones saved on it
  const settings = date === today ? settingsOf(habit) : {}
  const existing = await prisma.habitLog.findUnique({ where })

  if (delta === 1) {
    if (existing && existing.count >= MAX_DAY_COUNT) return { error: "That's the most a day can hold" }
    const data = { count: { increment: 1 }, ...settings }
    try {
      const log = await prisma.habitLog.upsert({
        where,
        create: { habitId, completedOn, count: 1, ...settingsOf(habit) },
        update: data,
      })
      return { date, count: log.count }
    } catch (error) {
      // Two first taps at once: both found no log, and one create lost to the unique index. Count it on the other's row
      if (!isUniqueViolation(error)) throw error
      const log = await prisma.habitLog.update({ where, data })
      return { date, count: log.count }
    }
  }

  if (!existing) return { date, count: 0 }
  try {
    const log = await prisma.habitLog.update({ where, data: { count: { decrement: 1 }, ...settings } })
    if (log.count > 0) return { date, count: log.count }
    // A day at 0 has no log, the same as a day never logged. The count check spares a row another tap just raised
    await prisma.habitLog.deleteMany({ where: { habitId, completedOn, count: { lte: 0 } } })
    return { date, count: 0 }
  } catch (error) {
    // Another tab removed the day first
    if (isNotFound(error)) return { date, count: 0 }
    throw error
  }
}

function isUniqueViolation(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002"
}

function isNotFound(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025"
}

/** Pause (false) or resume (true) a habit. A paused habit leaves Today and keeps its history */
export async function toggleHabitActive(habitId: string, isActive: boolean) {
  const session = await auth()
  if (!session?.user?.id) return { error: "Unauthorized" }

  const owned = await prisma.habit.findFirst({ where: { id: habitId, userId: session.user.id } })
  if (!owned) return { error: "Not found" }

  await prisma.habit.update({ where: { id: habitId }, data: { isActive } })
}