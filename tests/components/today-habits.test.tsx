// tests/components/today-habits.test.tsx
// @vitest-environment jsdom
import TodayHabits from "@/components/today/TodayHabits"
import { stepHabitCount, toggleHabitLog } from "@/app/actions/habits"
import type { DayState } from "@/lib/habitHistory"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/app/actions/habits", () => ({ stepHabitCount: vi.fn(), toggleHabitLog: vi.fn() }))

const habits = [{ id: "h1", title: "Read technical content", targetPerWeek: 7, targetPerDay: 1, todayCount: 0, weekCount: 3, doneToday: false }]

describe("TodayHabits", () => {
    beforeEach(() => {
        vi.mocked(toggleHabitLog).mockReset()
    })

    it("checks a habit off for today and counts it toward the week", async () => {
        const user = userEvent.setup()
        vi.mocked(toggleHabitLog).mockResolvedValue({ action: "added", date: "2026-10-11" } as never)
        render(<TodayHabits habits={habits} today="2026-10-11" />)

        await user.click(screen.getByRole("checkbox", { name: "Read technical content" }))

        expect(screen.getByRole("checkbox", { name: "Read technical content" })).toBeChecked()
        expect(screen.getByText("4/7 this week")).toBeInTheDocument()
        expect(toggleHabitLog).toHaveBeenCalledWith("h1", "2026-10-11")
    })

    it("unchecks it again and explains when saving fails", async () => {
        const user = userEvent.setup()
        vi.mocked(toggleHabitLog).mockResolvedValue({ error: "Unauthorized" })
        render(<TodayHabits habits={habits} today="2026-10-11" />)

        await user.click(screen.getByRole("checkbox", { name: "Read technical content" }))

        expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't update that habit")
        expect(screen.getByRole("checkbox", { name: "Read technical content" })).not.toBeChecked()
        expect(screen.getByText("3/7 this week")).toBeInTheDocument()
    })

    it("gives the title its own line, with the week's squares and count under it", () => {
        const week: DayState[] = ["done", "done", "done", "none", "none", "none", "none"]
        render(<TodayHabits habits={[{ ...habits[0], week }]} today="2026-10-14" />)

        const weekLine = screen.getByText("3/7 this week").parentElement!
        expect(screen.getByText("Read technical content").nextElementSibling).toBe(weekLine)
        expect(weekLine).toContainElement(screen.getByTestId("week-squares"))
    })

    it("makes the check a 44px tap target around its small circle", () => {
        render(<TodayHabits habits={habits} today="2026-10-14" />)

        expect(screen.getByRole("checkbox", { name: "Read technical content" })).toHaveClass("h-11", "w-11")
    })

    it("colors the check by the habit's category and fills today's square when checked", async () => {
        const user = userEvent.setup()
        vi.mocked(toggleHabitLog).mockResolvedValue({ action: "added", date: "2026-10-14" } as never)
        // 2026-10-14 is a Wednesday: the fourth square
        const week: DayState[] = ["done", "done", "none", "none", "none", "none", "none"]
        
        render(<TodayHabits habits={[{ ...habits[0], category: "Learning", weekCount: 2, week }]} today="2026-10-14" />)

        const squares = () => [...screen.getByTestId("week-squares").children]
        expect(screen.getByRole("checkbox", { name: "Read technical content" })).toHaveAttribute("data-cat", "1")
        expect(squares().map(s => s.className.includes("bg-cat-solid"))).toEqual(week.map(state => state === "done"))

        await user.click(screen.getByRole("checkbox", { name: "Read technical content" }))

        expect(squares()[3].className).toContain("bg-cat-solid")
        expect(screen.getByText("3/7 this week")).toBeInTheDocument()
    })
})

describe("TodayHabits counted habit", () => {
    // 3 applications a day, 5 full days a week. Sunday to Tuesday done; today, Wednesday, at 2 of 3
    const apply = {
        id: "h2",
        title: "Apply to jobs",
        targetPerWeek: 5,
        targetPerDay: 3,
        todayCount: 2,
        weekCount: 3,
        doneToday: false,
        week: ["done", "done", "done", "partial", "none", "none", "none"] as DayState[],
    }
    const add = () => screen.getByRole("button", { name: "Add one to Apply to jobs" })
    const remove = () => screen.getByRole("button", { name: "Remove one from Apply to jobs" })
    const todaySquare = () => screen.getByTestId("week-squares").children[3]

    beforeEach(() => {
        vi.mocked(stepHabitCount).mockReset()
        // A save that never finishes: anything on screen came from the tap alone
        vi.mocked(stepHabitCount).mockReturnValue(new Promise(() => {}))
    })

    it("keeps the checkbox for a yes/no habit", () => {
        render(<TodayHabits habits={[habits[0], apply]} today="2026-10-14" />)

        expect(screen.getByRole("checkbox", { name: "Read technical content" })).toBeInTheDocument()
        expect(screen.queryByRole("checkbox", { name: "Apply to jobs" })).not.toBeInTheDocument()
    })

    it("shows a plus button and today's count for a counted habit", () => {
        render(<TodayHabits habits={[apply]} today="2026-10-14" />)

        expect(add()).toHaveClass("h-11", "w-11")
        expect(screen.getByText("2 / 3")).toBeInTheDocument()
        expect(remove()).toBeEnabled()
        expect(todaySquare()).toHaveClass("bg-cat-solid/50")
    })

    it("adds one and counts the habit done at its target", async () => {
        const user = userEvent.setup()
        render(<TodayHabits habits={[{ ...habits[0], todayCount: 1, doneToday: true }, apply]} today="2026-10-14" />)
        expect(screen.getByText("1 left")).toBeInTheDocument()

        await user.click(add())

        expect(screen.getByText("3 / 3")).toBeInTheDocument()
        expect(screen.getByText("All done")).toBeInTheDocument()
        expect(screen.getByText("4/5 this week")).toBeInTheDocument()
        expect(todaySquare()).toHaveClass("bg-cat-solid")
        expect(todaySquare()).not.toHaveClass("bg-cat-solid/50")
        expect(stepHabitCount).toHaveBeenCalledWith("h2", "2026-10-14", 1)
    })

    it("keeps a habit past its target done", async () => {
        const user = userEvent.setup()
        render(<TodayHabits habits={[{ ...apply, todayCount: 3, weekCount: 4, doneToday: true }]} today="2026-10-14" />)

        await user.click(add())

        expect(screen.getByText("4 / 3")).toBeInTheDocument()
        expect(screen.getByText("4/5 this week")).toBeInTheDocument()
        expect(screen.getByText("All done")).toBeInTheDocument()
    })

    it("takes one away, and a done day goes back to partial", async () => {
        const user = userEvent.setup()
        render(<TodayHabits habits={[{ ...apply, todayCount: 3, weekCount: 4, doneToday: true }]} today="2026-10-14" />)

        await user.click(remove())

        expect(screen.getByText("2 / 3")).toBeInTheDocument()
        expect(screen.getByText("3/5 this week")).toBeInTheDocument()
        expect(screen.getByText("1 left")).toBeInTheDocument()
        expect(todaySquare()).toHaveClass("bg-cat-solid/50")
        expect(stepHabitCount).toHaveBeenCalledWith("h2", "2026-10-14", -1)
    })

    it("disables remove at zero", () => {
        render(<TodayHabits habits={[{ ...apply, todayCount: 0 }]} today="2026-10-14" />)

        expect(remove()).toBeDisabled()
    })

    it("puts it back when the server says no", async () => {
        const user = userEvent.setup()
        vi.mocked(stepHabitCount).mockResolvedValue({ error: "Not found" })
        render(<TodayHabits habits={[apply]} today="2026-10-14" />)

        await user.click(add())

        expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't update that habit. Not found.")
        expect(screen.getByText("2 / 3")).toBeInTheDocument()
        expect(screen.getByText("3/5 this week")).toBeInTheDocument()
    })
})
