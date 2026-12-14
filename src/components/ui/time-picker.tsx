"use client"

import { useEffect, useId, useState } from "react"
import { Input } from "@/components/ui/input"
import { timeToMinutes } from "@/lib/schedule-time"
import { formatLength, parseTypedTime, timeOptions } from "@/lib/time-input"

/**
 * A time field: click it for a list of quarter hours, or type a time ("730p", "19:30"). With `after` it's an end:
 * the list starts after that time and shows each option's length
 */
export function TimePicker({
    label,
    value,
    onChange,
    after,
}: {
    label: string
    /** "HH:MM" */
    value: string
    onChange: (time: string) => void
    /** The start time, when this picks an end */
    after?: string
}) {
    const id = useId()
    const listId = `${id}-list`
    const optionId = (index: number) => `${id}-option-${index}`
    const options = timeOptions(after)
    // What's typed, or null when the field just shows `value`
    const [text, setText] = useState<string | null>(null)
    const [open, setOpen] = useState(false)
    // The highlighted option, moved by the arrow keys
    const [active, setActive] = useState(0)

    // Keep the highlighted option in view: the current time when the list opens, then wherever the arrows go
    useEffect(() => {
        if (open) document.getElementById(`${id}-option-${active}`)?.scrollIntoView({ block: "center" })
    }, [open, active, id])

    function openList() {
        if (open) return
        setActive(Math.max(options.indexOf(value), 0))
        setOpen(true)
    }

    function close() {
        setOpen(false)
        setText(null)
    }

    function pick(time: string) {
        if (time !== value) onChange(time)
        close()
    }

    /** Enter or leaving the field: use what was typed if it's a time, otherwise put the old time back */
    function finishTyping() {
        const time = text === null ? null : parseTypedTime(text, { allowEndOfDay: after !== undefined })
        if (time) pick(time)
        else close()
    }

    function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault()
            if (!open) return openList()
            const step = e.key === "ArrowDown" ? 1 : -1
            setActive(index => Math.min(Math.max(index + step, 0), options.length - 1))
        } else if (e.key === "Enter") {
            // Enter picks a time here; it must not submit the form around the field
            e.preventDefault()
            if (text !== null) finishTyping()
            else if (open) pick(options[active])
        } else if (e.key === "Escape" && open) {
            // Only closes the list: the dialog around it listens for Escape too
            e.stopPropagation()
            close()
        }
    }

    return (
        <div className="relative space-y-1">
            <label htmlFor={id} className="text-xs text-ink-muted">
                {label}
            </label>
            <Input
                id={id}
                role="combobox"
                aria-expanded={open}
                aria-controls={listId}
                aria-autocomplete="none"
                aria-activedescendant={open ? optionId(active) : undefined}
                autoComplete="off"
                className="font-mono"
                value={text ?? value}
                onFocus={openList}
                onClick={openList}
                onChange={e => {
                    setText(e.target.value)
                    openList()
                }}
                onKeyDown={handleKeyDown}
                onBlur={finishTyping}
            />
            {open && (
                <ul
                    id={listId}
                    role="listbox"
                    aria-label={label}
                    className="absolute inset-x-0 top-full z-10 mt-1 max-h-60 overflow-y-auto rounded-md border border-line bg-surface py-1 shadow-lg"
                >
                    {options.map((time, index) => (
                        <li
                            key={time}
                            id={optionId(index)}
                            role="option"
                            aria-selected={time === value}
                            // Keeps focus in the field, so the click lands before the field's blur closes the list
                            onMouseDown={e => e.preventDefault()}
                            onClick={() => pick(time)}
                            className={`flex h-9 cursor-pointer items-center px-3 font-mono text-sm ${
                                time === value ? "bg-primary-tint font-semibold text-primary-ink" : index === active ? "bg-sunken text-ink" : "text-ink"
                            }`}
                        >
                            {time}
                            {/* The space is its own text so "10:30 (1 h)" reads with a gap; JSX drops line breaks */}
                            {after !== undefined && " "}
                            {after !== undefined && (
                                <span className="ml-1 font-sans text-xs font-normal text-ink-muted">
                                    ({formatLength(timeToMinutes(time) - timeToMinutes(after))})
                                </span>
                            )}
                        </li>
                    ))}
                </ul>
            )}
        </div>
    )
}