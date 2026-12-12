---
name: openLyft
description: Tactile dark-slate Liquid Glass strength cockpit built for one-handed gym-floor precision and 60fps offline performance.
colors:
  primary-cobalt: "#6c8eff"
  primary-cobalt-light: "#4f6fe6"
  ready-emerald: "#4caf79"
  ready-emerald-light: "#2e965e"
  danger-coral: "#e56b4e"
  danger-coral-light: "#d45338"
  caution-amber: "#e8c547"
  caution-amber-light: "#c59610"
  intensifier-violet: "#9f85ff"
  intensifier-violet-light: "#7c5ce6"
  dark-canvas: "#1e2229"
  crisp-foreground: "#f4f6fa"
  primary-ink-dark: "#14171d"
  muted-label: "#b4bfd0"
  neutral-over: "#94a3b8"
  surface-card: "rgba(32, 37, 46, 0.78)"
  surface-sub: "rgba(20, 24, 32, 0.74)"
  surface-elevated: "rgba(26, 30, 39, 0.86)"
  border-subtle: "rgba(255, 255, 255, 0.09)"
  light-canvas: "#f2f4f8"
  light-muted: "#475060"
typography:
  display:
    fontFamily: "Geist, ui-sans-serif, system-ui, -apple-system, sans-serif"
    fontSize: "1.875rem"
    fontWeight: 700
    lineHeight: 1.15
    letterSpacing: "-0.025em"
    fontFeature: "\"cv02\", \"cv03\", \"cv04\", \"cv11\""
  headline:
    fontFamily: "Geist, ui-sans-serif, system-ui, -apple-system, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.02em"
    fontFeature: "\"cv02\", \"cv03\", \"cv04\", \"cv11\""
  title:
    fontFamily: "Geist, ui-sans-serif, system-ui, -apple-system, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.35
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Geist, ui-sans-serif, system-ui, -apple-system, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "0em"
    fontFeature: "\"cv02\", \"cv03\", \"cv04\", \"cv11\""
  label:
    fontFamily: "Geist, ui-sans-serif, system-ui, -apple-system, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "0.02em"
  mono:
    fontFamily: "Geist Mono, ui-monospace, SFMono-Regular, monospace"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.35
    letterSpacing: "0em"
rounded:
  inner: "0.75rem"
  base: "0.875rem"
  card: "1.25rem"
  outer: "1.75rem"
  pill: "9999px"
spacing:
  xs: "0.25rem"
  sm: "0.5rem"
  md: "0.75rem"
  lg: "1rem"
  xl: "1.5rem"
  section: "1.75rem"
components:
  button-primary:
    backgroundColor: "{colors.crisp-foreground}"
    textColor: "{colors.primary-ink-dark}"
    typography: "{typography.body}"
    rounded: "{rounded.pill}"
    padding: "10px 20px"
    height: "40px"
  button-primary-hover:
    backgroundColor: "{colors.crisp-foreground}"
    textColor: "{colors.primary-ink-dark}"
  button-glass:
    backgroundColor: "{colors.surface-sub}"
    textColor: "{colors.crisp-foreground}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "8px 16px"
    height: "36px"
  chip-filter:
    backgroundColor: "{colors.surface-sub}"
    textColor: "{colors.muted-label}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "0 14px"
    height: "36px"
  chip-filter-active:
    backgroundColor: "{colors.crisp-foreground}"
    textColor: "{colors.primary-ink-dark}"
  card-surface:
    backgroundColor: "{colors.surface-card}"
    textColor: "{colors.crisp-foreground}"
    rounded: "{rounded.outer}"
    padding: "20px"
  input-well:
    backgroundColor: "{colors.surface-sub}"
    textColor: "{colors.crisp-foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.inner}"
    padding: "8px 14px"
  switch-track:
    backgroundColor: "{colors.surface-sub}"
    rounded: "{rounded.pill}"
    width: "44px"
    height: "24px"
  switch-track-checked:
    backgroundColor: "{colors.primary-cobalt}"
  nav-bar:
    backgroundColor: "{colors.surface-elevated}"
    textColor: "{colors.muted-label}"
    rounded: "{rounded.pill}"
    height: "62px"
---

# Design System: openLyft

## Overview

**Creative North Star: "The Machined Iron Cockpit"**

openLyft is built to feel like precision dark-slate gym instrumentation—restrained, tactile, and immediately legible under overhead gym lighting or late-night fatigue. Surfaces stay calm and neutral across a deep slate canvas so active sets, anatomical muscle heatmaps, progression targets, and recovery readiness command attention without shouting. Every interactive surface carries machined physicality: raised pill controls for primary actions, recessed dark input wells for numeric entry, and crisp top-left specular rims that separate layers without decorative noise.

The visual system explicitly rejects neon fitness-app clichés, stock gym photography, gamified badges, and heavy multi-layer glass clutter. Visual drama comes exclusively from domain signal—473 monochrome vector exercise pose drawings, 21-muscle anatomical body maps, tabular numbers locked in alignment, and a disciplined five-color semantic data palette reserved for training states. Both dark mode (the gym-floor default) and light mode share the exact same geometric grammar and optical bevel system.

**Key Characteristics:**
- Dark-slate neutral canvas with dual-theme parity (dark gym-floor default + crisp daylight light mode).
- Two-tier volumetric Liquid Glass architecture: live backdrop blur reserved exclusively for top-level floating chrome and sheets; optical rim-beveled glass with zero blur on all cards, pills, and inputs.
- Tactile, machined controls: high-contrast raised pills, recessed input wells, and snappy spring feedback built for sweaty one-handed mobile taps.
- Domain-first visual assets: monochrome vector exercise illustrations and interactive 21-muscle anatomical maps instead of decorative photography.
- Strict WCAG 2.1 Level AA legibility with `tabular-nums` across every clock, weight, rep, and volume figure.

## Colors

The palette is intentionally monochrome-first across surfaces and chrome, reserving chromatic color strictly for lifting semantics and recovery data.

### Primary
- **Primary Cobalt** (`#6c8eff` dark / `#4f6fe6` light): Interactive brand accent for active switches, progression targets, volume heatmaps, barbell plate readouts, and primary section icons.
- **Crisp Foreground** (`#f4f6fa` dark / `#14171d` light): Primary button fill in dark mode (paired with **Primary Ink Dark** `#14171d`), primary text ink, and high-emphasis headlines.

### Secondary
- **Ready Emerald** (`#4caf79` dark / `#2e965e` light): Completed workout sets, positive period deltas, weekly consistency status, and 100%-ready muscle recovery states. When used as a button fill (such as set completion checkmarks), always pair with dark ink (`#0b130f`) rather than white text for >6:1 contrast.
- **Danger Coral** (`#e56b4e` dark / `#d45338` light): Destructive actions (`--destructive`), failure sets (`F`), fatigued muscle warnings, and discard confirmations. Pair filled coral buttons with dark ink (`#14171d`).

### Tertiary
- **Caution Amber** (`#e8c547` dark / `#c59610` light): Warmup sets (`W`), recovering muscles, deload cues, overdue rest timers, and favorite stars. Always reference the semantic `amber` token—never hard-code Tailwind `amber-400`.
- **Intensifier Violet** (`#9f85ff` dark / `#7c5ce6` light): Advanced hypertrophy intensifiers (`D` drop sets, `RP` rest-pause, `C` cluster sets) and superset/jump-set badges.

### Neutral
- **Dark Canvas** (`#1e2229`): Default page canvas accented by subtle ambient radial gradients.
- **Surface Card** (`rgba(32, 37, 46, 0.78)` dark / `rgba(255, 255, 255, 0.84)` light): Primary Tier 2 card container surface.
- **Surface Sub** (`rgba(20, 24, 32, 0.74)` dark / `rgba(230, 235, 243, 0.78)` light): Secondary pills, segmented tracks, hairline metric strips, and recessed input bases.
- **Surface Elevated** (`rgba(26, 30, 39, 0.86)` dark / `rgba(255, 255, 255, 0.90)` light): Tier 1 floating navigation bars, desktop sidebar, modals, and sheets.
- **Muted Label** (`#b4bfd0` dark / `#475060` light): Secondary descriptions, metadata, and inactive navigation labels—tuned to pass WCAG AA (≥4.5:1) over dark glass sheens.
- **Neutral Over** (`#94a3b8` dark / `#64748b` light): Neutral secondary badges and scrollbar thumbs.
- **Border Subtle** (`rgba(255, 255, 255, 0.09)` dark / `rgba(15, 23, 42, 0.09)` light): Hairline dividers and quiet card outlines.
- **Light Canvas** (`#f2f4f8`): Daylight canvas background paired with **Primary Ink Dark** (`#14171d`) foreground text.

### Named Rules
**The Semantic Signal Rule.** Neutral slate and chalk carry 90%+ of every screen; Cobalt, Emerald, Coral, Amber, and Violet appear only to encode lifting state, recovery readiness, or destructive risk—never as decorative card fills or background gradients.

**The Dark-Ink-On-Accent Rule.** Whenever Emerald, Coral, or Cobalt fills an interactive pill or checkmark, render dark foreground ink (`#0b130f` or `#14171d`) rather than pure white so icon and label contrast exceeds 5.5:1.

## Typography

**Display Font:** Geist (with `ui-sans-serif, system-ui, -apple-system, sans-serif`)
**Body Font:** Geist (with `ui-sans-serif, system-ui, -apple-system, sans-serif`)
**Label/Mono Font:** Geist Mono (with `ui-monospace, SFMono-Regular, monospace`)

**Character:** Crisp neo-grotesque geometry with stylistic alternates (`"cv02", "cv03", "cv04", "cv11"`) paired with monospace for keyboard shortcuts, snapshots, and technical identifiers. Every numeric readout uses `tabular-nums` so ticking timers, weights, and volume totals never jitter horizontally.

### Hierarchy
- **Display** (700, `1.875rem` / `30px` on desktop, `1.5rem` / `24px` mobile, `1.15` line-height, `-0.025em` tracking): Home hero routine title (`Next Up` card) and prominent session readouts. Balanced wrapping (`text-wrap: balance`).
- **Headline** (700, `1.5rem` / `24px`, `1.2` line-height, `-0.02em` tracking): Route-level page headers (`Routines`, `Stats & Reports`, `Exercise Library`, `Settings`).
- **Title** (600–700, `1rem`–`1.125rem` / `16px–18px`, `1.35` line-height, `-0.01em` tracking): Exercise card names, settings panel headers, and modal titles.
- **Body** (400–500, `0.875rem` / `14px`, `1.5` line-height): Exercise rows, switch labels, form cues, and empty-state guidance (`text-wrap: pretty`).
- **Label** (500–600, `0.75rem` / `12px`, `1.3` line-height; uppercase section dividers at `0.05em` tracking): Buttons, filter pills, metadata subtitles, and table headers. Minimum functional UI text floor is `11px` (`0.6875rem`)—never drop below `11px` for interactive labels.
- **Mono** (500, `0.75rem` / `12px`, `1.35` line-height): Keyboard shortcut hints (`⌘K`), WebDAV snapshot filenames, and peer hostnames.

### Named Rules
**The Tabular Lock Rule.** Every timer, set counter, weight input, rep target, percentage, and date stamp must carry `tabular-nums` so live workout updates never shift column alignment.

**The 11px Floor Rule.** No functional label, badge, or navigation caption may render smaller than `11px`; compact filter selects on mobile lock to `12px` so they align evenly with sibling filter pills.

## Layout

openLyft uses an adaptive shell centered on one-handed mobile reachability and calm desktop proportion:

- **Desktop (`≥1024px` / `lg`)**: Sticky floating left navigation rail (`228px` wide, `12px` outer margin, `calc(100dvh - 1.5rem)` height) beside a fluid `max-w-6xl` (`1152px`) centered stage with `px-8 py-7` (`32px` horizontal, `28px` vertical) padding. Multi-card sections expand cleanly into 2-column (`md:grid-cols-2`, `lg:grid-cols-2`) or 3-column (`lg:grid-cols-3` for Starter Programs) grids with `12px–16px` (`gap-3` / `gap-4`) gutters.
- **Mobile (`<1024px`)**: Compact top brand bar (`openLyft` monogram + Settings icon button) and a floating bottom pill navigation dock (`62px` height, 4 tabs + centered `+` quick-start FAB) respecting `env(safe-area-inset-*)` and bottom padding clearance (`6.25rem + safe-area`). When the software keyboard opens (`html.keyboard-open`), bottom chrome hides cleanly and modal sheets dock to the visual viewport (`--vvh`, `--vv-offset-top`).
- **Active Workout Stage (`/workout`)**: Distraction-free centered single column (`max-w-2xl` / `672px`). Mobile hides bottom navigation and top brand bar, exposing a dedicated `Minimize` (`ChevronDown`) button in the workout header to collapse back to Home while keeping `LiveSessionPill` pinned.
- **Spacing Rhythm**: Tight internal control gaps (`6px–10px`), card internal padding (`16px–20px`, hero `20px–28px`), and generous vertical section separation (`20px–24px` / `space-y-5` to `space-y-6`).

## Elevation & Depth

openLyft uses a strict **Two-Tier Volumetric Glass** depth model that delivers physical specular bevels and floating chrome without sacrificing 60fps mobile scroll performance.

- **Tier 1 — Live Frosted Glass**: Reserved strictly for top-level floating chrome (`.surface-floating-bar`: desktop sidebar, mobile bottom nav, rest timer bar) and modal/sheet frames (`.surface-elevated-sheet`). Applies `backdrop-filter: blur(16px–18px) saturate(145%)`, directional rim borders (lit top/left edge, shaded bottom/right edge), and deep floating shadows. Automatically drops `backdrop-filter: none` when `html.keyboard-open` is active so mobile typing stays lag-free.
- **Tier 2 — Optically Simulated Glass**: Applied to every card (`.surface-glass-card`), pill (`.surface-glass-pill`, `.liquid-pill-glass`), and recessed well (`.liquid-input-well`). Uses zero `backdrop-filter`—conveying depth purely through directional light/dark rim borders, subtle top-left radial sheen (`--glass-sheen`), and dual inset bevel + drop shadows.

### Shadow Vocabulary
- **Card Glass** (`box-shadow: inset 1px 1px 2px rgba(255, 255, 255, 0.16), inset -1px -1px 2px rgba(0, 0, 0, 0.48), inset 0 0 20px rgba(255, 255, 255, 0.025), 0 16px 38px -12px rgba(0, 0, 0, 0.62), 0 4px 12px -4px rgba(0, 0, 0, 0.36)`): Standard Tier 2 content containers.
- **Pill Glass** (`box-shadow: inset 1px 1px 2px rgba(255, 255, 255, 0.15), inset -1px -1px 2px rgba(0, 0, 0, 0.38), 0 4px 14px -4px rgba(0, 0, 0, 0.36)`): Secondary action pills, filter chips, and status badges.
- **Primary Pill** (`box-shadow: inset 0 1.5px 1px rgba(255, 255, 255, 0.92), inset 0 -1.5px 2px rgba(15, 23, 42, 0.22), 0 8px 22px -6px rgba(0, 0, 0, 0.55), 0 2px 6px -1px rgba(0, 0, 0, 0.35)`): High-emphasis machined primary CTAs.
- **Recessed Input Well** (`box-shadow: inset 0 2px 6px rgba(0, 0, 0, 0.48), inset 1px 1px 2px rgba(0, 0, 0, 0.32), inset 0 -1px 0 rgba(255, 255, 255, 0.12)`): Sunken inputs, textareas, and numeric set fields.
- **Floating Ambient** (`box-shadow: inset 1px 1px 2.5px rgba(255, 255, 255, 0.34), inset -1px -1px 2px rgba(0, 0, 0, 0.52), inset 0 0 22px rgba(255, 255, 255, 0.03), 0 22px 48px -12px rgba(0, 0, 0, 0.72), 0 4px 14px -3px rgba(0, 0, 0, 0.44)`): Persistent Tier 1 navigation rails and rest bar.
- **Floating Sheet** (`box-shadow: inset 1px 1px 3px rgba(255, 255, 255, 0.34), inset -1px -1px 2.5px rgba(0, 0, 0, 0.56), inset 0 0 28px rgba(255, 255, 255, 0.04), 0 32px 72px -16px rgba(0, 0, 0, 0.82), 0 8px 22px -5px rgba(0, 0, 0, 0.52)`): Topmost modal dialogs and bottom sheets over `--surface-scrim`.

### Named Rules
**The Zero Nested Blur Rule.** Only `.surface-elevated-sheet` and `.surface-floating-bar` may declare `backdrop-filter`; never apply `backdrop-filter` to cards, pills, inputs, or scrims, and never animate `backdrop-filter` in transitions (enforced by automated tests).

**The Recessed-vs-Raised Rule.** Controls that trigger actions sit *raised* with a top-left light rim; controls that accept user input sit *recessed* with a dark top-left shadow and subtle bottom catch-light, making tappable vs editable surfaces unmistakable at a glance.

## Shapes

Form language is governed by a concentric pill-and-rounded-container geometry:

- **Full Pills (`9999px`)**: All primary/secondary action buttons, segmented tab tracks, status pills, switches, filter chips, and the mobile bottom navigation dock.
- **Outer Containers (`24px–28px` / `rounded-3xl` / `--radius-outer`)**: Primary section cards, hero cockpit cards, exercise cards, floating sidebar, and modal sheets (mobile bottom sheets round top corners `rounded-t-3xl` only).
- **Mid Containers (`16px–20px` / `rounded-2xl` / `--radius-card`)**: Sub-cards, routine grid items, keypad buttons, and hairline metric strips nested inside outer sections.
- **Inner Wells (`12px` / `rounded-xl` / `--radius-inner`)**: Text/number inputs, set-row weight/rep wells, and compact action rows.
- **Directional Bevel Borders**: Every glass surface uses a `1px` asymmetric rim (`--glass-edge-light` top/left, `--glass-edge-dark` bottom/right for raised surfaces; reversed for recessed input wells).

## Components

Every component is tactile and machined: raised pill triggers, recessed input wells, crisp specular rims, generous touch targets (`>= 44×44px` via `.touch-target::after` on coarse pointers), and snappy spring physics (`SPRING_SNAPPY`, `SPRING_PILL`, `SPRING_SHEET`) that collapse cleanly under `prefers-reduced-motion: reduce`.

### Buttons
- **Shape:** Full pill (`9999px`) across all primary, glass, and icon-circle actions; rounded rectangular (`16px`) for full-width keypad digits and workout bottom actions.
- **Primary:** Glossy machined gradient (`--glass-primary-gradient`: bright white-silver in dark mode with `#14171d` ink; deep slate in light mode with `#f8fafc` ink), `1px` lit rim, `10px 20px` padding (`h-10`–`h-11`).
- **Secondary (Glass Pill):** Translucent `--surface-sub` fill with `--glass-pill-gradient`, asymmetric light/dark rim, `8px 16px` padding, and `--shadow-glass-pill`.
- **Hover / Focus / Active:** Desktop hover lifts `translateY(-1px) scale(1.02)` with brighter top-left rim (`--glass-rim-strong`); active press compresses to `scale(0.96–0.97)` with recessed shadow; keyboard focus shows a crisp `2px` `--ring` outline with `2px` offset.

### Chips & Filter Pills
- **Style:** Full pill (`9999px`), uniform `36px` height (`h-9`), `12px` (`text-xs`) medium weight. Unselected uses Glass Pill styling (`--muted-label` text); selected promotes to Primary Pill styling with `aria-pressed="true"`.
- **Filter Selects:** Native `<select>` filter pills (`All Muscles`, `All Equipment`, period selector) opt out of recessed input-well styling so they visually match adjacent filter buttons at identical `36px` height.

### Cards / Containers
- **Corner Style:** `24px` (`rounded-3xl`) for primary sections; `16px` (`rounded-2xl`) for grid cards and sub-items.
- **Background:** Tier 2 `--surface-card` + `--glass-sheen` (zero `backdrop-filter`).
- **Shadow Strategy:** `--shadow-glass-card` with directional rim borders.
- **Internal Padding:** `16px–20px` (`p-4` / `p-5`) standard; `20px–28px` (`p-5 sm:p-7`) on hero cockpit cards.
- **Nested Data Rule:** Never nest bordered cards inside cards; group multi-metric stats inside a single hairline-divided strip (`divide-x divide-border/40 bg-surface-sub/45`).

### Inputs / Fields
- **Style:** Recessed `--glass-input-well` gradient, inverted bevel border (dark top/left, light bottom/right), `--shadow-glass-well`, `12px` radius (`rounded-xl`), `8px 14px` padding.
- **Focus:** `outline: 2px solid transparent` (preserving Windows High Contrast / `forced-colors` visibility) combined with illuminated bottom catch-light (`--glass-focus-edge`) and soft outer glow (`--glass-focus-glow`).
- **Coarse Pointer:** Standard text/number inputs enforce `font-size: max(16px, 1rem)` on touch devices to prevent iOS Safari auto-zoom.

### Switches
- **Style:** Custom accessible Liquid Glass switch (`role="switch"`, `44×24px` pill track with `44px` coarse touch expansion). Off uses recessed `--surface-sub` with `--border-focus` rim; on illuminates in **Primary Cobalt** (`#6c8eff`) with a smooth `200ms` translated white thumb (`motion-reduce:transition-none`).

### Navigation
- **Desktop Sidebar:** Sticky floating Tier 1 pill-framed rail (`228px` wide) with `oL` monogram, full-width `+ Start Workout` primary CTA, 5 nav links (`Home`, `Routines`, `Stats`, `Exercises`, `Settings`) with a shared-element gliding active pill (`layoutId="desktop-sidebar-active-pill"`), and a working `Command Menu ⌘K` trigger.
- **Mobile Bottom Nav:** Floating Tier 1 pill dock (`62px` tall) with 4 evenly spaced tabs (`Home`, `Routines`, `Stats`, `Exercises`), gliding active pill (`layoutId="bottom-nav-active-pill"`), `11px` labels, and a centered `44×44px` primary `+` FAB.
- **Segmented Tab Bars:** Pill tracks (`surface-glass-pill p-1`) using `role="tablist"` / `role="tab"` with a spring-gliding active pill (`layoutId="stats-tab-active-pill"`) and fast opacity+y crossfade panels.

### Modals, Sheets & Toasts
- **Scrim & Frame:** Unified `--surface-scrim` backdrop (`rgba(8, 10, 14, 0.62)` dark / `rgba(15, 23, 42, 0.38)` light) behind a Tier 1 `.surface-elevated-sheet` (`rounded-t-3xl sm:rounded-3xl`), animated with `SPRING_SHEET` entrance and `DURATION_EXIT` (`160ms`) fade.
- **Accessibility Contract:** Every modal/sheet uses `useDialogA11y` for `Escape` dismissal, `Tab`/`Shift+Tab` focus trapping, initial focus, and trigger focus restoration.
- **UndoToast:** Floating Tier 1 notification bar with `5s` pause-on-hover countdown bar (`scaleX` transform) and `Ctrl/⌘+Z` shortcut, wired to all destructive actions (routine delete, exercise/set delete, workout discard, rest-day override).

### Signature Components: SetRow, KeypadSheet, RestBar & BodyMap
- **SetRow (`SET · PREV · WEIGHT · REPS · EFFORT · ✓`)**: Single-line aligned grid with `tabular-nums`, tap-to-copy `PREV`, recessed weight/rep buttons, tactile spring checkmark button (`bg-emerald` with `#0b130f` ink), and animated Quick SET popover for warmup/intensifiers.
- **KeypadSheet**: Bottom-anchored 3×4 machined numeric keypad with `±` increment steppers, live `kg`/`lb` toggle, barbell plate-shorthand pills (`1p / 2p / 3p`), and full physical keyboard entry (`0-9`, `.`, `Backspace`, `Enter`, `Escape`).
- **RestBar**: Floating Tier 1 bottom bar with `-15s` / `+15s` / `Skip` pill controls and a GPU compositor-only `scaleX` progress track (`bg-cobalt` counting down, `bg-amber` in overtime).
- **BodyMap & ExerciseArt**: Interactive 21-muscle front/back SVG anatomy map (`role="button"`, keyboard-selectable) and 2-frame monochrome CC BY-SA 4.0 vector pose illustrations tinted directly from foreground tokens.

## Do's and Don'ts

### Do:
- **Do** enforce the Two-Tier Glass boundary: use `backdrop-filter` only on `.surface-elevated-sheet` and `.surface-floating-bar`, and optical bevels everywhere else.
- **Do** pair `tabular-nums` with every numeric workout, timer, plate-math, and analytics value.
- **Do** use dark ink (`#14171d` or `#0b130f`) on filled Emerald, Coral, and primary light-surface buttons to maintain WCAG AA contrast.
- **Do** animate progress bars and timers exclusively via GPU `transform: scaleX(...)` and wrap state transitions in `MotionConfig reducedMotion="user"`.
- **Do** wire every modal through `useDialogA11y` with `--surface-scrim` and wire every destructive action through `UndoToast`.
- **Do** attach `.touch-target` to compact buttons, pills, and switches so mobile coarse-pointer hit areas always reach at least `44×44px`.

### Don't:
- **Don't** hard-code Tailwind palette shades like `text-amber-400` or `bg-black/55`; always use the semantic CSS variables (`text-amber`, `bg-[var(--surface-scrim)]`, `text-destructive`).
- **Don't** nest bordered cards inside cards; use hairline-divided strips or spacing inside an outer `rounded-3xl` container.
- **Don't** use flat matte Tailwind buttons (`bg-muted/70 rounded-xl`) or raw browser checkboxes in Settings or sheets; use canonical Liquid Glass pills and `GlassSwitch`.
- **Don't** disable pinch-to-zoom (`userScalable: false`), apply global `user-select: none` on `body`, or strip focus outlines (`outline: none`) without a `forced-colors`-safe fallback.
- **Don't** animate layout properties (`width`, `height`, `top`, `left`) or `backdrop-filter` in CSS transitions.
- **Don't** add neon gradients, stock gym photography, social feeds, or decorative clutter that competes with lifting data.
