// tests/lib/time-input.test.ts
import { describe, expect, it } from "vitest"
import { formatLength, keepLength, parseTypedTime, timeOptions } from "@/lib/time-input"

describe("parseTypedTime", () => {
    it.each([
        ["7", "07:00"], ["07", "07:00"], ["19", "19:00"], ["730", "07:30"], ["1930", "19:30"],
        ["7:30", "07:30"], ["19:30", "19:30"], ["730p", "19:30"], ["7pm", "19:00"], ["7 PM", "19:00"],
        ["12a", "00:00"], ["12p", "12:00"], ["12:15am", "00:15"], ["9:05", "09:05"], [" 8:45 ", "08:45"],
    ])("reads %j as %s", (text, time) => {
        expect(parseTypedTime(text)).toBe(time)
    })

    it.each(["", "abc", "25", "7:75", "13pm", "0p", "24:00"])("rejects %j", text => {
        expect(parseTypedTime(text)).toBeNull()
    })

    it("accepts 24:00 only for an end", () => {
        expect(parseTypedTime("24:00", { allowEndOfDay: true })).toBe("24:00")
        expect(parseTypedTime("24", { allowEndOfDay: true })).toBe("24:00")
    })
})

describe("timeOptions", () => {
    it("lists the whole day in 15-minute steps for a start", () => {
        const options = timeOptions()
        expect(options).toHaveLength(96)
        expect(options[0]).toBe("00:00")
        expect(options[95]).toBe("23:45")
    })

    it("starts an end list 15 minutes after the start and ends at 24:00", () => {
        const options = timeOptions("09:00")
        expect(options[0]).toBe("09:15")
        expect(options.at(-1)).toBe("24:00")
    })

    it("starts after an odd start on the next quarter hour", () => {
        expect(timeOptions("09:05")[0]).toBe("09:15")
    })
})

describe("keepLength", () => {
    it("moves the end by as much as the start moved", () => {
        expect(keepLength("09:00", "09:30", "10:00")).toBe("10:30")
        expect(keepLength("09:00", "08:15", "10:00")).toBe("09:15")
    })

    it("stops at the end of the day", () => {
        expect(keepLength("09:00", "23:30", "10:00")).toBe("24:00")
    })
})

describe("formatLength", () => {
    it.each([[15, "15 min"], [60, "1 h"], [90, "1 h 30 min"], [120, "2 h"]])("%i minutes reads %s", (minutes, text) => {
        expect(formatLength(minutes)).toBe(text)
    })
})