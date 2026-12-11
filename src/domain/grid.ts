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

/** Whether setting `id` to "in grid" would actually show it in the grid (the grid may be full). */
export function canMoveToGrid(active: readonly Category[], id: string): boolean {
  const after = active.map((c) => (c.id === id ? { ...c, inGrid: true } : c));
  return categoryGrid(after).tiles.some((c) => c.id === id);
}
