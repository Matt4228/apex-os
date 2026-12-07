import { auth } from "@/lib/auth"
import { redirect } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { formatDateOnly, parseDateOnly, toDateInputValue, weekRangeOf } from "@/lib/dates"
import { splitLogs, weekStates } from "@/lib/habitHistory"
import { occurrences } from "@/lib/occurrences"
import { loadBlocks } from "@/lib/scheduleData"
import { getUserToday } from "@/lib/user-today"
import DayStrip from "@/components/today/DayStrip"
import TodayBoard from "@/components/today/TodayBoard"
import TodayCompetitions from "@/components/today/TodayCompetitions"
import TodayHabits from "@/components/today/TodayHabits"
import { loadCompetitions } from "@/lib/competitionData"

export const dynamic = "force-dynamic"

export default async function DashboardPage() {
    const session = await auth()
    if (!session?.user?.id) redirect("/login")

    const userId = session.user.id
    const today = await getUserToday()
    const todayDate = parseDateOnly(today)
    const { start: weekStart, end: weekEnd } = weekRangeOf(today)

    const [tasks, goals, habits, calendar, competitions] = await Promise.all([
        // Everything still open (for suggestions and goal steps), plus anything finished from today's plan
        prisma.task.findMany({
            where: { userId, OR: [{ status: "todo" }, { plannedFor: todayDate }] },
            include: { goal: { select: { id: true, title: true, category: true } } },
        }),
        prisma.goal.findMany({
            where: { userId, status: "active" },
            select: { id: true, title: true, status: true },
            orderBy: { createdAt: "asc" },
        }),
        prisma.habit.findMany({
            where: { userId, isActive: true },
            orderBy: { createdAt: "asc" },
            include: {
                logs: {
                    where: { completedOn: { gte: weekStart, lt: weekEnd } },
                    select: { completedOn: true, count: true, target: true, weekTarget: true },
                },
            },
        }),
        loadBlocks(userId, today, today),
        loadCompetitions(userId, today),
    ])

    // Today's blocks from the calendar, in time order. A block keeps its series id, which is what tasks point at
    const scheduleBlocks = occurrences(calendar.blocks, calendar.exceptions, today, today).map(o => ({
        id: o.blockId,
        startTime: o.startTime,
        endTime: o.endTime,
        label: o.label,
        category: o.category,
    }))

    const habitItems = habits.map(habit => {
        // Done days hit the target saved on their log; partial days are logged but short of it
        const { done, partial } = splitLogs(habit.logs)
        return {
            id: habit.id,
            title: habit.title,
            targetPerWeek: habit.targetPerWeek,
            targetPerDay: habit.targetPerDay,
            todayCount: habit.logs.find(log => toDateInputValue(log.completedOn) === today)?.count ?? 0,
            weekCount: done.length,
            doneToday: done.includes(today),
            category: habit.category,
            week: weekStates(done, partial, today),
        }
    })

    return (
        <main className="max-w-5xl mx-auto px-6 py-10">
            <header className="mb-8">
                <h2 className="text-2xl font-semibold text-ink">{formatDateOnly(todayDate, "EEEE, MMMM d")}</h2>
                <p className="text-ink-muted text-sm mt-1">
                    Welcome back, {session.user?.name?.split(" ")[0] ?? "there"}
                </p>
                <DayStrip blocks={scheduleBlocks} className="mt-5" />
            </header>

            {/* One grid: on mobile everything stacks by `order` (schedule, plan, habits, suggestions);
                on desktop the plan and suggestions fill column 1 and the rail fills column 2 */}
            <div className="grid gap-x-12 gap-y-10 md:grid-cols-[minmax(0,1fr)_17rem] md:items-start">
                <TodayBoard initialTasks={tasks} goals={goals} today={today} blocks={scheduleBlocks} />
                {/* The rail's second row: habits, then the competitions running this week */}
                <div className="order-3 space-y-10 md:col-start-2 md:row-start-2">
                    <TodayHabits habits={habitItems} today={today} />
                    <TodayCompetitions competitions={competitions} today={today} />
                </div>
            </div>
        </main>
    )
}