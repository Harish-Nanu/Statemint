import { useEffect, useState } from 'preact/hooks';
import { db } from '../db/database';
import {
  categoryUsage,
  createCategory,
  deleteCategory,
  setCategoryArchived,
  updateCategory,
} from '../db/categories';
import type { Category, CategoryKind } from '../domain/types';
import { navigate } from '../state/router';
import { useLiveQuery } from '../state/live';
import { Icon } from '../ui/Icon';
import { CATEGORY_ICONS, PALETTE } from '../ui/icons';
import { ColorPicker, IconPicker, Segmented } from '../ui/Pickers';
import { FormHeader } from './common';
import { ConfirmDeleteSheet, DeleteBlockedSheet } from './DeleteSheets';

type Dialog = { kind: 'blocked'; records: number } | { kind: 'confirm'; budgets: number } | null;

interface FormState {
  kind: CategoryKind;
  name: string;
  icon: string;
  color: string;
}

function fromCategory(c: Category): FormState {
  return { kind: c.kind, name: c.name, icon: c.icon, color: c.color };
}

/**
 * Add (id "new-expense" / "new-income") or edit a category. With `onDone` it runs
 * inside the record form: it returns there, passing the new category's id (plan M3-25).
 */
export function CategoryForm({ id, onDone }: { id: string; onDone?: (savedId?: string) => void }) {
  const newKind: CategoryKind | null =
    id === 'new-expense' ? 'expense' : id === 'new-income' ? 'income' : null;
  const isNew = newKind !== null;
  const data = useLiveQuery(async () => {
    if (isNew) return null;
    const category = await db.categories.get(id);
    return category ? { category, usage: await categoryUsage(db, id) } : null;
  }, [id]);
  const blank: FormState = {
    kind: newKind ?? 'expense',
    name: '',
    icon: 'dots',
    color: PALETTE[0].hex,
  };
  const [form, setForm] = useState<FormState>(blank);
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);

  useEffect(() => {
    setError(null);
    setDialog(null);
    if (isNew) setForm(blank);
  }, [id]);
  useEffect(() => {
    if (data) setForm(fromCategory(data.category));
  }, [data?.category.id]);

  const back = () => (onDone ? onDone() : navigate('/settings/categories'));
  const set = (changes: Partial<FormState>) => setForm({ ...form, ...changes });

  if (!isNew && data === null) {
    return (
      <div class="page">
        <p class="note-italic">This category no longer exists.</p>
        <button type="button" class="btn btn--outline" onClick={back}>
          Back to categories
        </button>
      </div>
    );
  }
  if (!isNew && !data) return <div class="page" />;

  const category = data?.category;
  const inUse = data ? data.usage.records + data.usage.budgets > 0 : false;

  const save = async (e: Event) => {
    e.preventDefault();
    const name = form.name.trim();
    if (!name) return setError('Give the category a name.');
    if (isNew) {
      const created = await createCategory(db, { ...form, name });
      if (onDone) return onDone(created.id);
    } else
      await updateCategory(db, id, {
        name,
        icon: form.icon,
        color: form.color,
        ...(inUse ? {} : { kind: form.kind }),
      });
    back();
  };

  const askDelete = async () => {
    const usage = await categoryUsage(db, id);
    setDialog(
      usage.records > 0
        ? { kind: 'blocked', records: usage.records }
        : { kind: 'confirm', budgets: usage.budgets },
    );
  };

  return (
    <form class="form" onSubmit={save} noValidate>
      <FormHeader title={isNew ? 'Add category' : 'Edit category'} onBack={back} />
      <div class="form__body">
        {error && (
          <p class="error" role="alert">
            {error}
          </p>
        )}
        <div class="preview-row">
          <Icon name={form.icon} size={22} color={form.color} />
          <span class="row__name">{form.name.trim() || 'New category'}</span>
          <span class="note-italic">
            {form.kind === 'expense' ? 'Expense' : 'Income'} · preview
          </span>
        </div>
        {!onDone && (
          <div class="field">
            <span class="field__label">Kind</span>
            <Segmented<CategoryKind>
              label="Kind"
              options={[
                { value: 'expense', label: 'Expense' },
                { value: 'income', label: 'Income' },
              ]}
              value={form.kind}
              disabled={inUse}
              onChange={(kind) => set({ kind })}
            />
            <p class="caption">
              {inUse
                ? 'Records or budgets use this category, so its kind is fixed.'
                : "Can't be changed once records or budgets use the category."}
            </p>
          </div>
        )}
        <div class="field">
          <label class="field__label" for="cat-name">
            Name
          </label>
          <input
            id="cat-name"
            class="input-line"
            value={form.name}
            autoComplete="off"
            placeholder="e.g. Pets"
            onInput={(e) => set({ name: e.currentTarget.value })}
          />
        </div>
        <IconPicker
          icons={Object.keys(CATEGORY_ICONS)}
          value={form.icon}
          color={form.color}
          columns={7}
          onChange={(icon) => set({ icon })}
        />
        <ColorPicker value={form.color} onChange={(color) => set({ color })} />

        {category && (
          <div class="form__actions">
            <button
              type="button"
              class="btn btn--outline"
              onClick={async () => {
                await setCategoryArchived(db, id, !category.archived);
                back();
              }}
            >
              <Icon name="archive" size={18} />
              {category.archived ? 'Unarchive' : 'Archive'}
            </button>
            <button type="button" class="btn btn--danger" onClick={askDelete}>
              <Icon name="trash" size={18} />
              Delete
            </button>
          </div>
        )}
      </div>

      {category && dialog?.kind === 'blocked' && (
        <DeleteBlockedSheet
          name={category.name}
          what="category"
          records={dialog.records}
          archived={category.archived}
          onArchive={async () => {
            await setCategoryArchived(db, id, true);
            back();
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {category && dialog?.kind === 'confirm' && (
        <ConfirmDeleteSheet
          name={category.name}
          what="category"
          {...(dialog.budgets > 0
            ? {
                extra: `Its ${dialog.budgets} ${dialog.budgets === 1 ? 'budget is' : 'budgets are'} deleted too.`,
              }
            : {})}
          onDelete={async () => {
            await deleteCategory(db, id);
            back();
          }}
          onClose={() => setDialog(null)}
        />
      )}
    </form>
  );
}
