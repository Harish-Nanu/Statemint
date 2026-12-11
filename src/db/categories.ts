import type { Category, CategoryKind } from '../domain/types';
import { nowUtc } from '../domain/time';
import type { StatemintDB } from './database';
import { RuleError, invalid, notFound } from './errors';
import { newId } from './ids';

export interface CategoryInput {
  kind: CategoryKind;
  name: string;
  icon: string;
  color: string;
}

function checkCategoryInput(input: Partial<CategoryInput>): void {
  if (input.name !== undefined && input.name.trim() === '') throw invalid('Category name is empty');
  if (input.kind !== undefined && input.kind !== 'income' && input.kind !== 'expense') {
    throw invalid(`Unknown category kind: ${String(input.kind)}`);
  }
}

export async function listCategories(
  db: StatemintDB,
  { kind, includeArchived = false }: { kind?: CategoryKind; includeArchived?: boolean } = {},
): Promise<Category[]> {
  const all = kind
    ? await db.categories.where('kind').equals(kind).toArray()
    : await db.categories.toArray();
  return all.filter((c) => includeArchived || !c.archived).sort((a, b) => a.order - b.order);
}

export async function createCategory(db: StatemintDB, input: CategoryInput): Promise<Category> {
  checkCategoryInput(input);
  return db.transaction('rw', db.categories, async () => {
    const sameKind = await db.categories.where('kind').equals(input.kind).toArray();
    const category: Category = {
      id: newId(),
      kind: input.kind,
      name: input.name.trim(),
      icon: input.icon,
      color: input.color,
      order: sameKind.reduce((max, c) => Math.max(max, c.order), -1) + 1,
      archived: false,
      // In the grid if there is room; the grid rule puts it under More otherwise (plan M3-25).
      inGrid: true,
      updatedAt: nowUtc(),
    };
    await db.categories.add(category);
    return category;
  });
}

async function categoryHasRecords(db: StatemintDB, id: string): Promise<boolean> {
  return (await db.records.where('categoryId').equals(id).count()) > 0;
}

/**
 * Edits a category. Its kind (income/expense) cannot change once records or
 * budgets use it, since they would no longer match.
 */
export async function updateCategory(
  db: StatemintDB,
  id: string,
  changes: Partial<CategoryInput> & { order?: number },
): Promise<Category> {
  checkCategoryInput(changes);
  return db.transaction('rw', db.categories, db.records, db.budgets, async () => {
    const category = await db.categories.get(id);
    if (!category) throw notFound('Category', id);
    if (changes.kind !== undefined && changes.kind !== category.kind) {
      const budgets = await db.budgets.where('categoryId').equals(id).count();
      if (budgets > 0 || (await categoryHasRecords(db, id))) {
        throw new RuleError('CATEGORY_IN_USE', 'Records or budgets use this category');
      }
    }
    const updated: Category = {
      ...category,
      ...changes,
      name: changes.name?.trim() ?? category.name,
      updatedAt: nowUtc(),
    };
    await db.categories.put(updated);
    return updated;
  });
}

export async function setCategoryArchived(
  db: StatemintDB,
  id: string,
  archived: boolean,
): Promise<void> {
  const changed = await db.categories.update(id, { archived, updatedAt: nowUtc() });
  if (!changed) throw notFound('Category', id);
}

/** Shows a category in the record form's grid, or moves it under More. */
export async function setCategoryInGrid(
  db: StatemintDB,
  id: string,
  inGrid: boolean,
): Promise<void> {
  const changed = await db.categories.update(id, { inGrid, updatedAt: nowUtc() });
  if (!changed) throw notFound('Category', id);
}

/**
 * Deletes a category that has no records, together with its budgets.
 * A category with records can only be archived.
 */
export async function deleteCategory(db: StatemintDB, id: string): Promise<void> {
  await db.transaction('rw', db.categories, db.records, db.budgets, async () => {
    if (!(await db.categories.get(id))) throw notFound('Category', id);
    if (await categoryHasRecords(db, id)) {
      throw new RuleError('CATEGORY_HAS_RECORDS', 'This category has records; archive it instead');
    }
    await db.budgets.where('categoryId').equals(id).delete();
    await db.categories.delete(id);
  });
}

/** How many records and budgets use a category. */
export async function categoryUsage(
  db: StatemintDB,
  id: string,
): Promise<{ records: number; budgets: number }> {
  const [records, budgets] = await Promise.all([
    db.records.where('categoryId').equals(id).count(),
    db.budgets.where('categoryId').equals(id).count(),
  ]);
  return { records, budgets };
}

/** Saves the user's order: each id gets its position in `ids` as its order. */
export async function reorderCategories(db: StatemintDB, ids: readonly string[]): Promise<void> {
  const updatedAt = nowUtc();
  await db.transaction('rw', db.categories, async () => {
    for (const [order, id] of ids.entries()) {
      const category = await db.categories.get(id);
      if (category && category.order !== order)
        await db.categories.update(id, { order, updatedAt });
    }
  });
}
