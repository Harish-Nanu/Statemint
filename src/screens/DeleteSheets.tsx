import { Sheet } from '../ui/Sheet';
import { Icon } from '../ui/Icon';

interface BlockedProps {
  name: string;
  what: 'account' | 'category';
  records: number;
  archived: boolean;
  onArchive: () => void;
  onClose: () => void;
}

/** Shown when deleting something that has records: it can only be archived. */
export function DeleteBlockedSheet({
  name,
  what,
  records,
  archived,
  onArchive,
  onClose,
}: BlockedProps) {
  const plural = records === 1 ? 'record' : 'records';
  return (
    <Sheet title={`Can't delete ${name}`} onClose={onClose}>
      <p class="sheet__text">
        This {what} has {records} {plural}. {what === 'account' ? 'An account' : 'A category'} with
        records can't be deleted, so your history and balances stay correct.
        {archived ? ' It is already archived.' : ' Archive it instead:'}
      </p>
      {!archived && (
        <ul class="checklist">
          <li>
            <Icon name="check" size={18} color="var(--accent)" strokeWidth={2.2} />
            Hidden from your {what === 'account' ? 'accounts' : 'categories'} list (shown under
            Archived)
          </li>
          {what === 'account' && (
            <li>
              <Icon name="check" size={18} color="var(--accent)" strokeWidth={2.2} />
              Not counted in net worth until you unarchive it
            </li>
          )}
          <li>
            <Icon name="check" size={18} color="var(--accent)" strokeWidth={2.2} />
            Its {records} {plural} are kept
          </li>
        </ul>
      )}
      <div class="sheet__actions">
        {!archived && (
          <button type="button" class="btn btn--primary" onClick={onArchive}>
            Archive {what}
          </button>
        )}
        <button type="button" class="btn btn--outline" onClick={onClose}>
          {archived ? 'Close' : 'Cancel'}
        </button>
      </div>
    </Sheet>
  );
}

interface ConfirmProps {
  name: string;
  what: 'account' | 'category';
  extra?: string;
  onDelete: () => void;
  onClose: () => void;
}

/** Shown when deleting something with no records: asks before deleting for good. */
export function ConfirmDeleteSheet({ name, what, extra, onDelete, onClose }: ConfirmProps) {
  return (
    <Sheet title={`Delete ${name}?`} onClose={onClose}>
      <p class="sheet__text">
        This {what} has no records. It will be removed permanently; this can't be undone.
        {extra ? ` ${extra}` : ''}
      </p>
      <div class="sheet__actions">
        <button type="button" class="btn btn--danger-solid" onClick={onDelete}>
          Delete {what}
        </button>
        <button type="button" class="btn btn--outline" onClick={onClose}>
          Cancel
        </button>
      </div>
    </Sheet>
  );
}
