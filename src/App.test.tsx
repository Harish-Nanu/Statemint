import { describe, expect, it, vi } from 'vitest';
import { renderToString } from 'preact-render-to-string';

vi.stubGlobal('__APP_VERSION__', '0.0.1');
const { App } = await import('./App');

describe('App', () => {
  it('renders the app name, version and setup status', () => {
    const html = renderToString(<App />);
    expect(html).toContain('Statemint');
    expect(html).toContain('v0.0.1');
    expect(html).toContain('Setup works');
  });
});
