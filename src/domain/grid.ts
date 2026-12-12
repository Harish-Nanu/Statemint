import type { Category } from './types';

/** The record form's category grid is 4×4: categories, then More (if needed), then New. */
export const GRID_ALL_DIRECT = 15;
export const GRID_WITH_MORE = 14;

export interface CategoryGrid {
  /** Shown directly in the grid, in the user's order. */
  tiles: Category[];
  /** Under the More tile; empty means no More tile. */
  more: Category[];
}

/**
 * Plan M3-23. `active` is one kind's non-archived categories in the user's order.
 * Up to 15 all set "in grid" show directly. Otherwise the first 14 in-grid ones show
 * and everything else goes under More.
 */
export function categoryGrid(active: readonly Category[]): CategoryGrid {
  const inGrid = active.filter((c) => c.inGrid);
  if (inGrid.length === active.length && active.length <= GRID_ALL_DIRECT) {
    return { tiles: [...active], more: [] };
  }
  const tiles = inGrid.slice(0, GRID_WITH_MORE);
  const shown = new Set(tiles.map((c) => c.id));
  return { tiles, more: active.filter((c) => !shown.has(c.id)) };
}

/** Whether `inGrid` of `total` categories can all be shown in the grid. */
function fits(inGrid: number, total: number): boolean {
  return inGrid <= GRID_WITH_MORE || (inGrid === total && total <= GRID_ALL_DIRECT);
}

/**
 * Whether `id` (now under More) can go into the grid without pushing another one out:
 * the grid must have a free place (plan M3-27).
 */
export function canMoveToGrid(active: readonly Category[], id: string): boolean {
  const inGrid = active.filter((c) => c.inGrid || c.id === id).length;
  return fits(inGrid, active.length);
}

/** Whether a new category of this kind goes into the grid, or under More (plan M3-25). */
export function newCategoryInGrid(active: readonly Category[]): boolean {
  return fits(active.filter((c) => c.inGrid).length + 1, active.length + 1);
}

/**
 * The ids whose "in grid" flag must be cleared so that the flag means exactly
 * "shown in the grid": the in-grid ones past the 14th go under More. Without this,
 * a category moved To More is quietly replaced by one that was flagged but did not fit.
 */
export function overflowIds(active: readonly Category[]): string[] {
  const shown = new Set(categoryGrid(active).tiles.map((c) => c.id));
  return active.filter((c) => c.inGrid && !shown.has(c.id)).map((c) => c.id);
}
