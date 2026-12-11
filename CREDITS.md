# Credits

## Exercise illustrations (CC BY-SA 4.0)

The monochrome vector exercise illustrations used in openLift come from
[Workout Guide](https://github.com/bryllim/workout-guide) by
[Bryl Lim](https://bryllim.com), which builds on pose artwork from
[Everkinetic](https://github.com/everkinetic/data), together with pose paths
curated in [GymMane](https://github.com/InlitX/GymMane) by **InlitX**.

Both Workout Guide and Everkinetic are licensed under
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), and openLift's
copies of these exercise illustrations remain under that same **CC BY-SA 4.0**
license (while openLift's own code is licensed under GNU AGPL v3.0-or-later).

**Changes made.** Each Workout Guide frame is a 512 × 512 SVG holding a single
`<path>`. Following GymMane's pipeline, the path data is stored as compact
plain-text SVG path strings (one path per frame) so openLift renders and tints
each frame dynamically with the active theme instead of shipping fixed-color
raster images. The pose geometry is preserved unmodified.

**From Everkinetic.** Illustrations not covered by Workout Guide come directly
from the Everkinetic `dist/svg/` drawings (`NNNN-relaxation.svg` and
`NNNN-tension.svg`), cropped to a consistent frame box, recolored for monochrome
display, and vector-traced into a single path per pose (two frames per
exercise).

**From Open Exercise Art.** `reverse-pec-deck` and `bayesian-cable-curl` start
from single drawings of
[Open Exercise Art](https://github.com/AlexMollard/Open-Exercise-Art) by
Alex Mollard, licensed under
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)
(`reverse-pec-deck.svg` and `one-arm-cable-curl.svg`), with additional animation
frames derived by repositioning the arms and machine parts while keeping the
body and line weight unchanged.

## Upstream projects & datasets

- [**openGym**](https://github.com/DuarteSantos8/openGym) by **DuarteSantos8** (GNU AGPL v3.0) — exercise metadata conventions and body-map coordinate system. No proprietary Gym Visual media is copied or referenced.
- [**GymMane**](https://github.com/InlitX/GymMane) by **InlitX** (GNU GPL v3.0) — vector exercise pose pipeline, progression model inspiration, and equipment math concepts.
- [**MuscleMap**](https://github.com/melihcolpan/MuscleMap) by Melih Colpan (MIT License) — anatomical body-map muscle outlines.
- [**ExerciseDB v1**](https://exercisedb.dev/) via [**hasaneyldrm/exercises-dataset**](https://github.com/hasaneyldrm/exercises-dataset) (MIT License) — upstream English exercise names, muscles, and instructions.
- **openCalory** — sibling application architecture, Liquid Glass design tokens, and shared local-first Dexie/Turso sync primitives.

See [NOTICE.md](NOTICE.md) for verbatim third-party license texts.
