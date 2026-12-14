'use client';

import React, { useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Camera, ImagePlus, Trash2, X } from 'lucide-react';
import { db, generateId } from '@/lib/db/openlyft-db';
import { useDialogA11y } from '@/lib/a11y/use-dialog-a11y';
import { formatEquipment } from '@/lib/exercises/format';
import { compressExercisePhoto } from '@/lib/exercises/photo-compress';
import {
  DURATION_EXIT,
  EASE_EXPRESSIVE,
  SPRING_SHEET,
  isTestEnvironment,
  triggerHaptic,
} from '@/lib/motion';
import { MUSCLE_METADATA } from '@/lib/muscles/muscles';
import { GlassSwitch } from '@/components/ui/glass-switch';
import {
  MUSCLES_21,
  type BodyweightMode,
  type CustomExercise,
  type EquipmentKind,
  type MuscleSlug,
} from '@/types/exercise';

const EQUIPMENT_OPTIONS: readonly EquipmentKind[] = [
  'barbell',
  'dumbbell',
  'cable',
  'machine',
  'bodyweight',
  'smith',
  'kettlebell',
  'ez-bar',
  'trap-bar',
  'band',
  'sled',
  'cardio',
  'other',
];

export interface CustomExerciseSheetProps {
  open: boolean;
  initialExercise?: CustomExercise | null;
  onSaved: (exercise: CustomExercise) => void;
  onClose: () => void;
}

export function CustomExerciseSheet(props: CustomExerciseSheetProps) {
  return (
    <AnimatePresence>
      {props.open ? (
        <CustomExerciseSheetInner
          key={props.initialExercise?.id ?? 'new'}
          {...props}
        />
      ) : null}
    </AnimatePresence>
  );
}

function CustomExerciseSheetInner({
  initialExercise,
  onSaved,
  onClose,
}: CustomExerciseSheetProps) {
  const isEdit = Boolean(initialExercise);
  const dialogRef = useDialogA11y(true, onClose);
  const uploadRef = useRef<HTMLInputElement | null>(null);
  const cameraRef = useRef<HTMLInputElement | null>(null);

  const [name, setName] = useState(initialExercise?.name ?? '');
  const [primaryMuscle, setPrimaryMuscle] = useState<MuscleSlug>(
    initialExercise?.primaryMuscle ?? 'chest',
  );
  const [secondaryMuscles, setSecondaryMuscles] = useState<MuscleSlug[]>(
    initialExercise?.secondaryMuscles ?? [],
  );
  const [equipment, setEquipment] = useState<EquipmentKind>(
    initialExercise?.equipment ?? 'dumbbell',
  );
  const [hold, setHold] = useState(Boolean(initialExercise?.hold));
  const [assisted, setAssisted] = useState(Boolean(initialExercise?.assisted));
  const [eachSide, setEachSide] = useState(Boolean(initialExercise?.eachSideDefault));
  const hasExplicitBwConfig = Boolean(
    initialExercise &&
      initialExercise.bodyweightLoadPct != null &&
      (initialExercise.equipment === 'bodyweight' ||
        initialExercise.assisted ||
        (initialExercise.bodyweightMode && initialExercise.bodyweightMode !== 'none')),
  );
  const [bwPctInput, setBwPctInput] = useState<string>(() => {
    if (hasExplicitBwConfig && initialExercise?.bodyweightLoadPct != null) {
      return String(Math.round(initialExercise.bodyweightLoadPct * 100));
    }
    if (initialExercise?.assisted) return '95';
    return '65';
  });
  const [bwPctTouched, setBwPctTouched] = useState(hasExplicitBwConfig);
  const [instructionsText, setInstructionsText] = useState(
    (initialExercise?.instructions ?? []).join('\n'),
  );
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(
    initialExercise?.photoDataUrl ?? null,
  );
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [compressingPhoto, setCompressingPhoto] = useState(false);
  const [saving, setSaving] = useState(false);

  const showBodyweightPct = equipment === 'bodyweight' || assisted;

  const handleEquipmentChange = (nextEquip: EquipmentKind) => {
    setEquipment(nextEquip);
    if (!bwPctTouched) {
      if (assisted) {
        setBwPctInput('95');
      } else if (nextEquip === 'bodyweight') {
        setBwPctInput('65');
      }
    }
  };

  const handleToggleAssisted = () => {
    const next = !assisted;
    setAssisted(next);
    if (!bwPctTouched) {
      if (next) {
        setBwPctInput('95');
      } else if (equipment === 'bodyweight') {
        setBwPctInput('65');
      }
    }
  };

  const handlePrimaryChange = (nextPrimary: MuscleSlug) => {
    setPrimaryMuscle(nextPrimary);
    setSecondaryMuscles((prev) => prev.filter((m) => m !== nextPrimary));
  };

  const toggleSecondary = (slug: MuscleSlug) => {
    if (slug === primaryMuscle) return;
    setSecondaryMuscles((prev) =>
      prev.includes(slug) ? prev.filter((m) => m !== slug) : [...prev, slug],
    );
  };

  const handlePhotoPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoError(null);
    setCompressingPhoto(true);
    try {
      const compressed = await compressExercisePhoto(file);
      setPhotoDataUrl(compressed);
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Could not process photo.');
    } finally {
      setCompressingPhoto(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;

    setSaving(true);
    try {
      const now = Date.now();
      let slug = initialExercise?.id;
      if (!slug) {
        const baseSlug = `custom-${trimmed
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || generateId('ex')}`;
        const existing = await db.customExercises.get(baseSlug);
        slug = existing ? `${baseSlug}-${generateId().slice(0, 6)}` : baseSlug;
      }

      const parsedPctRaw = Number(bwPctInput);
      const clampedPct = Number.isFinite(parsedPctRaw)
        ? Math.max(0, Math.min(100, Math.round(parsedPctRaw))) / 100
        : assisted
          ? 0.95
          : 0.65;

      let bodyweightMode: BodyweightMode = 'none';
      let bodyweightLoadPct = 0;
      if (showBodyweightPct) {
        bodyweightLoadPct = clampedPct;
        bodyweightMode =
          clampedPct <= 0 ? 'none' : assisted ? 'assisted' : 'bodyweight';
      }

      const instructions = instructionsText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);

      const record: CustomExercise = {
        ...(initialExercise ?? {}),
        id: slug,
        name: trimmed,
        aliases: initialExercise?.aliases ?? [],
        instructions,
        primaryMuscle,
        secondaryMuscles: secondaryMuscles.filter((m) => m !== primaryMuscle),
        equipment,
        hold,
        assisted,
        eachSideDefault: eachSide,
        bodyweightLoadPct,
        bodyweightMode,
        photoDataUrl,
        isCustom: true,
        createdAt: initialExercise?.createdAt ?? now,
        updatedAt: now,
      };

      await db.customExercises.put(record);
      triggerHaptic(10);
      onSaved(record);
    } finally {
      setSaving(false);
    }
  };

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label={isEdit ? 'Edit Custom Exercise' : 'Create Custom Exercise'}
      initial={isTestEnvironment() ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={isTestEnvironment() ? undefined : { opacity: 0 }}
      transition={{ duration: DURATION_EXIT, ease: EASE_EXPRESSIVE }}
      className="modal-viewport-overlay fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[var(--surface-scrim)]"
      onClick={onClose}
    >
      <motion.div
        ref={dialogRef}
        tabIndex={-1}
        initial={isTestEnvironment() ? false : { opacity: 0, y: 28, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={isTestEnvironment() ? undefined : { opacity: 0, y: 18, scale: 0.97 }}
        transition={SPRING_SHEET}
        className="surface-elevated-sheet modal-viewport-sheet w-full sm:max-w-lg max-h-[90dvh] rounded-t-2xl sm:rounded-xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 pt-4 pb-3 border-b border-border flex items-center justify-between gap-2 shrink-0">
          <div>
            <h2 className="text-base font-bold text-foreground">
              {isEdit ? 'Edit Custom Exercise' : 'Create Custom Exercise'}
            </h2>
            <p className="text-xs text-muted-foreground">
              Define muscles, equipment, and optional photo or cues for your custom lift.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close custom exercise modal"
            onClick={onClose}
            className="touch-target w-9 h-9 rounded-lg liquid-pill-glass inline-flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Optional Photo Upload / Camera */}
          <div className="rounded-xl border border-border bg-surface-sub p-3.5 flex items-center gap-3.5">
            {photoDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={photoDataUrl}
                alt="Exercise preview"
                className="w-16 h-16 rounded-xl object-cover border border-border shrink-0"
              />
            ) : (
              <div className="w-16 h-16 rounded-xl bg-surface-elevated border border-border flex items-center justify-center text-muted-foreground shrink-0">
                <ImagePlus className="w-6 h-6" aria-hidden="true" />
              </div>
            )}
            <div className="min-w-0 flex-1 space-y-1.5">
              <p className="text-xs font-semibold text-foreground">Exercise Photo (Optional)</p>
              <p className="text-[11px] text-muted-foreground">
                Upload an image or snap a photo of a machine or setup. Stored compressed offline.
              </p>
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  ref={uploadRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => void handlePhotoPick(e)}
                />
                <input
                  ref={cameraRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => void handlePhotoPick(e)}
                />
                <button
                  type="button"
                  disabled={compressingPhoto}
                  onClick={() => uploadRef.current?.click()}
                  className="touch-target h-8 px-2.5 rounded-lg liquid-pill-glass text-xs font-medium text-foreground inline-flex items-center gap-1"
                >
                  <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{compressingPhoto ? 'Compressing...' : 'Upload'}</span>
                </button>
                <button
                  type="button"
                  disabled={compressingPhoto}
                  onClick={() => cameraRef.current?.click()}
                  className="touch-target h-8 px-2.5 rounded-lg liquid-pill-glass text-xs font-medium text-foreground inline-flex items-center gap-1"
                >
                  <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Take Photo</span>
                </button>
                {photoDataUrl ? (
                  <button
                    type="button"
                    aria-label="Remove photo"
                    onClick={() => {
                      setPhotoDataUrl(null);
                      setPhotoError(null);
                    }}
                    className="touch-target h-8 px-2 rounded-lg liquid-pill-glass text-xs font-medium text-coral inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
              {photoError ? (
                <p role="alert" className="text-[11px] font-medium text-coral">
                  {photoError}
                </p>
              ) : null}
            </div>
          </div>

          {/* Exercise Name */}
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-foreground">Exercise Name</span>
            <input
              type="text"
              required
              aria-label="Exercise Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Chest-Supported T-Bar Row"
              className="liquid-input-well w-full px-3.5 py-2.5 rounded-lg text-sm text-foreground"
            />
          </label>

          {/* Primary Muscle + Equipment */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-foreground">Primary Muscle</span>
              <select
                aria-label="Primary Muscle"
                value={primaryMuscle}
                onChange={(e) => handlePrimaryChange(e.target.value as MuscleSlug)}
                className="liquid-input-well w-full px-3 py-2 rounded-lg text-xs text-foreground"
              >
                {MUSCLES_21.map((m) => (
                  <option key={m} value={m}>
                    {MUSCLE_METADATA[m].label}
                  </option>
                ))}
              </select>
              <span className="block text-[11px] text-muted-foreground">
                Gets 1.0× volume credit on your muscle map.
              </span>
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-semibold text-foreground">Equipment</span>
              <select
                aria-label="Equipment"
                value={equipment}
                onChange={(e) => handleEquipmentChange(e.target.value as EquipmentKind)}
                className="liquid-input-well w-full px-3 py-2 rounded-lg text-xs text-foreground"
              >
                {EQUIPMENT_OPTIONS.map((eq) => (
                  <option key={eq} value={eq}>
                    {formatEquipment(eq)}
                  </option>
                ))}
              </select>
              <span className="block text-[11px] text-muted-foreground">
                Used for gym profile filtering and load tracking.
              </span>
            </label>
          </div>

          {/* Secondary Muscles */}
          <div className="space-y-1.5">
            <div>
              <p className="text-xs font-semibold text-foreground">Secondary Muscles (Optional)</p>
              <p className="text-[11px] text-muted-foreground">
                Helper muscles get 0.5× volume credit per working set.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {MUSCLES_21.filter((m) => m !== primaryMuscle).map((slug) => {
                const active = secondaryMuscles.includes(slug);
                return (
                  <button
                    key={slug}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleSecondary(slug)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors ${
                      active
                        ? 'bg-cobalt/15 border-cobalt/40 text-cobalt font-semibold'
                        : 'bg-surface-sub border-border text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {MUSCLE_METADATA[slug].label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Movement Options */}
          <div className="rounded-xl border border-border bg-surface-sub p-3.5 space-y-3">
            <p className="text-xs font-semibold text-foreground">Tracking Options</p>

            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-medium text-foreground">Timed Hold / Isometric</p>
                <p className="text-[11px] text-muted-foreground">Log seconds held instead of reps (e.g. Planks, Hangs).</p>
              </div>
              <GlassSwitch ariaLabel="Timed Hold" checked={hold} onChange={() => setHold((v) => !v)} />
            </div>

            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-medium text-foreground">Assisted / Counterweight</p>
                <p className="text-[11px] text-muted-foreground">Subtracts machine or band assistance from your bodyweight.</p>
              </div>
              <GlassSwitch ariaLabel="Assisted" checked={assisted} onChange={handleToggleAssisted} />
            </div>

            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-medium text-foreground">Unilateral (Left &amp; Right)</p>
                <p className="text-[11px] text-muted-foreground">Track L and R sides separately inside each set.</p>
              </div>
              <GlassSwitch ariaLabel="Unilateral" checked={eachSide} onChange={() => setEachSide((v) => !v)} />
            </div>

            {showBodyweightPct ? (
              <label className="block pt-2 border-t border-border space-y-1">
                <span className="text-xs font-medium text-foreground">Bodyweight Load %</span>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={100}
                    aria-label="Bodyweight Load %"
                    value={bwPctInput}
                    onChange={(e) => {
                      setBwPctInput(e.target.value);
                      setBwPctTouched(true);
                    }}
                    className="liquid-input-well w-24 px-3 py-1.5 rounded-lg text-xs font-mono tabular-nums text-foreground"
                  />
                  <span className="text-[11px] text-muted-foreground">
                    % of bodyweight moved (0% disables BW load math).
                  </span>
                </div>
              </label>
            ) : null}
          </div>

          {/* Form Cues / Instructions */}
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-foreground">Form Cues / Notes (Optional)</span>
            <textarea
              rows={3}
              aria-label="Form Cues"
              value={instructionsText}
              onChange={(e) => setInstructionsText(e.target.value)}
              placeholder="One cue per line (e.g. Drive elbows back, pause 1s at peak)"
              className="liquid-input-well w-full px-3 py-2 rounded-lg text-xs text-foreground resize-none"
            />
          </label>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="touch-target h-10 px-4 rounded-lg liquid-pill-glass text-xs font-medium text-foreground"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || compressingPhoto || !name.trim()}
              className="touch-target h-10 px-5 rounded-lg liquid-pill-primary text-xs font-semibold disabled:opacity-40"
            >
              {saving ? 'Saving...' : isEdit ? 'Save Changes' : 'Save Exercise'}
            </button>
          </div>
        </form>
      </motion.div>
    </motion.div>
  );
}
