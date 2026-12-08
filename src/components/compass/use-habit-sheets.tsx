import { useState } from 'react';

import { HabitSheet } from '@/components/compass/habit-sheet';
import { HabitForm } from '@/components/compass/forms';
import type { CompassModel } from '@/lib/compass/model';

/**
 * The habit detail sheet and the add/edit form for a screen. The open habit is held by id and
 * looked up in the live model, so a check-in made in the sheet shows in it at once.
 */
export function useHabitSheets(model: CompassModel | null) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [form, setForm] = useState<{ editingId: string | null; goalId: string | null } | null>(null);

  const open = model?.habits.find((h) => h.habit.id === openId) ?? null;
  const editing = form?.editingId ? (model?.habits.find((h) => h.habit.id === form.editingId) ?? null) : null;

  const element = model ? (
    <>
      <HabitSheet
        view={open}
        today={model.today}
        onClose={() => setOpenId(null)}
        onEdit={(v) => {
          setOpenId(null);
          setForm({ editingId: v.habit.id, goalId: v.habit.goalId });
        }}
      />
      <HabitForm visible={form != null} goals={model.goals.map((g) => g.goal)} editing={editing} defaultGoalId={form?.goalId} onClose={() => setForm(null)} />
    </>
  ) : null;

  return {
    openHabit: (id: string) => setOpenId(id),
    newHabit: (goalId: string | null = null) => setForm({ editingId: null, goalId }),
    element,
  };
}
