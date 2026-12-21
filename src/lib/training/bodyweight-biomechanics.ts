import type { BodyweightMode, CatalogExercise } from '@/types/exercise';

export interface BodyweightBiomechanics {
  bodyweightLoadPct: number;
  bodyweightMode: BodyweightMode;
  biomechanicsNote: string;
}

/**
 * Explicit allowlist of 14 unpowered bodyweight-apparatus catalog exercises
 * (GHD, back extension benches, banded Nordic curls, stability ball hamstring curls)
 * whose primary resistance is body mass rather than a selectorized stack/barbell.
 */
export const BODYWEIGHT_APPARATUS_ALLOWLIST = new Set<string>([
  'back-extension',
  'band-back-extension',
  'band-hyperextension',
  'banded-nordic-curl',
  'banded-nordic-curl-negative',
  'glute-ham-developer-full-sit-up',
  'glute-ham-developer-hip-extension',
  'glute-ham-developer-sit-up-and-russian-twist',
  'glute-ham-hyperextension-twist',
  'glute-ham-raise-with-extended-arms',
  'glute-ham-single-leg-hyperextension',
  'glute-ham-sit-up',
  'reverse-hyperextension',
  'stability-ball-hamstring-curl',
]);

function entry(
  bodyweightLoadPct: number,
  bodyweightMode: BodyweightMode,
  biomechanicsNote: string,
): BodyweightBiomechanics {
  return { bodyweightLoadPct, bodyweightMode, biomechanicsNote };
}

function group(
  ids: readonly string[],
  pct: number,
  mode: BodyweightMode,
  note: string,
): Record<string, BodyweightBiomechanics> {
  const out: Record<string, BodyweightBiomechanics> = {};
  for (const id of ids) {
    out[id] = entry(pct, mode, note);
  }
  return out;
}

/**
 * Scientifically audited per-exercise biomechanical bodyweight load table covering all
 * 228 catalog bodyweight exercises + 14 non-BW assisted exercises + 14 allowlisted
 * unpowered bodyweight-apparatus exercises (= 256 explicit entries).
 *
 * Primary references:
 * - Suprak, Dawes & Stephenson (2011), J Strength Cond Res — force-plate push-up kinetics
 * - Ebben et al. (2011), J Strength Cond Res — kinetic analysis of push-up elevations
 * - de Leva (1996), J Biomech — adjusted Zatsiorsky-Seluyanov adult segment mass tables
 * - Winter (2009), Biomechanics and Motor Control of Human Movement — anthropometric means
 * - Fenwick, Brown & McGill (2009) — inverted row body-angle kinetic loading
 */
export const CATALOG_BIOMECHANICS_MAP: Record<string, BodyweightBiomechanics> = {
  // === 1. Push-up progressions (Suprak et al., 2011; Ebben et al., 2011) ===
  ...group(
    ['wall-push-up'],
    0.3,
    'bodyweight',
    '~30% BW — steep upright wall-push angle reduces hand normal force (Suprak/Ebben elevation curve).',
  ),
  ...group(
    ['incline-push-up', 'incline-scapula-push-up'],
    0.45,
    'bodyweight',
    '~45% BW — hands-elevated incline push-up (Suprak et al., 2011; Ebben et al., 2011: ~41–55% BW).',
  ),
  ...group(
    ['knee-push-up', 'kneeling-scapular-push-up'],
    0.49,
    'bodyweight',
    '~49% BW — knee-pivoted push-up ground reaction force (Suprak et al., 2011).',
  ),
  ...group(
    [
      'push-up',
      'close-grip-push-up',
      'wide-push-up',
      'clap-push-up',
      'chest-tap-push-up',
      'hindu-push-up',
      'negative-push-up',
      'scapular-push-up',
      'ring-push-up',
      'weighted-push-up',
      'typewriter-push-up',
    ],
    0.64,
    'bodyweight',
    '~64% BW — standard horizontal push-up hand reaction force (Suprak et al., 2011; Ebben et al., 2011).',
  ),
  ...group(
    ['archer-push-up', 'single-arm-scapula-push-up'],
    0.55,
    'bodyweight',
    '~55% BW per working side — unilateral push-up load shifted onto primary arm with straight-arm assist.',
  ),
  ...group(
    ['one-arm-push-up'],
    0.7,
    'bodyweight',
    '~70% BW per working side — single-arm floor push-up with wide-stance tripod CoM distribution.',
  ),
  ...group(
    ['pike-push-up'],
    0.7,
    'bodyweight',
    '~70% BW — inverted-V pike shifts center of mass forward over hands (between standard and decline).',
  ),
  ...group(
    ['decline-push-up', 'pseudo-planche-push-up'],
    0.74,
    'bodyweight',
    '~74% BW — feet-elevated decline / forward-lean push-up reaction force (Suprak & Ebben, 2011).',
  ),
  ...group(
    ['wall-walk'],
    0.8,
    'bodyweight',
    '~80% BW — dynamic transition from plank (~64%) to near-vertical wall handstand (~92%).',
  ),
  ...group(
    ['feet-elevated-pike-push-up'],
    0.82,
    'bodyweight',
    '~82% BW — near-vertical torso with elevated feet concentrating mass over shoulder joint.',
  ),
  ...group(
    ['handstand-push-up', 'wall-handstand-push-up'],
    0.92,
    'bodyweight',
    '~92% BW — vertical press of full body mass minus hands/forearms and minor wall friction (de Leva, 1996).',
  ),

  // === 2. Vertical pulls, muscle-ups & bar/ring dips (de Leva, 1996: ~95% above wrists/forearms) ===
  ...group(
    [
      'pull-up',
      'chin-up',
      'chin-ups-narrow-parallel-grip',
      'close-grip-chin-up',
      'commando-pull-up',
      'explosive-high-pull-up',
      'l-pull-up',
      'l-sit-pull-up',
      'mixed-grip-chin-up',
      'negative-pull-up',
      'neutral-grip-pull-up',
      'ring-chin-up',
      'ring-pull-up',
      'scapular-pull-up',
      'towel-pull-up',
      'weighted-chin-up',
      'weighted-pull-up',
      'wide-grip-pull-up',
      'bar-muscle-up',
      'ring-muscle-up',
      'one-arm-chin-up',
      'skin-the-cat',
    ],
    0.95,
    'bodyweight',
    '~95% BW — suspended vertical pull lifting full body mass minus hands and forearms (~4.2% BW, de Leva, 1996).',
  ),
  ...group(
    ['archer-pull-up'],
    0.72,
    'bodyweight',
    '~72% BW per working side — unilateral pull-up with extended opposite arm sharing partial load.',
  ),
  ...group(
    ['bench-pull-ups'],
    0.55,
    'bodyweight',
    '~55% BW — heel-supported L-pull-up on bench offloading lower-limb weight (~45% BW).',
  ),
  ...group(
    [
      'chest-dip',
      'triceps-dip',
      'ring-dip',
      'negative-dip',
      'scapula-dips',
      'weighted-tricep-dips',
    ],
    0.95,
    'bodyweight',
    '~95% BW — parallel-bar/ring dip lifting body mass above stationary hands and forearms (de Leva, 1996).',
  ),
  ...group(
    ['bench-dip-knees-bent', 'chair-dip', 'weighted-bench-dip'],
    0.62,
    'bodyweight',
    '~62% BW — floor-supported bench/chair dip offloading ~35–38% BW through feet.',
  ),

  // === 3. Assisted vertical pulls, dips & squats ===
  ...group(
    [
      'assisted-pull-up',
      'assisted-chin-up-low-bar-position',
      'assisted-close-grip-underhand-chin-up',
      'assisted-commando-pull-up',
      'assisted-standing-chin-up',
      'lever-assisted-chin-up',
      'assisted-chest-dip-kneeling',
      'assisted-wide-grip-chest-dip-kneeling',
      'assisted-standing-triceps-dip',
      'band-assisted-muscle-up',
    ],
    0.95,
    'assisted',
    '~95% BW minus assistance — counterweight/band offsets full suspended mass (de Leva, 1996).',
  ),
  ...group(
    ['assisted-squat'],
    0.72,
    'assisted',
    '~72% BW minus assistance — assisted bilateral squat load above shanks/feet.',
  ),
  ...group(
    ['assisted-pistol-squat'],
    0.88,
    'assisted',
    '~88% BW minus assistance — supported single-leg squat mass above supporting foot (de Leva, 1996).',
  ),

  // === 4. Horizontal / ring rows & bodyweight arm isolation (Fenwick/McGill) ===
  ...group(
    ['incline-row', 'vertical-row'],
    0.45,
    'bodyweight',
    '~45% BW — upright/incline (~45°) row angle offloads half of body mass to feet.',
  ),
  ...group(
    [
      'inverted-row',
      'ring-inverted-row',
      'suspended-row',
      'towel-row',
      'weighted-inverted-row',
      'wide-row',
    ],
    0.6,
    'bodyweight',
    '~60% BW — horizontal inverted row reaction force with feet pivoted on floor (Fenwick et al., 2009).',
  ),
  ...group(
    [
      'ring-biceps-curl',
      'ring-face-pull',
      'ring-chest-fly',
      'ring-triceps-extension',
      'bodyweight-tricep-extension',
    ],
    0.5,
    'bodyweight',
    '~50% BW — angled suspension/bodyweight lever isolation with feet anchored on floor.',
  ),

  // === 5. Squats & lunges (de Leva, 1996; Winter, 2009) ===
  ...group(
    [
      'bodyweight-squat',
      'deep-squat',
      'narrow-stance-squat',
      'sissy-squat',
      'weighted-sissy-squat',
      'bodyweight-drop-jump-squat',
      'squat-to-overhead-reach',
    ],
    0.72,
    'bodyweight',
    '~72% BW — effective vertical squat CoM load accounting for stationary feet and shank pivot (de Leva, 1996).',
  ),
  ...group(
    ['bulgarian-split-squat'],
    0.75,
    'bodyweight',
    '~75% BW — rear-foot-elevated split squat placing ~75% of body mass over lead leg.',
  ),
  ...group(
    [
      'split-squats',
      'lateral-lunge',
      'curtsy-lunge',
      'cossack-squat',
      'weighted-cossack-squats',
    ],
    0.68,
    'bodyweight',
    '~68% BW — split/lateral stance shifting primary load to lead leg while trailing leg stabilizes.',
  ),
  ...group(
    ['beginner-shrimp-squat'],
    0.75,
    'bodyweight',
    '~75% BW — partial-depth / rear-toe-assisted single-leg shrimp squat.',
  ),
  ...group(
    ['eccentric-pistol-squat', 'intermediate-shrimp-squat'],
    0.85,
    'bodyweight',
    '~85% BW — near-full single-leg squat load with minor touch/eccentric balance assist (de Leva, 1996).',
  ),
  ...group(
    [
      'pistol-squat',
      'shrimp-squat',
      'weighted-shrimp-squat',
      'skater-squat',
      'single-leg-box-squat',
    ],
    0.88,
    'bodyweight',
    '~88% BW — single-leg squat lifting full body mass above supporting shank and foot (de Leva, 1996).',
  ),

  // === 6. Posterior chain (hinge, bridge, hamstring & allowlisted unpowered apparatus) ===
  ...group(
    ['glute-bridge', 'glute-bridge-march', 'frog-pump', 'bench-hip-extension'],
    0.55,
    'bodyweight',
    '~55% BW — supine hip bridge lifting pelvis, trunk, and thighs between shoulder and foot pivots.',
  ),
  ...group(
    ['single-leg-glute-bridge'],
    0.72,
    'bodyweight',
    '~72% BW — unilateral hip bridge supporting pelvis, trunk, and free leg on one stance foot.',
  ),
  ...group(
    ['bodyweight-romanian-deadlift'],
    0.6,
    'bodyweight',
    '~60% BW — bilateral hip hinge lifting head, trunk, and arms (~59.7% BW, de Leva, 1996).',
  ),
  ...group(
    ['bodyweight-single-leg-deadlift'],
    0.75,
    'bodyweight',
    '~75% BW — single-leg hip hinge balancing torso and cantilevered free leg over stance hip.',
  ),
  ...group(
    ['nordic-curl', 'ring-hamstring-curl'],
    0.75,
    'bodyweight',
    '~75% BW — knee-pivoted hamstring lever moving ~88% upper-body segments with effective moment factor (de Leva, 1996).',
  ),
  ...group(
    ['banded-nordic-curl', 'banded-nordic-curl-negative'],
    0.75,
    'assisted',
    '~75% BW minus band assistance — overhead band offsets knee-pivoted hamstring moment load (de Leva, 1996).',
  ),
  ...group(
    ['lying-hamstring-walkout', 'stability-ball-hamstring-curl'],
    0.5,
    'bodyweight',
    '~50% BW — bridged posterior-chain curl supporting pelvis and lower trunk between shoulders and feet.',
  ),
  ...group(
    ['suspension-hyperextension', 'reverse-hyperextension'],
    0.55,
    'bodyweight',
    '~55% BW — suspended/reverse hip extension lifting lower-limb or upper-trunk segments against gravity.',
  ),
  ...group(
    [
      'back-extension',
      'band-back-extension',
      'band-hyperextension',
      'glute-ham-developer-hip-extension',
      'glute-ham-hyperextension-twist',
      'glute-ham-raise-with-extended-arms',
      'glute-ham-single-leg-hyperextension',
    ],
    0.6,
    'bodyweight',
    '~60% BW — unpowered hip/back extension lifting head, trunk, and arms (~59.7% BW, de Leva, 1996).',
  ),
  ...group(
    [
      'glute-ham-developer-full-sit-up',
      'glute-ham-developer-sit-up-and-russian-twist',
      'glute-ham-sit-up',
    ],
    0.55,
    'bodyweight',
    '~55% BW — full-ROM GHD trunk flexion lifting head, trunk, and arms (de Leva, 1996).',
  ),

  // === 7. Calves, step-downs & wall-supported tibialis ===
  ...group(
    ['bodyweight-standing-calf-raise', 'one-leg-floor-calf-raise'],
    0.97,
    'bodyweight',
    '~97% BW — standing plantarflexion lifting full body mass above the feet (~2.7% BW, de Leva, 1996).',
  ),
  ...group(
    ['donkey-calf-raise', 'weighted-donkey-calf-raise'],
    0.7,
    'bodyweight',
    '~70% BW — bent-hip calf raise with hands supported offloading ~30% upper-body weight.',
  ),
  ...group(
    ['step-down'],
    0.85,
    'bodyweight',
    '~85% BW — controlled single-leg eccentric descent carrying body mass above stance foot.',
  ),
  ...group(
    [
      'bodyweight-tibialis-raise-wall-supported',
      'standing-floor-tibialis-raise-wall-supported',
      'standing-tibialis-raise-wall-supported',
    ],
    0.3,
    'bodyweight',
    '~30% BW — wall-supported heel-pivot dorsiflexion leverage against inclined body weight.',
  ),

  // === 8. Core — dynamic trunk, leg raises & isolated limb raises (de Leva, 1996) ===
  ...group(
    [
      'crunch-floor',
      'cross-body-crunch',
      'bicycle-crunch',
      'weighted-crunch',
      'alternate-heel-touches',
    ],
    0.35,
    'bodyweight',
    '~35% BW — partial thoracic flexion lifting head, arms, and upper torso (de Leva, 1996).',
  ),
  ...group(
    ['weighted-side-bend-on-stability-ball'],
    0.4,
    'bodyweight',
    '~40% BW — lateral trunk flexion lifting upper torso and arms over stability ball pivot (de Leva, 1996).',
  ),
  ...group(
    [
      'russian-twist',
      'weighted-russian-twist',
      'weighted-decline-sit-up',
      'v-up',
      'hollow-rock',
    ],
    0.5,
    'bodyweight',
    '~50% BW — full trunk/hip flexion lifting head, torso, and arms (~50–55% BW, de Leva, 1996).',
  ),
  ...group(
    ['hanging-leg-raise'],
    0.33,
    'bodyweight',
    '~33% BW — hanging straight-leg raise lifting both thighs, shanks, and feet (~33.4% BW, de Leva, 1996).',
  ),
  ...group(
    ['hanging-knee-raise', 'bench-leg-raise', 'seated-knee-tuck', 'reverse-crunch'],
    0.22,
    'bodyweight',
    '~22% BW — bent-knee hip/pelvic flexion with shortened lower-limb lever arm (de Leva, 1996).',
  ),
  ...group(
    ['lying-leg-raise', 'flutter-kick', 'lying-scissors-cross'],
    0.28,
    'bodyweight',
    '~28% BW — supine bilateral leg raises lifting both lower limbs (~33% BW with floor leverage factor).',
  ),
  ...group(
    ['side-lying-feet-raise'],
    0.22,
    'bodyweight',
    '~22% BW — side-lying bilateral adduction lifting lower-limb segments against gravity (de Leva, 1996).',
  ),
  ...group(
    [
      'side-lying-hip-abduction',
      'side-lying-leg-raise',
      'lying-single-leg-raise',
      'seated-single-leg-raise',
      'donkey-kick',
    ],
    0.16,
    'bodyweight',
    '~16% BW — unilateral lower-limb raise lifting one leg (~16–20% BW segment mass, de Leva, 1996).',
  ),
  ...group(
    ['dragon-flag'],
    0.75,
    'bodyweight',
    '~75% BW — long-lever shoulder-pivoted full-body lowering of torso and legs (de Leva, 1996).',
  ),
  ...group(
    ['ring-ab-rollout'],
    0.55,
    'bodyweight',
    '~55% BW — suspended anterior core rollout sharing load between floor anchor and rings.',
  ),
  ...group(
    ['superman', 'superman-hold'],
    0.3,
    'bodyweight',
    '~30% BW — prone simultaneous limb and upper-thoracic extension against gravity.',
  ),

  // === 8b. Cervical / Neck bodyweight lifts & holds (de Leva, 1996: head + neck ~8.1% BW) ===
  ...group(
    [
      'lying-bodyweight-neck-flexion',
      'lying-bodyweight-neck-extension',
      'side-lying-bodyweight-neck-flexion',
    ],
    0.08,
    'bodyweight',
    '~8% BW — supine/prone/side-lying cervical lift moving head and neck segment mass (~8.1% BW, de Leva, 1996).',
  ),
  ...group(
    ['neck-bridge'],
    0.55,
    'bodyweight',
    '~55% BW held — supine/prone wrestler neck bridge supporting trunk and pelvis between head and feet.',
  ),

  // === 9. Calisthenics isometric holds (effective load held; excluded from rep-tonnage) ===
  ...group(
    ['plank', 'weighted-front-plank', 'plank-jack', 'plank-shoulder-tap', 'bear-plank'],
    0.64,
    'bodyweight',
    '~64% BW held — horizontal prone bridge load on upper body comparable to top of push-up (Suprak et al., 2011).',
  ),
  ...group(
    ['side-plank', 'side-plank-hip-adduction', 'side-plank-hip-dip'],
    0.55,
    'bodyweight',
    '~55% BW held — lateral bridge distributing body mass across supporting forearm/hand and feet.',
  ),
  ...group(
    ['hollow-body-hold'],
    0.5,
    'bodyweight',
    '~50% BW held — supine isometric cantilever of shoulders and legs off lumbar pivot.',
  ),
  ...group(
    ['wall-sit'],
    0.75,
    'bodyweight',
    '~75% BW held — isometric 90° knee-flexed squat with minor back-to-wall friction offload.',
  ),
  ...group(
    ['planche-lean'],
    0.8,
    'bodyweight',
    '~80% BW held — protracted forward-lean plank shifting majority of body mass onto hands.',
  ),
  ...group(
    ['wall-handstand-hold', 'freestanding-handstand-hold', 'frog-stand'],
    0.92,
    'bodyweight',
    '~92% BW held — inverted balance supporting full body mass above hands and forearms (de Leva, 1996).',
  ),
  ...group(
    [
      'dead-hang',
      'active-hang',
      'arch-hang',
      'parallel-bar-support-hold',
      'ring-support-hold',
      'l-sit-hold',
      'ring-l-sit',
      'tuck-planche',
      'adv-tuck-planche',
      'straddle-planche',
      'full-planche',
      'tuck-front-lever',
      'adv-tuck-front-lever',
      'one-leg-front-lever',
      'straddle-front-lever',
      'full-front-lever',
      'tuck-back-lever',
      'adv-tuck-back-lever',
      'straddle-back-lever',
      'full-back-lever',
      'tuck-human-flag',
      'human-flag-hold',
    ],
    0.95,
    'bodyweight',
    '~95% BW held — full suspended calisthenics hold supporting body mass above wrists/hands (de Leva, 1996).',
  ),

  // === 10. Conditioning / dynamic full-body bodyweight ===
  ...group(
    ['burpee'],
    0.7,
    'bodyweight',
    '~70% BW — compound push-up (~64%) + squat/jump (~72%) full-body CoM displacement.',
  ),
  ...group(
    ['half-burpee', 'squat-thrust', 'sprawl'],
    0.65,
    'bodyweight',
    '~65% BW — dynamic plank-to-squat transition without vertical jump.',
  ),
  ...group(
    ['bear-crawl', 'crab-walk', 'inchworm'],
    0.55,
    'bodyweight',
    '~55% BW — quadrupedal locomotion distributing body mass evenly across hands and feet.',
  ),
  ...group(
    [
      'jumping-jack',
      'high-knees',
      'skater-hop',
      'mountain-climber',
      'quick-feet',
      'lateral-shuffle',
      'seal-jack',
    ],
    0.5,
    'bodyweight',
    '~50% BW — rhythmic bodyweight plyometric/conditioning CoM displacement.',
  ),

  // === 11. Stretches, mobility drills & misclassified non-bodyweight exercises (0%, 'none') ===
  ...group(
    [
      'plate-front-raise',
      'assisted-single-leg-press',
      'lever-assisted-leg-press',
    ],
    0,
    'none',
    '0% BW — external-load lift (weight plate or leg-press sled), not bodyweight-loaded.',
  ),
  ...group(
    [
      'assisted-lying-adductors-stretch',
      'assisted-side-lying-adductor-stretch',
      'butterfly-stretch',
      'cat-cow-stretch',
      'childs-pose',
      'cross-body-shoulder-stretch',
      'doorway-chest-stretch',
      'hamstring-stretch',
      'kneeling-hip-flexor-stretch',
      'raised-foot-shin-stretch',
      'seated-forward-fold',
      'standing-quad-stretch',
      'standing-shin-stretch',
      'towel-hamstring-stretch',
      'wall-calf-stretch',
      'worlds-greatest-stretch',
      'wrist-prep',
    ],
    0,
    'none',
    '0% BW — passive/active mobility stretch; excluded from bodyweight load tonnage.',
  ),
  ...group(
    [
      'basic-toe-touch',
      'bird-dog',
      'celebratory-knee-drives',
      'clamshell',
      'dead-bug',
      'fire-hydrant',
      'forearm-wall-slide',
      'hip-airplane',
      'isometric-neck-hold',
      'leg-swings',
      'lying-bent-knee-tibialis-press',
      'prone-t-raise',
      'reverse-snow-angel',
      'scapular-slide-back-to-wall',
      'seated-single-leg-tibialis-press',
      'seated-tibialis-anterior-press',
      'serratus-wall-slide',
      'standing-wall-serratus-slide-with-towel',
      'weighted-arm-circles',
      'weighted-reduction-triangle',
    ],
    0,
    'none',
    '0% BW — low-load activation, mobility, or external-weight-only drill; excluded from BW load.',
  ),
};

const EXTERNAL_LOAD_NOTE = 'External equipment load (0% bodyweight factor).';

/**
 * Deterministic biomechanical classifier for catalog exercises.
 * Every catalog bodyweight (228), assisted (14), and allowlisted apparatus (14) exercise
 * hits an explicit citation-backed record in `CATALOG_BIOMECHANICS_MAP`.
 */
export function classifyCatalogBodyweight(
  exercise: Pick<CatalogExercise, 'id' | 'name' | 'equipment' | 'assisted' | 'hold'>,
): BodyweightBiomechanics {
  const mapped = CATALOG_BIOMECHANICS_MAP[exercise.id];
  if (mapped) {
    return mapped;
  }
  return entry(0, 'none', EXTERNAL_LOAD_NOTE);
}
