# Finish Date/Time Controls & Post-Workout Recap Design

**Date:** 2026-12-14
**Tracks / Feedback Items:** Track 2 (`#2`, `#3`)
**Status:** Draft (Pending Builder Check & User Approval)

---

## Intent & Why

Currently, finishing a workout only allows editing the title and notes (plus an automatic >30-minute idle trim switch) and then immediately redirects the user to Home. Lifters who forget to end a workout on time, start logging late, or back-log an earlier session have no way to edit the workout's date, start time, or end time like Hevy, and completing a hard session feels abrupt with no dedicated post-workout celebration, PR breakdown, or shareable recap.

This design splits finishing a workout into a calm two-phase flow: (1) a Save Workout sheet with Hevy-style editable Date, Start Time, End Time, and Duration controls, followed by (2) a celebratory Post-Workout Recap screen featuring grounded training milestones, streak progress, exact PR trophies, a session muscle heatmap, and a shareable workout card.

## Goals, Non-Goals & Anti-Goals

### Goals
- Allow editing **Date**, **Start Time**, and **End Time** (or **Duration**) in `FinishSheet` for both live sessions and reopened historical sessions, with automatic live coupling and validation.
- Persist edited `date`, `startedAt`, `finishedAt`, and `durationSec` accurately via `finishActiveWorkout()`, re-materializing affected `trainingDays` rows cleanly (including when a reopened session moves from one calendar date to another!).
- After saving, transition to a dedicated `WorkoutRecapSheet` celebration screen showing:
  - Workout count milestone (`Workout #N`) + progress toward next milestone (`5, 10, 25, 50, 100, 150, 200, 250, 500, 1000`).
  - Weekly goal progress (`X / Y days this week`) and active consecutive-week streak.
  - Session KPI strip (Duration, Working Sets, Effective Volume, PR count).
  - Concrete **PR Highlights** list naming each exercise and exact record broken (Weight PR, e1RM PR, Volume PR, or Rep PR).
  - Session **BodyMap** highlighting muscles trained in this workout.
  - One-tap **Share Workout Card** PNG export (Dark/Light matte card) + `Done` button returning to Home.

### Non-Goals
- Adding arcade XP points, virtual coins, levels, or social leaderboards.
- Editing individual set completion timestamps inside `FinishSheet`.
- Replacing the monthly/yearly `ShareCardCarousel` in `/stats`.

### Anti-Goals
- Never allow saving an end time earlier than the start time (prevent negative durations).
- Never duplicate a workout or leave a stale `trainingDays` entry on the old date when a reopened workout's date is changed.
- Never show gimmicky copy (e.g., `"= 6.2 compact cars"`); keep gamification grounded in real training signals.

## Constraints
- Follow the `v0.5.0` **Obsidian Precision** matte visual system across Dark and Light themes (`360px` to `1440px`, zero horizontal overflow).
- Re-use existing analytics modules (`computeWorkoutStreak`, `computeEffectiveSetLoadKg` once Track 4 lands, `BodyMap`, `html-to-image` / canvas PNG export pattern from `ShareCardCarousel`).
- Keep `finishActiveWorkout()` backward-compatible for callers that omit the new `startedAt` / `date` overrides.
- All celebrations respect `prefers-reduced-motion` (`isTestEnvironment()` / `useReducedMotion`).

## Approaches Considered

### Approach A — Two-Phase Finish: Save Form → Post-Save Recap Screen *(Selected)*
- **Phase 1 (`FinishSheet`):** Clean matte save form for Title, Date / Start Time / End Time (coupled with Duration and existing idle-trim switch), Notes, and Routine divergence prompt. Tapping `Save Workout` writes the finalized session to Dexie.
- **Phase 2 (`WorkoutRecapSheet`):** Immediately replaces Phase 1 inside the workout route before navigating to Home, displaying the saved session's milestone badge, streak update, KPI strip, itemized PR list, session `BodyMap`, and `Share Card` export, with a `Done` button to return to Home.
- **Trade-offs:** Adds one `Done` tap after saving, matching Hevy's rhythm; editing happens calmly before saving and the celebration/share card always reflects final saved timestamps and stats.

### Approach B — Single-Screen Save & Celebrate
- Put Date/Time controls, PR breakdown, mini BodyMap, streak, and Share Card into `FinishSheet` before saving, then jump directly to Home on save.
- **Trade-offs:** Saves one tap, but turns `FinishSheet` into a crowded scrolling wall and displays share cards/celebrations before the workout is actually persisted.

**Why Approach A was chosen:** Separates form editing from post-workout reward, keeps each screen uncluttered, and ensures PRs, streaks, and shareable cards reflect the finalized saved workout.

## Decisions Made

### 1. Date, Start Time, End Time & Duration Editing (`FinishSheet`)
- Add a clean **"When"** section to `FinishSheet`:
  - **Date** (`<input type="date">`) — defaults to `draft.date`.
  - **Start** (`<input type="time">`) — defaults to local `HH:MM` of `draft.startedAt` (or `12:00` for back-logged drafts with no real start clock).
  - **End** (`<input type="time">`) — defaults to local `HH:MM` of `effectiveFinishedAt`.
  - **Duration** display + quick numeric minute input/stepper (e.g., `52 min`) that stays synced with `Start` and `End`:
    - Changing **Start** keeps **Duration** fixed by shifting **End** (or if the user explicitly edits **End**, updates **Duration**). If **End** is set earlier than **Start** on the same date, assume next-day rollover ONLY when crossing midnight (`Start >= 20:00` and `End <= 06:00`), otherwise show an inline validation message and disable Save until valid.
    - Changing **Duration (min)** updates **End = Start + Duration** (`clamped 1 min .. 12 hours`).
    - Toggling the existing **"Idle for Xm — trim end time?"** switch sets **End** to `forgotten.suggestedFinishedAt` (and manually editing End turns that toggle off cleanly).
  - **Pause & sub-minute preservation *(call)*:** Track `timeTouched: boolean` inside `FinishSheet`. If the user does **not** touch Date/Start/End/Duration (and idle-trim is off), omit timestamp overrides so `finishActiveWorkout()` preserves exact second-level `startedAt`/`finishedAt` and `pausedSec`. As soon as the user edits Date/Start/End/Duration, treat the edited timestamps/duration as authoritative wall-clock duration (`pausedSec = 0`) so saved duration always matches what the user entered.
- **Lifecycle persistence (`src/lib/workout/session-lifecycle.ts`):**
  - Extend `finishActiveWorkout(draft, opts)` options to accept `{ date?: string; startedAt?: number; finishedAt?: number; durationSec?: number; resetPausedSec?: boolean; note?: string | null; name?: string; rating?: number }`.
  - Track `previousDate = existingSession?.date`. After writing `db.workouts.put(session)`, materialize `trainingDays` for `session.date` **and** for `previousDate` if `previousDate && previousDate !== session.date` so moving a reopened workout to another day never leaves a ghost day on the calendar.

### 2. Post-Workout Recap Computation (`src/lib/analytics/workout-recap.ts`)
- Create a pure helper `buildWorkoutRecap(session, allHistory, restDays, catalogMap, weeklyGoalDays, referenceDateIso)` returning:
  - `workoutNumber`: total completed workouts including `session` (as-of today so it always agrees with Home).
  - `nextMilestone`: next target in `[5, 10, 25, 50, 100, 150, 200, 250, 500, 1000]` (or next multiple of 250 beyond 1000) plus `isMilestoneHit: boolean`.
  - `streak`: `{ activeWeeklyStreak, thisWeekDays, weeklyGoalDays, goalMetThisWeek }` — reuses existing `computeWeeklyStreak(allHistory, restDays, referenceDateIso)` (anchored to today) for `activeWeeklyStreak` and counts **distinct training days** this week for `thisWeekDays / weeklyGoalDays` so Recap matches Home and Stats Calendar exactly *(call)*.
  - `kpis`: `{ durationSec, workingSets, totalReps, volumeKg, exerciseCount, prCount }` where `prCount === prs.length` (deduplicated per-exercise count so the KPI strip and PR Highlights list always show the same number *(call)*).
  - `prs`: ordered list of `WorkoutPrHighlight` items comparing `session` strictly against sessions completed **before** `session` (`s.id !== session.id && s.finishedAt <= session.finishedAt`):
    - **First-time exercises** (zero prior sessions for that `exerciseId`) produce **0 PRs** (matching `live-prs.ts` so Workout #1 isn't noisy baseline PR spam *(call)*).
    - **Exact PR definitions *(call)*:**
      - `'e1rm'`: working set beats historical max `estimate1RM(effectiveWeightKg, reps)` (`effectiveWeightKg > 0`).
      - `'weight'`: working set beats historical max single-set `effectiveWeightKg` (`> 0`).
      - `'reps'`: working set beats historical max single-set reps at `>=` the same weight (or overall max single-set reps when `effectiveWeightKg === 0`).
      - `'volume'`: working set beats historical max single-set `effectiveWeightKg × reps` (matching `live-prs.ts`).
    - `exerciseId`, `exerciseName`, `kind: 'e1rm' | 'weight' | 'reps' | 'volume'`, `valueLabel` (e.g., `85 kg × 8`), `deltaLabel` (e.g., `+5 kg e1RM`).
    - Deduplicate per exercise by highest-signal PR (`e1rm` > `weight` > `reps` > `volume`) so one lift doesn't spam 4 rows.
  - `muscleSets`: weighted muscle distribution (`primary: 1.0`, `secondary: 0.5`) for the mini session `BodyMap`.

### 3. `WorkoutRecapSheet` & Workout Share Card
- Rendered inside `WorkoutStage` once `onFinished(session)` completes (instead of immediately calling `router.push('/')`). Because `db.activeWorkout` is cleared on save, `WorkoutStage` holds `completedSession` in local state so `WorkoutRecapSheet` stays mounted cleanly until the user taps `Done` (or closes it), which then calls `router.push('/')`.
- **Visual layout (top to bottom):**
  1. Celebration header: subtle trophy/sparkle medallion, `Workout #{workoutNumber}` (highlighted with emerald/cobalt accent when hitting a milestone), and streak pill (`{N}-week streak · {thisWeek}/{goal} this week`).
  2. Next-milestone progress bar (compact matte track, tabular label).
  3. 3-or-4 column KPI strip (`Duration`, `Volume`, `Sets`, `PRs`).
  4. **PR Highlights** card *(shown when `prs.length > 0`; omitted cleanly when 0 PRs so there is no awkward empty box)*.
  5. **Muscles Trained** card with compact bounded `BodyMap` (`size="mini"` or compact `default`, Front+Back) + top 3–5 muscle pills.
  6. Footer actions: `Share Card` button (opens an inline preview + Dark/Light toggle + `Download PNG` / `Copy Summary Text` using the accessible high-contrast palette from `v0.5.0`) and primary `Done` button.
- **Reopened session behavior:** When editing/re-saving an old reopened workout, skip the `"Workout #N"` celebration chime/confetti feel or show a quieter `"Workout Updated"` recap header while still letting them view updated PRs/share card and tap `Done`.

## What's Left to the Builder
- Exact canvas/SVG rendering implementation for the downloadable Workout Share Card PNG (matching existing `ShareCardCarousel` export utilities).
- Exact visual styling of the subtle milestone celebration entrance animation (kept tasteful and matte, no neon confetti spam).
- Whether `WorkoutRecapSheet` can also be re-opened later from `WorkoutDetailSheet` via a `"Share"` button (encouraged if trivial, since `buildWorkoutRecap` is pure).
