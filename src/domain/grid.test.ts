import { describe, expect, it } from 'vitest';
import { canMoveToGrid, categoryGrid } from './grid';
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

  it('is true for an early category, which pushes the 14th under More', () => {
    expect(canMoveToGrid(cats(17, [0]), 'c0')).toBe(true);
  });
});
