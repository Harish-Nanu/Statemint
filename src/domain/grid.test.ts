import { describe, expect, it } from 'vitest';
import { canMoveToGrid, categoryGrid, newCategoryInGrid, overflowIds } from './grid';
import type { Category } from './types';

const cats = (n: number, outOfGrid: number[] = []): Category[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `c${i}`,
    kind: 'expense',
    name: `Cat ${i}`,
    icon: 'dots',
    color: '#475569',
    order: i,
    archived: false,
    inGrid: !outOfGrid.includes(i),
    updatedAt: '2026-12-11T00:00:00.000Z',
  }));
const ids = (list: Category[]) => list.map((c) => c.id);

describe('categoryGrid (plan M3-23)', () => {
  it('shows up to 15 directly when all are in the grid', () => {
    const g = categoryGrid(cats(15));
    expect(g.tiles).toHaveLength(15);
    expect(g.more).toEqual([]);
    expect(categoryGrid(cats(8)).tiles).toHaveLength(8);
  });

  it('shows 14 and More when there are more than 15', () => {
    const g = categoryGrid(cats(17));
    expect(ids(g.tiles)).toEqual(ids(cats(14)));
    expect(ids(g.more)).toEqual(['c14', 'c15', 'c16']);
  });

  it('shows at most 14 once anything is set to More', () => {
    const g = categoryGrid(cats(15, [3]));
    expect(g.tiles).toHaveLength(14);
    expect(ids(g.more)).toEqual(['c3']);
    const small = categoryGrid(cats(5, [0]));
    expect(ids(small.tiles)).toEqual(['c1', 'c2', 'c3', 'c4']);
    expect(ids(small.more)).toEqual(['c0']);
  });

  it('keeps More in the user order', () => {
    const g = categoryGrid(cats(18, [2, 5]));
    expect(ids(g.more)).toEqual(['c2', 'c5', 'c16', 'c17']);
  });
});

describe('canMoveToGrid', () => {
  it('is true while the grid has room', () => {
    expect(canMoveToGrid(cats(10, [4]), 'c4')).toBe(true);
    expect(canMoveToGrid(cats(15, [14]), 'c14')).toBe(true); // all 15 then fit directly
  });

  it('is false when the grid is full', () => {
    expect(canMoveToGrid(cats(17, [16]), 'c16')).toBe(false);
  });

  it('is false for an early category too: nothing is pushed out of a full grid', () => {
    expect(canMoveToGrid(cats(17, [0, 15, 16]), 'c0')).toBe(false);
  });

  it('is true for any category under More once a place is free', () => {
    const list = cats(17, [0, 1, 15, 16]); // 13 in the grid
    expect(['c0', 'c1', 'c15', 'c16'].every((id) => canMoveToGrid(list, id))).toBe(true);
  });
});

describe('newCategoryInGrid', () => {
  it('goes into the grid while there is room', () => {
    expect(newCategoryInGrid(cats(14))).toBe(true); // 15, all shown directly
    expect(newCategoryInGrid(cats(14, [0]))).toBe(true); // 14 in the grid
  });

  it('goes under More when the grid is full', () => {
    expect(newCategoryInGrid(cats(15))).toBe(false);
    expect(newCategoryInGrid(cats(16, [0, 1]))).toBe(false);
  });
});

describe('overflowIds', () => {
  it('lists in-grid categories the grid cannot show', () => {
    expect(overflowIds(cats(17))).toEqual(['c14', 'c15', 'c16']);
    expect(overflowIds(cats(16, [15]))).toEqual(['c14']);
  });

  it('is empty when the flags already match the grid', () => {
    expect(overflowIds(cats(15))).toEqual([]);
    expect(overflowIds(cats(17, [14, 15, 16]))).toEqual([]);
  });
});
