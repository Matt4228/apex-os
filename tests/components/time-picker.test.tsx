// tests/components/time-picker.test.tsx
// @vitest-environment jsdom
import { TimePicker } from "@/components/ui/time-picker"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { ComponentProps } from "react"
import { describe, expect, it, vi } from "vitest"

function setup(props: Partial<ComponentProps<typeof TimePicker>> = {}) {
    const onChange = vi.fn()
    render(<TimePicker label="Start" value="09:00" onChange={onChange} {...props} />)
    return { onChange, user: userEvent.setup(), input: screen.getByRole("combobox", { name: props.label ?? "Start" }) }
}

describe("TimePicker", () => {
    it("shows the time and opens a 15-minute list with it selected", async () => {
        const { user, input } = setup()
        expect(input).toHaveValue("09:00")
        await user.click(input)
        expect(screen.getByRole("option", { name: "09:00" })).toHaveAttribute("aria-selected", "true")
        expect(screen.getByRole("option", { name: "09:15" })).toBeInTheDocument()
    })

    it("picks a time with the mouse", async () => {
        const { user, input, onChange } = setup()
        await user.click(input)
        await user.click(screen.getByRole("option", { name: "09:30" }))
        expect(onChange).toHaveBeenCalledWith("09:30")
        expect(screen.queryByRole("listbox")).not.toBeInTheDocument()
    })

    it("picks with the arrow keys and Enter", async () => {
        const { user, input, onChange } = setup()
        await user.click(input)
        await user.keyboard("{ArrowDown}{ArrowDown}{Enter}")
        expect(onChange).toHaveBeenCalledWith("09:30")
    })

    it("reads a typed time", async () => {
        const { user, input, onChange } = setup()
        await user.clear(input)
        await user.type(input, "730p{Enter}")
        expect(onChange).toHaveBeenCalledWith("19:30")
    })

    it("puts the time back when the typing makes no sense", async () => {
        const { user, input, onChange } = setup()
        await user.clear(input)
        await user.type(input, "soon")
        await user.tab()
        expect(onChange).not.toHaveBeenCalled()
        expect(input).toHaveValue("09:00")
    })

    it("keeps an odd time as it is", async () => {
        const { user, input, onChange } = setup({ value: "09:05" })
        expect(input).toHaveValue("09:05")
        await user.click(input)
        await user.tab()
        expect(onChange).not.toHaveBeenCalled()
    })

    it("as an end, lists times after the start with their lengths", async () => {
        const { user, input } = setup({ label: "End", value: "10:00", after: "09:00" })
        await user.click(input)
        expect(screen.getAllByRole("option")[0]).toHaveAccessibleName("09:15 (15 min)")
        expect(screen.getByRole("option", { name: "10:30 (1 h 30 min)" })).toBeInTheDocument()
        expect(screen.getByRole("option", { name: "24:00 (15 h)" })).toBeInTheDocument()
    })

    it("closes on Escape without changing the time, and doesn't let the key reach the page", async () => {
        const pageHeard = vi.fn()
        window.addEventListener("keydown", pageHeard)
        const { user, input, onChange } = setup()
        await user.click(input)
        await user.keyboard("{ArrowDown}{Escape}")
        window.removeEventListener("keydown", pageHeard)
        expect(screen.queryByRole("listbox")).not.toBeInTheDocument()
        expect(onChange).not.toHaveBeenCalled()
        expect(pageHeard).not.toHaveBeenCalledWith(expect.objectContaining({ key: "Escape" }))
    })
})