import { Capacitor } from '@capacitor/core';
import { fitZoom } from './fitZoom';

/**
 * Fits the app to the phone's screen. The layout is drawn for a screen 390 px across
 * (its short side); on a phone the whole page is zoomed by shortSide / 390, so it
 * keeps the same proportions on every phone, whatever its size or Display size
 * setting. The phone's Font size setting is ignored (MainActivity.java), so it
 * cannot push text out of the layout. Windows, tablets and desktop browsers are
 * left at 100%.
 *
 * Zoom also scales viewport units and safe-area insets, so the CSS divides those by
 * --zoom to keep them true to the screen.
 */
function isPhone(shortSide: number): boolean {
  if (shortSide >= 600) return false;
  return Capacitor.getPlatform() === 'android' || matchMedia('(pointer: coarse)').matches;
}

function apply(): void {
  // The screen, not the window: the keyboard opening must not change the zoom.
  const shortSide = Math.min(screen.width, screen.height);
  const zoom = fitZoom(shortSide, isPhone(shortSide));
  const root = document.documentElement;
  root.style.setProperty('--zoom', String(zoom));
  root.style.zoom = zoom === 1 ? '' : String(zoom);
}

apply();
addEventListener('resize', apply);
