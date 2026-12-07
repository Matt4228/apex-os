"use client"

import Link from "next/link"
import { useState } from "react"
import { Minus, Plus } from "lucide-react"
import { stepHabitCount, toggleHabitLog } from "@/app/actions/habits"
import type { DayState } from "@/lib/habitHistory"
import { catProps } from "@/lib/categoryColor"
import { parseDateOnly } from "@/lib/dates"
import { failureMessage } from "@/lib/optimistic"
import { usePop } from "@/lib/usePop"

type HabitItem = {
    id: string
    title: string
    targetPerWeek: number
    /** How many times a day it takes to be done: 1 for a yes/no habit */
    targetPerDay: number
    todayCount: number
    /** Days done this week */
    weekCount: number
    doneToday: boolean
    category?: string | null
    /** Sunday to Saturday of this week */
    week?: DayState[]
}

/** Today at a new count: the check, the weekly count and today's square all move together */
const withCount = (habit: HabitItem, count: number, todayIndex: number): HabitItem => {
    const doneToday = count >= habit.targetPerDay
    const state: DayState = doneToday ? "done" : count > 0 ? "partial" : "none"
    return {
        ...habit,
        todayCount: count,
        doneToday,
        weekCount: habit.weekCount + (doneToday ? 1 : 0) - (habit.doneToday ? 1 : 0),
        week: habit.week?.map((day, i) => (i === todayIndex ? state : day)),
    }
}

/** A week square's fill: done solid, partial half strength, none the tint */
const squareFill = (state: DayState) => (state === "done" ? "bg-cat-solid" : state === "partial" ? "bg-cat-solid/50" : "bg-cat-tint")

/** The circle's colors: the category's when it has one, the accent otherwise; filled once today is done */
const circleColors = (habit: HabitItem) =>
    habit.category?.trim()
        ? habit.doneToday ? "bg-cat-solid border-cat-solid text-cat-on-solid" : "border-cat-solid text-cat-ink group-hover:bg-cat-tint"
        : habit.doneToday ? "bg-accent border-accent text-white" : "border-line-strong text-ink-muted group-hover:border-accent"

export default function TodayHabits({
    habits: initialHabits,
    today,
    className = "",
}: {
    habits: HabitItem[]
    today: string
    className?: string
}) {
    const [habits, setHabits] = useState(initialHabits)
    const [error, setError] = useState<string | null>(null)
    const todayIndex = parseDateOnly(today).getUTCDay()
    const pop = usePop()
    const left = habits.filter(h => !h.doneToday).length

    /** Set today's count on screen now; put it back and explain if the server says no */
    async function change(habit: HabitItem, count: number, save: () => Promise<unknown>) {
        // The tap that makes today done pops the circle
        if (!habit.doneToday && count >= habit.targetPerDay) pop.start(habit.id)
        setError(null)
        setHabits(current => current.map(h => (h.id === habit.id ? withCount(h, count, todayIndex) : h)))

        const problem = await failureMessage(save(), "update that habit")
        if (problem) {
            setHabits(current => current.map(h => (h.id === habit.id ? withCount(h, habit.todayCount, todayIndex) : h)))
            setError(problem)
        }
    }

    const toggle = (habit: HabitItem) => change(habit, habit.todayCount > 0 ? 0 : 1, () => toggleHabitLog(habit.id, today))
    const step = (habit: HabitItem, delta: 1 | -1) =>
        change(habit, habit.todayCount + delta, () => stepHabitCount(habit.id, today, delta))

    return (
        <section aria-labelledby="habits-heading" className={className}>
            <div className="flex items-baseline justify-between mb-3">
                <h3 id="habits-heading" className="text-sm font-semibold text-ink">Habits</h3>
                {habits.length > 0 && (
                    <span className="text-xs text-ink-muted">{left === 0 ? "All done" : `${left} left`}</span>
                )}
            </div>

            {error && <p role="alert" className="text-sm text-danger-ink mb-3">{error}</p>}

            {habits.length === 0 ? (
                <p className="text-sm text-ink-muted">
                    No habits yet.{" "}
                    <Link href="/dashboard/habits" className="text-accent-ink hover:underline">
                        Add one
                    </Link>
                </p>
            ) : (
                <ul>
                    {habits.map(habit => (
                        // The rail is narrow, so the title gets a line to itself and the week sits under it
                        <li key={habit.id} className="flex items-start">
                            {/* A 44px tap target around the 16px circle, pulled left so the circle lines up with the heading.
                                A counted habit's circle adds one; any other habit's checks today on or off */}
                            {habit.targetPerDay > 1 ? (
                                <button
                                    {...catProps(habit.category)}
                                    aria-label={`Add one to ${habit.title}`}
                                    onClick={() => step(habit, 1)}
                                    onAnimationEnd={pop.end}
                                    className="group -ml-3.5 flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full"
                                >
                                    <span
                                        className={`flex h-4 w-4 items-center justify-center rounded-full border-2 transition-colors ${pop.className(habit.id)} ${circleColors(habit)}`}
                                    >
                                        <Plus size={10} strokeWidth={3} aria-hidden="true" />
                                    </span>
                                </button>
                            ) : (
                                <button
                                    {...catProps(habit.category)}
                                    role="checkbox"
                                    aria-checked={habit.doneToday}
                                    aria-label={habit.title}
                                    onClick={() => toggle(habit)}
                                    onAnimationEnd={pop.end}
                                    className="group -ml-3.5 flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full"
                                >
                                    <span className={`h-4 w-4 rounded-full border-2 transition-colors ${pop.className(habit.id)} ${circleColors(habit)}`} />
                                </button>
                            )}
                            <span className="min-w-0 flex-1 pt-3 pb-1.5">
                                <span className={`block text-sm leading-5 ${habit.doneToday ? "text-ink-muted" : "text-ink-soft"}`}>
                                    {habit.title}
                                </span>
                                <span className="mt-1 flex items-center gap-2">
                                    {/* This week at a glance, Sunday first; the count beside it says the same in words */}
                                    {habit.week && (
                                        <span {...catProps(habit.category)} aria-hidden="true" data-testid="week-squares" className="flex gap-0.5">
                                            {habit.week.map((state, i) => (
                                                <span key={i} className={`h-2 w-2 rounded-[2px] ${squareFill(state)}`} />
                                            ))}
                                        </span>
                                    )}
                                    <span className="text-xs text-ink-muted tabular-nums">
                                        {habit.weekCount}/{habit.targetPerWeek} this week
                                    </span>
                                    {/* Today's count, and a small minus with a 44px tap target pulled in so the line stays short */}
                                    {habit.targetPerDay > 1 && (
                                        <span className="ml-auto flex items-center">
                                            <span aria-live="polite" className="text-xs font-semibold tabular-nums text-ink">
                                                {`${habit.todayCount} / ${habit.targetPerDay}`}
                                            </span>
                                            <button
                                                aria-label={`Remove one from ${habit.title}`}
                                                onClick={() => step(habit, -1)}
                                                disabled={habit.todayCount === 0}
                                                className="-my-3.5 -mr-3 flex h-11 w-11 items-center justify-center rounded-full text-ink-muted hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
                                            >
                                                <Minus size={12} aria-hidden="true" />
                                            </button>
                                        </span>
                                    )}
                                </span>
                            </span>
                        </li>
                    ))}
                </ul>
            )}
        </section>
    )
}