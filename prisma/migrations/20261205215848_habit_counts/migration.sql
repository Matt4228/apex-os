-- Counted habits. A habit gets a per-day target, and each day's log saves the habit's settings on that day, so a
-- later change applies from today on and never rewrites earlier days. Every habit so far is a yes/no habit, so old
-- logs get count 1 and target 1, and their habit's current weekly target and frequency

-- AlterTable
ALTER TABLE "Habit" ADD COLUMN "targetPerDay" INTEGER NOT NULL DEFAULT 1;

-- AlterTable: the two copied settings start empty, get filled from the habit, then become required
ALTER TABLE "HabitLog"
  ADD COLUMN "count" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "target" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "weekTarget" INTEGER,
  ADD COLUMN "frequency" "HabitFrequency";

UPDATE "HabitLog" AS l
SET "weekTarget" = h."targetPerWeek", "frequency" = h."frequency"
FROM "Habit" AS h
WHERE h."id" = l."habitId";

ALTER TABLE "HabitLog"
  ALTER COLUMN "weekTarget" SET NOT NULL,
  ALTER COLUMN "frequency" SET NOT NULL;