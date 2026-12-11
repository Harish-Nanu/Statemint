import { useState } from 'preact/hooks';
import { db } from '../db/database';
import { listCategories, reorderCategories } from '../db/categories';
import type { Category, CategoryKind } from '../domain/types';
import { navigate } from '../state/router';
import { useLiveQuery } from '../state/live';
import { Icon } from '../ui/Icon';
import { ReorderList } from '../ui/ReorderList';
import { TitleRow } from './common';

function CategoryRow({ category, selected }: { category: Category; selected: boolean }) {
  return (
    <a
      href={`#/settings/categories/${category.id}`}
      class={`row${selected ? ' row--selected' : ''}${category.archived ? ' row--archived' : ''}`}
    >
      <Icon name={category.icon} color={category.archived ? 'var(--muted)' : category.color} />
      <span class="row__name">{category.name}</span>
      <Icon name="chevronRight" size={16} color="#A1A1AA" />
    </a>
  );
}

interface Props {
  kind: CategoryKind;
  onKind: (kind: CategoryKind) => void;
  selectedId: string | undefined;
  wide: boolean;
}

export function CategoriesScreen({ kind, onKind, selectedId, wide }: Props) {
  const all = useLiveQuery(() => listCategories(db, { includeArchived: true }), []);
  const [showArchived, setShowArchived] = useState(false);
  const [reorder, setReorder] = useState<Category[] | null>(null);

  if (!all) return <div class="page" />;
  const active = (k: CategoryKind) => all.filter((c) => c.kind === k && !c.archived);
  const list = active(kind);
  const archived = all.filter((c) => c.kind === kind && c.archived);

  const finishReorder = async () => {
    if (reorder)
      await reorderCategories(
        db,
        [...reorder, ...archived].map((c) => c.id),
      );
    setReorder(null);
  };

  return (
    <div class="page">
      <a href="#/settings" class="back-link">
        <Icon name="chevronLeft" size={20} />
        Settings
      </a>
      <TitleRow
        title="Categories"
        action={
          reorder ? (
            <button type="button" class="btn btn--primary btn--small" onClick={finishReorder}>
              Done
            </button>
          ) : (
            list.length > 1 && (
              <button
                type="button"
                class="icon-btn"
                aria-label="Reorder categories"
                onClick={() => setReorder(list)}
              >
                <Icon name="reorder" size={22} />
              </button>
            )
          )
        }
      />
      <div class="tabs" role="tablist" aria-label="Category kind">
        {(['expense', 'income'] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={k === kind}
            class={`tab${k === kind ? ' tab--on' : ''}`}
            disabled={reorder !== null}
            onClick={() => onKind(k)}
          >
            {k === 'expense' ? 'Expense' : 'Income'}{' '}
            <span class="tab__count">{active(k).length}</span>
          </button>
        ))}
      </div>

      {reorder ? (
        <ReorderList
          items={reorder}
          label={(c) => c.name}
          render={(c) => (
            <>
              <Icon name={c.icon} color={c.color} />
              <span class="row__name">{c.name}</span>
            </>
          )}
          onChange={setReorder}
        />
      ) : (
        list.map((c) => (
          <CategoryRow key={c.id} category={c} selected={wide && c.id === selectedId} />
        ))
      )}

      {!reorder && (
        <>
          <button
            type="button"
            class="archived-toggle"
            aria-expanded={showArchived}
            disabled={archived.length === 0}
            onClick={() => setShowArchived(!showArchived)}
          >
            <Icon name="archive" size={18} />
            <span class="archived-toggle__label">Archived ({archived.length})</span>
            {archived.length > 0 && <span class="caption">{showArchived ? 'Hide' : 'Show'}</span>}
          </button>
          {showArchived &&
            archived.map((c) => (
              <CategoryRow key={c.id} category={c} selected={wide && c.id === selectedId} />
            ))}
          <button
            type="button"
            class={wide ? 'btn btn--primary add-inline' : 'fab'}
            onClick={() => navigate(`/settings/categories/new-${kind}`)}
          >
            <Icon name="plus" size={20} strokeWidth={2.2} />
            Add category
          </button>
        </>
      )}
    </div>
  );
}
