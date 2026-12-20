'use client';

import React, { useId, useState } from 'react';
import { AnimatePresence, Reorder, motion, useDragControls } from 'motion/react';
import { ArrowDown, ArrowUp, GripVertical, X } from 'lucide-react';
import { ExerciseArt } from '@/components/exercises/exercise-art';
import { useDialogA11y } from '@/lib/a11y/use-dialog-a11y';
import {
  OVERLAY_BACKDROP_VARIANTS,
  SHEET_PANEL_VARIANTS,
  SPRING_SNAPPY,
  isTestEnvironment,
  usePrefersReducedMotion,
} from '@/lib/motion';

export interface ReorderExerciseItem {
  id: string;
  name: string;
  artSlug?: string;
  photoDataUrl?: string;
  subtitle?: string;
  supersetGroupId?: string | null;
}

export interface ExerciseReorderSheetProps {
  open: boolean;
  title?: string;
  items: ReorderExerciseItem[];
  zIndexClass?: string;
  onSave: (orderedIds: string[]) => void;
  onClose: () => void;
}

const SUPERSET_ACCENT_BARS = [
  'bg-cobalt',
  'bg-violet',
  'bg-emerald',
  'bg-amber',
] as const;

function supersetAccentBarClass(groupId: string | null | undefined): string | null {
  if (!groupId) return null;
  let hash = 0;
  for (let i = 0; i < groupId.length; i++) {
    hash = (hash * 31 + groupId.charCodeAt(i)) >>> 0;
  }
  return SUPERSET_ACCENT_BARS[hash % SUPERSET_ACCENT_BARS.length];
}

interface ReorderExerciseRowProps {
  item: ReorderExerciseItem;
  isFirst: boolean;
  isLast: boolean;
  skipMotion: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
}

function ReorderExerciseRow({
  item,
  isFirst,
  isLast,
  skipMotion,
  onMoveUp,
  onMoveDown,
}: ReorderExerciseRowProps): React.ReactElement {
  const controls = useDragControls();
  const supersetBar = supersetAccentBarClass(item.supersetGroupId);

  return (
    <Reorder.Item
      value={item}
      dragListener={false}
      dragControls={controls}
      layout="position"
      transition={skipMotion ? { duration: 0 } : SPRING_SNAPPY}
      data-testid={`reorder-exercise-row-${item.id}`}
      className="relative flex items-center gap-2.5 px-2.5 py-2 rounded-xl border border-border bg-surface-sub select-none list-none"
    >
      {supersetBar ? (
        <span
          aria-hidden="true"
          data-superset-bar={item.supersetGroupId ?? undefined}
          className={`absolute left-0 top-2 bottom-2 w-[3px] rounded-r ${supersetBar}`}
        />
      ) : null}

      <div
        data-testid={`drag-handle-${item.id}`}
        aria-hidden="true"
        style={{ touchAction: 'none' }}
        onPointerDown={(e) => {
          e.preventDefault();
          controls.start(e);
        }}
        className="touch-target w-8 h-8 rounded-lg inline-flex items-center justify-center text-muted-foreground hover:text-foreground cursor-grab active:cursor-grabbing shrink-0"
      >
        <GripVertical className="w-4 h-4" aria-hidden="true" />
      </div>

      <ExerciseArt
        slug={item.artSlug}
        photoDataUrl={item.photoDataUrl}
        size={32}
        animate={false}
      />

      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-foreground truncate">{item.name}</p>
        {item.subtitle ? (
          <p className="text-[11px] text-muted-foreground truncate">{item.subtitle}</p>
        ) : null}
      </div>

      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          disabled={isFirst}
          aria-label={`Move ${item.name} up`}
          onClick={onMoveUp}
          className="touch-target w-8 h-8 rounded-lg liquid-pill-glass inline-flex items-center justify-center text-foreground disabled:opacity-35 disabled:cursor-not-allowed"
        >
          <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          disabled={isLast}
          aria-label={`Move ${item.name} down`}
          onClick={onMoveDown}
          className="touch-target w-8 h-8 rounded-lg liquid-pill-glass inline-flex items-center justify-center text-foreground disabled:opacity-35 disabled:cursor-not-allowed"
        >
          <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>
    </Reorder.Item>
  );
}

function ExerciseReorderSheetContent({
  openGen,
  title = 'Reorder Exercises',
  items,
  zIndexClass = 'z-50',
  onSave,
  onClose,
}: Omit<ExerciseReorderSheetProps, 'open'> & { openGen: number }): React.ReactElement {
  const titleId = useId();
  const dialogRef = useDialogA11y(true, onClose);
  const reducedMotion = usePrefersReducedMotion();
  const skipMotion = isTestEnvironment() || reducedMotion;
  const [syncedGen, setSyncedGen] = useState(openGen);
  const [draftItems, setDraftItems] = useState<ReorderExerciseItem[]>(() => items);

  if (openGen !== syncedGen) {
    setSyncedGen(openGen);
    setDraftItems(items);
  }

  const moveItem = (index: number, delta: -1 | 1) => {
    setDraftItems((prev) => {
      const targetIndex = index + delta;
      if (targetIndex < 0 || targetIndex >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(targetIndex, 0, moved);
      return next;
    });
  };

  const handleSave = () => {
    onSave(draftItems.map((item) => item.id));
    onClose();
  };

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      variants={OVERLAY_BACKDROP_VARIANTS}
      initial={skipMotion ? false : 'hidden'}
      animate="visible"
      exit={skipMotion ? undefined : 'hidden'}
      className={`modal-viewport-overlay fixed inset-0 ${zIndexClass} flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[var(--surface-scrim)]`}
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
    >
      <motion.div
        ref={dialogRef}
        tabIndex={-1}
        variants={SHEET_PANEL_VARIANTS}
        initial={skipMotion ? false : 'hidden'}
        animate="visible"
        exit={skipMotion ? undefined : 'hidden'}
        className="surface-elevated-sheet modal-viewport-sheet overscroll-contain w-full sm:max-w-md max-h-[85dvh] rounded-t-2xl sm:rounded-xl p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-5 flex flex-col gap-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 id={titleId} className="text-base font-bold text-foreground truncate">
              {title}
            </h2>
            <p className="text-xs text-muted-foreground">
              Drag handles or tap arrows to reorder
            </p>
          </div>
          <button
            type="button"
            aria-label="Close reorder sheet"
            onClick={onClose}
            className="touch-target w-9 h-9 rounded-lg liquid-pill-glass inline-flex items-center justify-center text-foreground shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <Reorder.Group
          axis="y"
          layoutScroll
          values={draftItems}
          onReorder={setDraftItems}
          className="space-y-1.5 overflow-y-auto overscroll-contain flex-1 min-h-0 m-0 p-0"
        >
          {draftItems.map((item, idx) => (
            <ReorderExerciseRow
              key={item.id}
              item={item}
              isFirst={idx === 0}
              isLast={idx === draftItems.length - 1}
              skipMotion={skipMotion}
              onMoveUp={() => moveItem(idx, -1)}
              onMoveDown={() => moveItem(idx, 1)}
            />
          ))}
        </Reorder.Group>

        <div className="border-t border-border pt-3 grid grid-cols-2 gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="touch-target h-10 rounded-lg liquid-pill-glass text-xs font-semibold text-foreground"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="touch-target h-10 rounded-lg liquid-pill-primary text-xs font-semibold"
          >
            Save Order
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

export function ExerciseReorderSheet({
  open,
  title,
  items,
  zIndexClass,
  onSave,
  onClose,
}: ExerciseReorderSheetProps): React.ReactElement {
  const [prevOpen, setPrevOpen] = useState(open);
  const [openGen, setOpenGen] = useState(0);

  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setOpenGen((g) => g + 1);
    }
  }

  return (
    <AnimatePresence>
      {open ? (
        <ExerciseReorderSheetContent
          key="exercise-reorder-sheet"
          openGen={openGen}
          title={title}
          items={items}
          zIndexClass={zIndexClass}
          onSave={onSave}
          onClose={onClose}
        />
      ) : null}
    </AnimatePresence>
  );
}

export default ExerciseReorderSheet;
