"use client"

import { useState } from "react"
import { Minus, Pause, Pencil, Play, Plus, X } from "lucide-react"
import { stepHabitCount, toggleHabitLog } from "@/app/actions/habits"
import {
  bestDayStreak,
  bestWeekStreak,
  dayStreak,
  heatmapDays,
  heatmapLabel,
  monthLabels,
  splitLogs,
  weekStreak,
  weekTargets,
  type DayState,
} from "@/lib/habitHistory"
import { catProps } from "@/lib/categoryColor"
import { formatDateOnly, toDateInputValue, weekRangeOf } from "@/lib/dates"
import { Burst, Shockwave } from "@/components/ui/celebrate"
import { failureMessage } from "@/lib/optimistic"
import { usePop } from "@/lib/usePop"
import { useFlash } from "@/lib/useFlash"
import HabitForm, { type HabitFields } from "./HabitForm"

const DAY_MS = 24 * 60 * 60 * 1000

/** The heatmap's rows, top to bottom: its weeks start on Sunday */
const DAY_LETTERS = ["S", "M", "T", "W", "T", "F", "S"]

// The habit's own color, then gold and teal, so a burst reads as this habit's win
const BURST_COLORS = ["var(--cat-solid)", "var(--color-win)", "var(--color-accent-light)", "var(--cat-line)"]

type HabitLog = {
  id: string
  completedOn: Date
  /** How many times that day, and the per-day and per-week targets the habit had that day */
  count: number
  target: number
  weekTarget: number
}

type Habit = {
  id: string
  title: string
  category: string | null
  frequency: string
  targetPerWeek: number
  targetPerDay: number
  isActive: boolean
  logs: HabitLog[]
}

const iconButton = "p-1.5 rounded-md text-ink-muted hover:text-ink hover:bg-sunken transition-colors"

// The stepper's minus and plus, 44px each so they're easy to tap
const stepButton = "flex h-11 w-11 items-center justify-center rounded-md border border-cat-line text-cat-ink transition-colors hover:bg-cat-tint disabled:cursor-not-allowed disabled:opacity-40"

export default function HabitCard({
  habit,
  onDelete,
  onCountChange,
  onUpdate = () => {},
  onPauseToggle = () => {},
  today,
}: {
  habit: Habit
  onDelete: (id: string) => void
  /** Set a day's count on screen: 0 clears the day */
  onCountChange: (habitId: string, date: string, count: number) => void
  /** The habit's fields as the server saved them after an edit */
  onUpdate?: (id: string, saved: HabitFields) => void
  /** Pause an active habit, or resume a paused one */
  onPauseToggle?: (id: string) => void
  /** The user's calendar day, "YYYY-MM-DD", from the server, so both sides draw the same week */
  today: string
}) {
  const [loading, setLoading] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const pop = usePop()

  // The day the stepper acts on, for a habit counted more than once a day
  const [selected, setSelected] = useState(today)

  // The check-in that hits the week's target, and the streak just before it, while its celebration plays
  const [celebration, celebrate] = useFlash<{ day: string; streakBefore: number }>(1600)

  // Sunday to Saturday as "YYYY-MM-DD" days, which compare correctly as text
  const { start: weekStart } = weekRangeOf(today)
  const weekDays = Array.from({ length: 7 }, (_, i) => toDateInputValue(new Date(weekStart.getTime() + i * DAY_MS)))

  const logOn = (day: string) => habit.logs.find(log => toDateInputValue(log.completedOn) === day)
  const countOn = (day: string) => logOn(day)?.count ?? 0
  // A logged day keeps the target saved on it; a day not logged yet would take the habit's target now
  const targetOn = (day: string) => logOn(day)?.target ?? habit.targetPerDay

  // Done days hit their target. Partial days are logged but short of it, and count toward nothing
  const { done, partial } = splitLogs(habit.logs)
  const stateOn = (day: string): DayState => (done.includes(day) ? "done" : partial.includes(day) ? "partial" : "none")
  const counted = habit.targetPerDay > 1

  const completedThisWeek = weekDays.filter(day => stateOn(day) === "done").length
  const toGo = habit.targetPerWeek - completedThisWeek
  const paused = !habit.isActive
  // Finished weeks are judged by the weekly target saved on their logs; this week by the habit's target now
  const saved = weekTargets(habit.logs.filter(log => log.completedOn < weekStart))
  // Daily habits count days in a row; weekly ones count weeks in a row that hit the target. Logs cover all time, so
  // the best is the real record
  const daily = habit.frequency === "daily"
  const streak = daily ? dayStreak(done, today) : weekStreak(done, today, habit.targetPerWeek, saved)
  const best = daily ? bestDayStreak(done) : bestWeekStreak(done, habit.targetPerWeek, saved)
  const unit = daily ? "day" : "week"

  /** Fill or empty the day on screen now; put it back and explain if the server says no */
  async function handleDayClick(dateStr: string) {
    const before = countOn(dateStr)
    const action = before > 0 ? "removed" : "added"
    setError(null)
    setLoading(dateStr)
    onCountChange(habit.id, dateStr, action === "added" ? 1 : 0)
    // Only the check-in that reaches the target is celebrated, not every one, and not those past it
    if (action === "added" && completedThisWeek + 1 === habit.targetPerWeek) celebrate({ day: dateStr, streakBefore: streak })

    const problem = await failureMessage(toggleHabitLog(habit.id, dateStr), "update that habit")
    if (problem) {
      onCountChange(habit.id, dateStr, before)
      celebrate(null)
      setError(problem)
    }
    setLoading(null)
  }

  /** Add one to the selected day or take one away, on screen now; put it back and explain if the server says no */
  async function handleStep(delta: 1 | -1) {
    const day = selected
    const before = countOn(day)
    const target = targetOn(day)
    setError(null)
    onCountChange(habit.id, day, before + delta)
    // The step that makes the day done pops it, and celebrates if that day also hits the week's target
    if (before < target && before + delta >= target) {
      pop.start(day)
      if (completedThisWeek + 1 === habit.targetPerWeek) celebrate({ day, streakBefore: streak })
    }

    const problem = await failureMessage(stepHabitCount(habit.id, day, delta), "update that habit")
    if (problem) {
      onCountChange(habit.id, day, before)
      celebrate(null)
      setError(problem)
    }
  }

  if (editing) {
    return (
      <div className="bg-surface border border-accent rounded-lg p-4">
        <HabitForm
          habit={habit}
          onSaved={saved => {
            onUpdate(habit.id, saved)
            setEditing(false)
          }}
          onCancel={() => setEditing(false)}
        />
      </div>
    )
  }

  return (
    // Everything inside takes the habit's category color: chip, day buttons, bar and heatmap
    <div {...catProps(habit.category)} className={`bg-surface border border-line rounded-lg p-4 ${paused ? "opacity-60" : ""}`}>
      {/* Top row: text, heatmap, buttons. On a phone the heatmap drops to its own line under the other two */}
      <div
        className={`grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1fr)_auto_auto] items-start gap-x-4 gap-y-3 ${
          paused ? "" : "mb-4"
        }`}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-sm font-medium text-ink">{habit.title}</h3>
            {habit.category && (
              <span className="text-xs font-medium bg-cat-tint text-cat-ink px-2 py-0.5 rounded-full">
                {habit.category}
              </span>
            )}
          </div>
          <p className="text-xs text-ink-muted mt-0.5">
            {paused ? "Paused" : (
              <>
                <span>{`${completedThisWeek} / ${habit.targetPerWeek} this week`}</span>
                {" · "}
                {/* What's left pulls toward the target; hitting it gets a bold finish */}
                {toGo > 0 ? <span>{`${toGo} to go`}</span> : <span className={`inline-block font-semibold text-cat-ink ${celebration ? "motion-safe:animate-spring-in" : ""}`}>Target hit</span>}
              </>
            )}
          </p>
        </div>

        {/* Twelve weeks at a glance, then the streak beside them. A paused habit hides both */}
        {!paused && (
          <div className="order-last col-span-2 flex min-w-0 items-center gap-5 sm:order-none sm:col-span-1">
            <div aria-hidden="true" className="min-w-0">
              {/* Month names over the column where each month starts: a column is a 10px cell plus a 3px gap, and the
                  14px indent clears the day letters */}
              <div data-testid="heatmap-months" className="relative mb-1 ml-3.5 h-3.5 text-[10px] leading-3.5 text-ink-muted">
                {monthLabels(today).map(month => (
                  <span key={month.col} className="absolute top-0 whitespace-nowrap" style={{ left: month.col * 13 }}>
                    {month.label}
                  </span>
                ))}
              </div>
              {/* A column per week, Sunday on top, this week last */}
              <div className="flex gap-1.5">
                {/* Day letters beside the rows, so the grid reads as a calendar. Same row height and gap as the cells */}
                <div data-testid="heatmap-days" className="grid grid-rows-7 gap-[3px] text-[9px] leading-[10px] text-ink-muted">
                  {DAY_LETTERS.map((letter, i) => (
                    <span key={i} className="h-2.5 w-2 text-center">{letter}</span>
                  ))}
                </div>
                <div data-testid="heatmap" className="grid grid-flow-col grid-rows-7 gap-[3px] overflow-x-auto">
                  {heatmapDays(done, today, partial).map((state, i) => (
                    <span
                      key={i}
                      title={state === null ? undefined : heatmapLabel(today, i)}
                      className={`h-2.5 w-2.5 rounded-[3px] ${
                        state === null ? "" : state === "done" ? "bg-cat-solid" : state === "partial" ? "bg-cat-solid/50" : "bg-cat-tint"
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>
            <div data-testid="streak" className="flex-shrink-0 border-l border-line pl-5">
              {/* A target hit rolls the new number in, with a "+1" floating off when the streak grew */}
              <div className="relative">
                <p className="overflow-hidden text-[34px] font-extrabold leading-none tracking-tight tabular-nums text-cat-ink">
                  <span key={streak} className={`inline-block ${celebration ? "motion-safe:animate-roll-in" : ""}`}>{streak}</span>
                </p>
                {celebration && streak > celebration.streakBefore && (
                  <span aria-hidden="true" className="absolute -top-1 left-full -ml-3 text-sm font-extrabold text-cat-solid opacity-0 motion-safe:animate-float-up motion-reduce:hidden">
                    +1
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs font-semibold text-cat-ink">{unit} streak</p>
              <p className="mt-1.5 text-[11px] text-ink-muted">{`Best: ${best} ${best === 1 ? unit : `${unit}s`}`}</p>
            </div>
          </div>
        )}

        <div className="flex items-center gap-0.5 flex-shrink-0">
          <button onClick={() => setEditing(true)} className={iconButton} aria-label={`Edit ${habit.title}`} title="Edit">
            <Pencil size={14} aria-hidden="true" />
          </button>
          <button
            onClick={() => onPauseToggle(habit.id)}
            className={iconButton}
            aria-label={`${paused ? "Resume" : "Pause"} ${habit.title}`}
            title={paused ? "Resume" : "Pause"}
          >
            {paused ? <Play size={14} aria-hidden="true" /> : <Pause size={14} aria-hidden="true" />}
          </button>
          <button
            onClick={() => onDelete(habit.id)}
            className={`${iconButton} hover:text-danger-ink`}
            aria-label={`Delete ${habit.title}`}
            title="Delete"
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* A paused habit keeps its history but takes no check-ins */}
      {!paused && (
        <>
          <div className="flex gap-1.5">
            {weekDays.map(day => {
              const state = stateOn(day)
              const count = countOn(day)
              const isToday = day === today
              const isFuture = day > today
              const isLoadingDay = loading === day
              const isSelected = counted && day === selected

              return (
                // Each day sits in its own box so a target hit can burst out of it
                <div key={day} className="relative flex flex-1">
                  <button
                    aria-label={formatDateOnly(day, "EEEE, MMM d")}
                    // A counted habit's days pick the day for the stepper; other habits check in with a tap
                    aria-pressed={counted ? isSelected : count > 0}
                    onClick={() => {
                      if (isFuture) return
                      if (counted) {
                        setSelected(day)
                        return
                      }
                      if (count === 0) pop.start(day)
                      handleDayClick(day)
                    }}
                    onAnimationEnd={pop.end}
                    disabled={isFuture || isLoadingDay}
                    className={`flex-1 flex flex-col items-center gap-1 py-2 rounded-md transition-colors border ${pop.className(day)} ${
                      isSelected ? "outline-2 outline-offset-2 outline-cat-solid" : ""
                    } ${
                      isFuture
                        ? "border-line text-ink-muted cursor-not-allowed"
                        : state === "done"
                        ? "bg-cat-solid border-cat-solid text-cat-on-solid"
                        : state === "partial"
                        ? "bg-cat-tint border-cat-solid text-cat-ink"
                        : isToday
                        ? "border-cat-solid hover:bg-cat-tint text-ink-soft"
                        : "border-cat-line hover:bg-cat-tint text-ink-soft"
                    }`}
                  >
                    <span className="text-xs font-medium">
                      {formatDateOnly(day, "EEE")[0]}
                    </span>
                    <span className="text-xs">
                      {formatDateOnly(day, "d")}
                    </span>
                    {/* A counted habit shows each logged day's count under its date */}
                    {counted && (
                      <span className="h-3.5 text-[10px] leading-3.5 tabular-nums">{count > 0 ? `${count}/${targetOn(day)}` : ""}</span>
                    )}
                  </button>
                  {celebration?.day === day && (
                    <>
                      <Shockwave className="rounded-md text-cat-solid" />
                      <Burst colors={BURST_COLORS} />
                    </>
                  )}
                </div>
              )
            })}
          </div>

          {/* The stepper for the selected day: minus, the count, plus */}
          {counted && (
            <div className="mt-2 flex items-center justify-between gap-3">
              <span className="text-xs text-ink-muted">{formatDateOnly(selected, "EEE, MMM d")}</span>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => handleStep(-1)}
                  disabled={countOn(selected) === 0}
                  aria-label={`Remove one from ${habit.title}, ${formatDateOnly(selected, "EEE, MMM d")}`}
                  className={stepButton}
                >
                  <Minus size={16} aria-hidden="true" />
                </button>
                <span aria-live="polite" className="min-w-14 text-center text-sm font-semibold tabular-nums text-ink">
                  {`${countOn(selected)} / ${targetOn(selected)}`}
                </span>
                <button
                  onClick={() => handleStep(1)}
                  aria-label={`Add one to ${habit.title}, ${formatDateOnly(selected, "EEE, MMM d")}`}
                  className={stepButton}
                >
                  <Plus size={16} aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {error && <p role="alert" className="text-sm text-danger-ink mt-2">{error}</p>}

          <div className="mt-3">
            <div className="relative h-1 bg-cat-tint rounded-full overflow-hidden">
              {/* On a target hit a light sweeps along the full bar */}
              {celebration && (
                <span
                  aria-hidden="true"
                  className="absolute inset-y-0 z-10 w-1/3 bg-[linear-gradient(90deg,transparent,rgb(255_255_255/0.85),transparent)] motion-safe:animate-shine motion-reduce:hidden"
                />
              )}
              <div
                className="h-full bg-cat-solid rounded-full transition-all"
                style={{
                  width: `${Math.min((completedThisWeek / habit.targetPerWeek) * 100, 100)}%`
                }}
              />
            </div>
          </div>
        </>
      )}
    </div>
  )
}
