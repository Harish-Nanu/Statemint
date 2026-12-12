import { useState } from 'preact/hooks';
import { db } from '../db/database';
import { listCategories, reorderCategories, setCategoryInGrid } from '../db/categories';
import { canMoveToGrid, categoryGrid, GRID_ALL_DIRECT, GRID_WITH_MORE } from '../domain/grid';
import type { Category, CategoryKind } from '../domain/types';
import { navigate } from '../state/router';
import { useLiveQuery } from '../state/live';
import { Icon } from '../ui/Icon';
import { ReorderList } from '../ui/ReorderList';
import { TitleRow } from './common';

/** A category row with a button that moves it in or out of the record form's grid (plan M3-27). */
function GridRow({
  category,
  selected,
  inGrid,
  canMove,
}: {
  category: Category;
  selected: boolean;
  inGrid: boolean;
  canMove: boolean;
}) {
  return (
    <div class={`row row--split${selected ? ' row--selected' : ''}`}>
      <a href={`#/settings/categories/${category.id}`} class="row__link">
        <Icon name={category.icon} color={category.color} />
        <span class="row__name">{category.name}</span>
      </a>
      <button
        type="button"
        class="btn btn--outline btn--tiny"
        disabled={!canMove}
        title={canMove ? undefined : 'The grid is full: move one To More first'}
        aria-label={`${inGrid ? 'Move to More' : 'Move to the grid'}: ${category.name}`}
        onClick={() => void setCategoryInGrid(db, category.id, !inGrid)}
      >
        {inGrid ? 'To More' : 'To grid'}
      </button>
    </div>
  );
}

function CategoryRow({ category, selected }: { category: Category; selected: boolean }) {
  return (
    <a
      href={`#/settings/categories/${category.id}`}
      class={`row${selected ? ' row--selected' : ''}${category.archived ? ' row--archived' : ''}`}
    >
      <Icon name={category.icon} color={category.archived ? 'var(--muted)' : category.color} />
      <span class="row__name">{category.name}</span>
      <Icon name="chevronRight" size={16} color="var(--faint)" />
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
  const grid = categoryGrid(list);

  const finishReorder = async () => {
    if (reorder)
      await reorderCategories(
        db,
        [...reorder, ...archived].map((c) => c.id),
      );
    setReorder(null);
  };

  // Switching Expense/Income while reordering keeps the order made so far.
  const switchKind = async (k: CategoryKind) => {
    if (k === kind) return;
    if (reorder) {
      await finishReorder();
      setReorder(active(k));
    }
    onKind(k);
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
            onClick={() => void switchKind(k)}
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
        <>
          <p class="caption caption--spaced">
            The record form shows up to {GRID_ALL_DIRECT} categories directly, or {GRID_WITH_MORE}{' '}
            and a More tile once any are under More.
          </p>
          <div class="group-head">
            <span class="eyebrow">In the grid</span>
            <span class="caption">
              {grid.tiles.length} of {grid.more.length > 0 ? GRID_WITH_MORE : GRID_ALL_DIRECT}
            </span>
          </div>
          {grid.tiles.map((c) => (
            <GridRow
              key={c.id}
              category={c}
              selected={wide && c.id === selectedId}
              inGrid
              canMove
            />
          ))}
          <div class="group-head">
            <span class="eyebrow">Under More</span>
            <span class="caption">{grid.more.length}</span>
          </div>
          {grid.more.length === 0 && (
            <p class="caption group-empty">None. Use "To More" to move one here.</p>
          )}
          {grid.more.length > 0 && !grid.more.some((c) => canMoveToGrid(list, c.id)) && (
            <p class="caption caption--spaced">
              The grid is full. Move one "To More" to free a place, then any of these can take it.
            </p>
          )}
          {grid.more.map((c) => (
            <GridRow
              key={c.id}
              category={c}
              selected={wide && c.id === selectedId}
              inGrid={false}
              canMove={canMoveToGrid(list, c.id)}
            />
          ))}
        </>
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
