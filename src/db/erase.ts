import type { StatemintDB } from './database';
import { defaultCategories } from './seed';

/**
 * Erases every account, record, budget, category and setting in one transaction,
 * and signs this device out of sync, then puts back the default categories, as on a new install (plan M6-9).
 */
export async function eraseAllData(db: StatemintDB): Promise<void> {
  await db.transaction(
    'rw',
    [db.accounts, db.records, db.budgets, db.categories, db.settings, db.deletions, db.syncState],
    async () => {
      await Promise.all([
        db.accounts.clear(),
        db.records.clear(),
        db.budgets.clear(),
        db.categories.clear(),
        db.settings.clear(),
        db.deletions.clear(),
        db.syncState.clear(),
      ]);
      await db.categories.bulkAdd(defaultCategories());
    },
  );
}
