// tests/lib/habit-history.test.ts
import { HEATMAP_WEEKS, bestDayStreak, bestWeekStreak, dayStreak, heatmapDays, heatmapStart, monthLabels, splitLogs, weekOf, weekStates, weekStreak, weekTargets, type SavedLog } from "@/lib/habitHistory"
import { toDateInputValue } from "@/lib/dates"
import { describe, expect, it } from "vitest"

// 2026-10-14 is a Wednesday; its week runs Sunday Oct 11 to Saturday Oct 17
const TODAY = "2026-10-14"

describe("heatmapStart", () => {
    it("starts on the Sunday eleven weeks before this week's", () => {
        expect(toDateInputValue(heatmapStart(TODAY))).toBe("2026-07-26")
    })
})

describe("heatmapDays", () => {
    it("covers twelve whole weeks, Sunday first", () => {
        const days = heatmapDays([], TODAY)

        expect(days).toHaveLength(HEATMAP_WEEKS * 7)
        expect(days[0]).toBe("none")
    })

    it("marks logged days, and leaves days after today empty", () => {
        const days = heatmapDays(["2026-07-26", "2026-10-13", "2026-10-14"], TODAY)
        const last = days.slice(-7) // this week, Sunday to Saturday

        expect(days[0]).toBe("done")
        expect(last).toEqual(["none", "none", "done", "done", null, null, null])
    })
})

describe("weekOf", () => {
    it("lists this week from Sunday, true where logged", () => {
        expect(weekOf(["2026-10-11", "2026-10-14", "2026-10-04"], TODAY)).toEqual([true, false, false, true, false, false, false])
    })
})

describe("dayStreak", () => {
    it("counts the days in a row up to today", () => {
        expect(dayStreak(["2026-10-12", "2026-10-13", "2026-10-14"], TODAY)).toBe(3)
    })

    it("still counts the run ending yesterday before today is logged", () => {
        expect(dayStreak(["2026-10-12", "2026-10-13"], TODAY)).toBe(2)
    })

    it("stops at the first missed day", () => {
        expect(dayStreak(["2026-10-10", "2026-10-12", "2026-10-13", "2026-10-14"], TODAY)).toBe(3)
    })

    it("is zero with nothing logged yesterday or today", () => {
        expect(dayStreak(["2026-10-11"], TODAY)).toBe(0)
        expect(dayStreak([], TODAY)).toBe(0)
    })
})

describe("weekStreak", () => {
    // Weeks run Sunday to Saturday: Sep 20, Sep 27, Oct 4, and this week from Oct 11
    const earlier = ["2026-09-23", "2026-09-28", "2026-09-30", "2026-10-02", "2026-10-05", "2026-10-06", "2026-10-08"]

    it("counts the weeks in a row that hit the target, not breaking on a week still under way", () => {
        expect(weekStreak([...earlier, "2026-10-12", "2026-10-13"], TODAY, 3)).toBe(2)
    })

    it("counts this week once it hits the target", () => {
        expect(weekStreak([...earlier, "2026-10-11", "2026-10-12", "2026-10-13"], TODAY, 3)).toBe(3)
    })

    it("is zero when last week fell short", () => {
        expect(weekStreak(["2026-09-28", "2026-09-30", "2026-10-02", "2026-10-05"], TODAY, 3)).toBe(0)
    })
})

describe("bestDayStreak", () => {
    it("finds the longest run of days ever, wherever it was", () => {
        expect(bestDayStreak(["2026-09-01", "2026-09-02", "2026-09-03", "2026-09-10", "2026-10-13", "2026-10-14"])).toBe(3)
    })

    it("is zero with no logs", () => {
        expect(bestDayStreak([])).toBe(0)
    })
})

describe("bestWeekStreak", () => {
    it("finds the longest run of weeks that hit the target", () => {
        // Weeks of Aug 30 and Sep 6 hit 2, Sep 13 has 1, Sep 20 hits 2
        const days = ["2026-08-31", "2026-09-01", "2026-09-07", "2026-09-08", "2026-09-14", "2026-09-21", "2026-09-22"]
        expect(bestWeekStreak(days, 2)).toBe(2)
    })
})

describe("monthLabels", () => {
    it("labels the first week of each month, dropping a label the next one would crowd", () => {
        // Weeks start Jul 26, Aug 2... so Jul has only its first column, right before Aug
        expect(monthLabels(TODAY)).toEqual([{ col: 1, label: "Aug" }, { col: 6, label: "Sep" }, { col: 10, label: "Oct" }])
    })

    it("keeps the first month when it has room", () => {
        expect(monthLabels("2026-10-25")).toEqual([{ col: 0, label: "Aug" }, { col: 4, label: "Sep" }, { col: 8, label: "Oct" }])
    })
})

// A saved log: the day, how many, and the habit's settings that day
const log = (day: string, count: number, target: number, weekTarget = 7): SavedLog => ({ completedOn: new Date(`${day}T00:00:00Z`), count, target, weekTarget })

describe("splitLogs", () => {
    it("sorts days into done and partial by each log's own target", () => {
        const { done, partial } = splitLogs([
            log("2026-10-05", 3, 3), log("2026-10-06", 2, 3), log("2026-10-07", 4, 3), log("2026-10-08", 3, 5),
        ])
        expect(done).toEqual(["2026-10-05", "2026-10-07"])
        expect(partial).toEqual(["2026-10-06", "2026-10-08"])
    })

    it("treats a yes/no log as done", () => {
        expect(splitLogs([log("2026-10-05", 1, 1)]).done).toEqual(["2026-10-05"])
    })
})

describe("weekTargets", () => {
    it("keys each week by its Sunday, using the latest row's weekTarget", () => {
        const map = weekTargets([log("2026-10-05", 1, 1, 5), log("2026-10-08", 1, 1, 6), log("2026-10-12", 1, 1, 4)])
        expect(map.get("2026-10-04")).toBe(6)
        expect(map.get("2026-10-11")).toBe(4)
    })
})

describe("heatmapDays with partial days", () => {
    it("marks done, partial and empty days", () => {
        expect(heatmapDays(["2026-10-14"], TODAY, ["2026-10-13"]).slice(-7))
            .toEqual(["none", "none", "partial", "done", null, null, null])
    })
})

describe("weekStates", () => {
    it("lists this week Sunday first as done, partial or none", () => {
        expect(weekStates(["2026-10-11"], ["2026-10-12"], TODAY))
            .toEqual(["done", "partial", "none", "none", "none", "none", "none"])
    })
})

describe("weekStreak with saved week targets", () => {
    const lastWeek = ["2026-10-05", "2026-10-06", "2026-10-07"]

    it("judges a finished week by its saved target after the habit's target went up", () => {
        expect(weekStreak(lastWeek, TODAY, 5, new Map([["2026-10-04", 3]]))).toBe(1)
        expect(weekStreak(lastWeek, TODAY, 5)).toBe(0) // without saved targets, as before
    })

    it("judges the current week by the current target", () => {
        const days = [...lastWeek, "2026-10-11", "2026-10-12", "2026-10-13"]
        expect(weekStreak(days, TODAY, 5, new Map([["2026-10-04", 3], ["2026-10-11", 3]]))).toBe(1)
    })
})

describe("bestWeekStreak with saved week targets", () => {
    it("keeps old weeks as hits after the target is raised", () => {
        const days = ["2026-09-21", "2026-09-22", "2026-09-28", "2026-09-29"]
        expect(bestWeekStreak(days, 4, new Map([["2026-09-20", 2], ["2026-09-27", 2]]))).toBe(2)
        expect(bestWeekStreak(days, 4)).toBe(0)
    })
})
