# Accessibility Statement

**openLyft** is committed to making strength and hypertrophy tracking accessible to everyone, whether training in a gym with one hand, navigating by keyboard, or using assistive technologies.

## Conformance Target

We aim to conform to the **Web Content Accessibility Guidelines (WCAG) 2.1, Level AA** across all core workflows—logging workouts, building routines, browsing the exercise library, reviewing recovery maps and monthly reports, and managing settings.

## Accessibility Practices in openLyft

- **Semantic UI Primitives**: Interactive controls, dialogs, sheets, tabs, and menus are built on accessible `@base-ui/react` primitives with proper ARIA roles, states, and keyboard focus management.
- **Keyboard Navigation**: Core flows support keyboard operation (`Tab`, `Shift+Tab`, `Enter`, `Space`, `Escape`, `⌘K`/`Ctrl+K` Command Palette, `Ctrl/⌘+Z` UndoToast, and arrow-key navigation across composite widgets including Month/Quarter/Year training calendar heatmaps) with focus trapping in modals/sheets (`useDialogA11y`) and visible focus indicators.
- **Color Contrast & Themes**: Both dark and light Liquid Glass themes are designed to preserve readable text and control contrast, and status cues (such as ACWR recovery states, PR badges, and completed sets) pair color with text labels or icons rather than relying on color alone.
- **Motion Sensitivity**: Animations and transitions respect the user's `prefers-reduced-motion` operating system preference.
- **Touch & One-Handed Ergonomics**: Active workout controls—including set checkboxes, the thumb keypad, and rest timer actions—use generous touch targets for reliable use during training.
- **Non-Audio Timer Feedback**: Rest and hold timers pair optional music-safe Web Audio chimes with visual countdown states and optional Web Push notifications.
- **Data Visualizations & Anatomy Maps**: Muscle heatmaps, recovery views, and analytics summaries provide structured text readouts alongside visual SVG/Canvas graphics.

## Known Limitations & Ongoing Work

- Exported PNG share cards rendered via the 6-slide HTML Canvas deck are static images; the underlying statistics remain accessible as structured text in the Workout Recap and Stats & Reports views.
- Complex interactive SVG muscle diagrams and high-density analytics views are continuously tested and refined for smoother screen-reader announcements.

## Feedback & Reporting Accessibility Issues

If you encounter an accessibility barrier in openLyft, please open an issue on [GitHub](https://github.com/NathanP278/openLyft/issues) with:

- The page or feature where you encountered the issue
- A description of the barrier
- Your device, operating system, browser, and assistive technology (if applicable)

Accessibility bugs are treated as high-priority fixes.
