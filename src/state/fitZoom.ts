/** The layout is drawn for a phone screen 390 px across its short side (src/state/fit.ts). */
const DESIGN_SHORT_SIDE = 390;
const MIN_ZOOM = 0.8;
const MAX_ZOOM = 1.1;

/** The zoom for a screen; 1 when the app is not on a phone. */
export function fitZoom(shortSide: number, phone: boolean): number {
  if (!phone || shortSide <= 0) return 1;
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, shortSide / DESIGN_SHORT_SIDE));
  return Math.round(zoom * 100) / 100;
}
