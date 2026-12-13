import type { SyncedTable, UtcIso } from '../domain/types';
import { nowUtc } from '../domain/time';
import type { StatemintDB } from './database';

/**
 * Notes that items were deleted, so the next sync deletes them on every other
 * device too (plan N1-17). Call it inside the transaction that deletes them.
 */
export async function noteDeleted(
  db: StatemintDB,
  table: SyncedTable,
  ids: readonly string[],
  version?: UtcIso,
): Promise<void> {
  if (ids.length === 0) return;
  const deletedAt = nowUtc();
  await db.deletions.bulkPut(
    ids.map((id) => (version ? { id, table, deletedAt, version } : { id, table, deletedAt })),
  );
}
