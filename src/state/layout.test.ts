import { describe, expect, it } from 'vitest';
import { fitZoom } from './fitZoom';
import { parentRoute } from './parentRoute';

describe('parentRoute: where the back button goes', () => {
  it('goes up one screen, like the back arrow', () => {
    expect(parentRoute('/home/new')).toBe('/home');
    expect(parentRoute('/home/new/2026-12-11')).toBe('/home');
    expect(parentRoute('/home/r/abc')).toBe('/home');
    expect(parentRoute('/accounts/new')).toBe('/accounts');
    expect(parentRoute('/accounts/a1')).toBe('/accounts');
    expect(parentRoute('/accounts/a1/edit')).toBe('/accounts/a1');
    expect(parentRoute('/accounts/a1/r/r1')).toBe('/accounts/a1');
    expect(parentRoute('/budgets/c/c1')).toBe('/budgets');
    expect(parentRoute('/budgets/c/c1/r/r1')).toBe('/budgets/c/c1');
    expect(parentRoute('/settings/categories/x')).toBe('/settings/categories');
    expect(parentRoute('/settings/import')).toBe('/settings');
  });

  it('sends the other tabs to Home, and has nothing above Home', () => {
    expect(parentRoute('/accounts')).toBe('/home');
    expect(parentRoute('/budgets')).toBe('/home');
    expect(parentRoute('/settings')).toBe('/home');
    expect(parentRoute('/home')).toBeNull();
    expect(parentRoute('')).toBeNull();
  });
});

describe('fitZoom', () => {
  it('scales phones to a 390 px short side, within limits', () => {
    expect(fitZoom(390, true)).toBe(1);
    expect(fitZoom(360, true)).toBe(0.92);
    expect(fitZoom(412, true)).toBe(1.06);
    expect(fitZoom(280, true)).toBe(0.8);
    expect(fitZoom(480, true)).toBe(1.1);
  });

  it('leaves other screens at 100%', () => {
    expect(fitZoom(360, false)).toBe(1);
    expect(fitZoom(0, true)).toBe(1);
  });
});
