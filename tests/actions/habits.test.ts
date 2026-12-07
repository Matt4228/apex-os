import { createHabit, stepHabitCount, toggleHabitActive, toggleHabitLog, updateHabit } from "@/app/actions/habits"
import { Prisma } from "@prisma/client"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { mockedAuth } from "../mocks/auth"
import { prismaMock } from "../mocks/prismaMock"

// The user's today is 2026-09-02, the day most of these tests log
vi.mock("@/lib/user-today", () => ({ getUserToday: vi.fn(async () => "2026-09-02") }))

const ownedHabit = {
    id: "habit-1",
    userId: "user-1",
    title: "Read",
    category: null,
    frequency: "daily" as const,
    targetPerWeek: 7,
    targetPerDay: 1,
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
}

/** A habit with a target of 3 a day, like "3 applications" */
const countedHabit = { ...ownedHabit, targetPerDay: 3 }
const day = new Date("2026-09-02T00:00:00Z")
const key = { habitId_completedOn: { habitId: "habit-1", completedOn: day } }
/** countedHabit's settings, as they're saved on a log */
const settings = { target: 3, weekTarget: 7, frequency: "daily" as const }
const prismaError = (code: string) => new Prisma.PrismaClientKnownRequestError("Database error", { code, clientVersion: "7.7.0" })

describe("toggleHabitLog", () => {
    beforeEach(() => {
        mockedAuth.mockReset()
    })

    it("returns Unauthorized when there is no session", async () => {
        mockedAuth.mockResolvedValue(null)

        const result = await toggleHabitLog("habit-1", "2026-09-02")

        expect(result).toEqual({ error: "Unauthorized" })
        expect(prismaMock.habitLog.create).not.toHaveBeenCalled()
    })

    it("refuses to toggle a log for a habit owned by another user", async () => {
        mockedAuth.mockResolvedValue({ user: { id: "attacker" } } as never)
        prismaMock.habit.findFirst.mockResolvedValue(null)

        const result = await toggleHabitLog("victim-habit", "2026-09-02")

        expect(prismaMock.habit.findFirst).toHaveBeenCalledWith({
            where: { id: "victim-habit", userId: "attacker" },
        })
        expect(result).toEqual({ error: "Not found" })
        expect(prismaMock.habitLog.create).not.toHaveBeenCalled()
        expect(prismaMock.habitLog.delete).not.toHaveBeenCalled()
    })

    it("adds a log when that day has none", async () => {
        mockedAuth.mockResolvedValue({ user: { id: "user-1" } } as never)
        prismaMock.habit.findFirst.mockResolvedValue(ownedHabit)
        prismaMock.habitLog.deleteMany.mockResolvedValue({ count: 0 })
        const log = { id: "log-1", habitId: "habit-1", completedOn: new Date("2026-09-02T00:00:00Z"), note: null, count: 1, target: 1, weekTarget: 7, frequency: "daily" as const, createdAt: new Date() }
        prismaMock.habitLog.create.mockResolvedValue(log)

        const result = await toggleHabitLog("habit-1", "2026-09-02")

        expect(result).toEqual({ action: "added", date: "2026-09-02", log })
    })

    it("removes the day's log when there is one, without adding another", async () => {
        mockedAuth.mockResolvedValue({ user: { id: "user-1" } } as never)
        prismaMock.habit.findFirst.mockResolvedValue(ownedHabit)
        prismaMock.habitLog.deleteMany.mockResolvedValue({ count: 1 })

        const result = await toggleHabitLog("habit-1", "2026-09-02")

        expect(result).toEqual({ action: "removed", date: "2026-09-02" })
        expect(prismaMock.habitLog.create).not.toHaveBeenCalled()
    })

    it("stores the check-in as the calendar day, whatever the server's timezone", async () => {
        mockedAuth.mockResolvedValue({ user: { id: "user-1" } } as never)
        prismaMock.habit.findFirst.mockResolvedValue(ownedHabit)
        prismaMock.habitLog.deleteMany.mockResolvedValue({ count: 0 })

        await toggleHabitLog("habit-1", "2026-09-02")

        const day = new Date("2026-09-02T00:00:00Z")
        expect(prismaMock.habitLog.deleteMany).toHaveBeenCalledWith({ where: { habitId: "habit-1", completedOn: day } })
        expect(prismaMock.habitLog.create).toHaveBeenCalledWith({
            data: { habitId: "habit-1", completedOn: day, target: 1, weekTarget: 7, frequency: "daily" },
        })
    })

    it("reports the day as logged when a second click's add loses the race to the first", async () => {
        mockedAuth.mockResolvedValue({ user: { id: "user-1" } } as never)
        prismaMock.habit.findFirst.mockResolvedValue(ownedHabit)
        prismaMock.habitLog.deleteMany.mockResolvedValue({ count: 0 })
        prismaMock.habitLog.create.mockRejectedValue(
            new Prisma.PrismaClientKnownRequestError("Unique constraint failed", { code: "P2002", clientVersion: "7.7.0" }),
        )

        expect(await toggleHabitLog("habit-1", "2026-09-02")).toEqual({ action: "added", date: "2026-09-02" })
    })

    it("lets other database errors through", async () => {
        mockedAuth.mockResolvedValue({ user: { id: "user-1" } } as never)
        prismaMock.habit.findFirst.mockResolvedValue(ownedHabit)
        prismaMock.habitLog.deleteMany.mockResolvedValue({ count: 0 })
        prismaMock.habitLog.create.mockRejectedValue(new Error("connection lost"))

        await expect(toggleHabitLog("habit-1", "2026-09-02")).rejects.toThrow("connection lost")
    })

    it.each(["", "yesterday", "2026-9-2", "2026-02-30", "2026-09-02T00:00:00Z"])("rejects %j as a date", async date => {
        mockedAuth.mockResolvedValue({ user: { id: "user-1" } } as never)
        prismaMock.habit.findFirst.mockResolvedValue(ownedHabit)

        expect(await toggleHabitLog("habit-1", date)).toEqual({ error: "Invalid date" })
        expect(prismaMock.habitLog.deleteMany).not.toHaveBeenCalled()
        expect(prismaMock.habitLog.create).not.toHaveBeenCalled()
    })

    it("refuses a future day", async () => {
        mockedAuth.mockResolvedValue({ user: { id: "user-1" } } as never)
        prismaMock.habit.findFirst.mockResolvedValue(ownedHabit)

        expect(await toggleHabitLog("habit-1", "2026-09-03")).toEqual({ error: "Can't log a future day" })
        expect(prismaMock.habitLog.deleteMany).not.toHaveBeenCalled()
    })
})

describe("stepHabitCount", () => {
    beforeEach(() => {
        mockedAuth.mockReset()
        mockedAuth.mockResolvedValue({ user: { id: "user-1" } } as never)
        prismaMock.habit.findFirst.mockResolvedValue(countedHabit)
    })

    it("returns Unauthorized when there is no session", async () => {
        mockedAuth.mockResolvedValue(null)

        expect(await stepHabitCount("habit-1", "2026-09-02", 1)).toEqual({ error: "Unauthorized" })
        expect(prismaMock.habitLog.upsert).not.toHaveBeenCalled()
    })

    it("refuses someone else's habit", async () => {
        mockedAuth.mockResolvedValue({ user: { id: "attacker" } } as never)
        prismaMock.habit.findFirst.mockResolvedValue(null)

        expect(await stepHabitCount("victim-habit", "2026-09-02", 1)).toEqual({ error: "Not found" })
        expect(prismaMock.habit.findFirst).toHaveBeenCalledWith({ where: { id: "victim-habit", userId: "attacker" } })
        expect(prismaMock.habitLog.upsert).not.toHaveBeenCalled()
    })

    it("refuses a bad date", async () => {
        expect(await stepHabitCount("habit-1", "2026-02-30", 1)).toEqual({ error: "Invalid date" })
    })

    it("refuses a future date", async () => {
        expect(await stepHabitCount("habit-1", "2026-09-03", 1)).toEqual({ error: "Can't log a future day" })
        expect(prismaMock.habitLog.upsert).not.toHaveBeenCalled()
    })

    it.each([2, 0, -2])("refuses a step of %d", async delta => {
        expect(await stepHabitCount("habit-1", "2026-09-02", delta)).toEqual({ error: "Invalid step" })
        expect(prismaMock.habitLog.upsert).not.toHaveBeenCalled()
    })

    it("adds the first one of the day with the habit's settings", async () => {
        prismaMock.habitLog.findUnique.mockResolvedValue(null)
        prismaMock.habitLog.upsert.mockResolvedValue({ count: 1 } as never)

        expect(await stepHabitCount("habit-1", "2026-09-02", 1)).toEqual({ date: "2026-09-02", count: 1 })
        expect(prismaMock.habitLog.upsert).toHaveBeenCalledWith({
            where: key,
            create: { habitId: "habit-1", completedOn: day, count: 1, ...settings },
            update: { count: { increment: 1 }, ...settings },
        })
    })

    it("adds one to an earlier day without touching its saved settings", async () => {
        prismaMock.habitLog.findUnique.mockResolvedValue({ count: 1 } as never)
        prismaMock.habitLog.upsert.mockResolvedValue({ count: 2 } as never)

        expect(await stepHabitCount("habit-1", "2026-09-01", 1)).toEqual({ date: "2026-09-01", count: 2 })
        expect(prismaMock.habitLog.upsert).toHaveBeenCalledWith(expect.objectContaining({ update: { count: { increment: 1 } } }))
    })

    it("stops at 99", async () => {
        prismaMock.habitLog.findUnique.mockResolvedValue({ count: 99 } as never)

        expect(await stepHabitCount("habit-1", "2026-09-02", 1)).toEqual({ error: "That's the most a day can hold" })
        expect(prismaMock.habitLog.upsert).not.toHaveBeenCalled()
    })

    it("counts a tap that raced the first one", async () => {
        prismaMock.habitLog.findUnique.mockResolvedValue(null)
        prismaMock.habitLog.upsert.mockRejectedValue(prismaError("P2002"))
        prismaMock.habitLog.update.mockResolvedValue({ count: 2 } as never)

        expect(await stepHabitCount("habit-1", "2026-09-02", 1)).toEqual({ date: "2026-09-02", count: 2 })
        expect(prismaMock.habitLog.update).toHaveBeenCalledWith({ where: key, data: { count: { increment: 1 }, ...settings } })
    })

    it("lets other database errors through", async () => {
        prismaMock.habitLog.findUnique.mockResolvedValue(null)
        prismaMock.habitLog.upsert.mockRejectedValue(new Error("connection lost"))

        await expect(stepHabitCount("habit-1", "2026-09-02", 1)).rejects.toThrow("connection lost")
    })

    it("takes one away", async () => {
        prismaMock.habitLog.findUnique.mockResolvedValue({ count: 2 } as never)
        prismaMock.habitLog.update.mockResolvedValue({ count: 1 } as never)

        expect(await stepHabitCount("habit-1", "2026-09-02", -1)).toEqual({ date: "2026-09-02", count: 1 })
        expect(prismaMock.habitLog.update).toHaveBeenCalledWith({ where: key, data: { count: { decrement: 1 }, ...settings } })
        expect(prismaMock.habitLog.deleteMany).not.toHaveBeenCalled()
    })

    it("removes the day when it reaches zero", async () => {
        prismaMock.habitLog.findUnique.mockResolvedValue({ count: 1 } as never)
        prismaMock.habitLog.update.mockResolvedValue({ count: 0 } as never)

        expect(await stepHabitCount("habit-1", "2026-09-02", -1)).toEqual({ date: "2026-09-02", count: 0 })
        expect(prismaMock.habitLog.deleteMany).toHaveBeenCalledWith({
            where: { habitId: "habit-1", completedOn: day, count: { lte: 0 } },
        })
    })

    it("does nothing taking one from an empty day", async () => {
        prismaMock.habitLog.findUnique.mockResolvedValue(null)

        expect(await stepHabitCount("habit-1", "2026-09-02", -1)).toEqual({ date: "2026-09-02", count: 0 })
        expect(prismaMock.habitLog.update).not.toHaveBeenCalled()
    })

    it("returns zero when the day was removed meanwhile", async () => {
        prismaMock.habitLog.findUnique.mockResolvedValue({ count: 1 } as never)
        prismaMock.habitLog.update.mockRejectedValue(prismaError("P2025"))

        expect(await stepHabitCount("habit-1", "2026-09-02", -1)).toEqual({ date: "2026-09-02", count: 0 })
    })
})

const habitForm = (fields: Record<string, string>) => {
    const formData = new FormData()
    for (const [key, value] of Object.entries(fields)) formData.set(key, value)
    return formData
}

describe("updateHabit", () => {
    beforeEach(() => {
        mockedAuth.mockReset()
    })

    const edit = { title: "Read 20 pages", category: "", frequency: "weekly", targetPerWeek: "3" }

    it("returns Unauthorized when there is no session", async () => {
        mockedAuth.mockResolvedValue(null)

        expect(await updateHabit("habit-1", habitForm(edit))).toEqual({ error: "Unauthorized" })
        expect(prismaMock.habit.update).not.toHaveBeenCalled()
    })

    it("refuses to edit another user's habit", async () => {
        mockedAuth.mockResolvedValue({ user: { id: "attacker" } } as never)
        prismaMock.habit.findFirst.mockResolvedValue(null)

        expect(await updateHabit("victim-habit", habitForm(edit))).toEqual({ error: "Not found" })
        expect(prismaMock.habit.findFirst).toHaveBeenCalledWith({ where: { id: "victim-habit", userId: "attacker" } })
        expect(prismaMock.habit.update).not.toHaveBeenCalled()
    })

    it("rejects a habit with no title", async () => {
        mockedAuth.mockResolvedValue({ user: { id: "user-1" } } as never)

        expect(await updateHabit("habit-1", habitForm({ ...edit, title: "" }))).toEqual({ error: "Invalid input" })
        expect(prismaMock.habit.update).not.toHaveBeenCalled()
    })

    it("saves the new fields, with no category as null", async () => {
        mockedAuth.mockResolvedValue({ user: { id: "user-1" } } as never)
        prismaMock.habit.findFirst.mockResolvedValue(ownedHabit)
        prismaMock.habit.update.mockResolvedValue({ ...ownedHabit, title: "Read 20 pages" })

        await updateHabit("habit-1", habitForm(edit))

        expect(prismaMock.habit.update).toHaveBeenCalledWith({
            where: { id: "habit-1" },
            data: { title: "Read 20 pages", category: null, frequency: "weekly", targetPerWeek: 3, targetPerDay: 1 },
        })
    })

    it("saves the per-day target", async () => {
        mockedAuth.mockResolvedValue({ user: { id: "user-1" } } as never)
        prismaMock.habit.findFirst.mockResolvedValue(ownedHabit)
        prismaMock.habit.update.mockResolvedValue(countedHabit)

        await updateHabit("habit-1", habitForm({ ...edit, targetPerDay: "3" }))

        expect(prismaMock.habit.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ targetPerDay: 3 }) }))
    })

    it("rejects a per-day target over 20", async () => {
        mockedAuth.mockResolvedValue({ user: { id: "user-1" } } as never)

        expect(await updateHabit("habit-1", habitForm({ ...edit, targetPerDay: "21" }))).toEqual({ error: "Invalid input" })
        expect(prismaMock.habit.update).not.toHaveBeenCalled()
    })

    it("moves today's log to the new settings and leaves earlier days alone", async () => {
        mockedAuth.mockResolvedValue({ user: { id: "user-1" } } as never)
        prismaMock.habit.findFirst.mockResolvedValue(countedHabit)
        prismaMock.habit.update.mockResolvedValue({ ...countedHabit, targetPerDay: 5, targetPerWeek: 6 })

        await updateHabit("habit-1", habitForm({ title: "Apply to jobs", category: "", frequency: "daily", targetPerWeek: "6", targetPerDay: "5" }))

        expect(prismaMock.habitLog.updateMany).toHaveBeenCalledTimes(1)
        expect(prismaMock.habitLog.updateMany).toHaveBeenCalledWith({
            where: { habitId: "habit-1", completedOn: day },
            data: { target: 5, weekTarget: 6, frequency: "daily" },
        })
    })
})

describe("createHabit", () => {
    beforeEach(() => {
        mockedAuth.mockReset()
    })

    it("saves the per-day target", async () => {
        mockedAuth.mockResolvedValue({ user: { id: "user-1" } } as never)
        prismaMock.habit.create.mockResolvedValue(countedHabit)

        await createHabit(habitForm({ title: "Apply to jobs", category: "", frequency: "daily", targetPerWeek: "5", targetPerDay: "3" }))

        expect(prismaMock.habit.create).toHaveBeenCalledWith({ data: expect.objectContaining({ targetPerDay: 3 }) })
    })
})

describe("toggleHabitActive", () => {
    beforeEach(() => {
        mockedAuth.mockReset()
    })

    it("refuses to pause another user's habit", async () => {
        mockedAuth.mockResolvedValue({ user: { id: "attacker" } } as never)
        prismaMock.habit.findFirst.mockResolvedValue(null)

        expect(await toggleHabitActive("victim-habit", false)).toEqual({ error: "Not found" })
        expect(prismaMock.habit.update).not.toHaveBeenCalled()
    })

    it("pauses the owner's habit", async () => {
        mockedAuth.mockResolvedValue({ user: { id: "user-1" } } as never)
        prismaMock.habit.findFirst.mockResolvedValue(ownedHabit)

        await toggleHabitActive("habit-1", false)

        expect(prismaMock.habit.update).toHaveBeenCalledWith({ where: { id: "habit-1" }, data: { isActive: false } })
    })
})
