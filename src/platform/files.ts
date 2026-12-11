import { Capacitor, registerPlugin } from '@capacitor/core';

/** Native Android plugin (DownloadsPlugin.java): saves to the public Downloads folder. */
interface DownloadsPlugin {
  saveText(options: { name: string; text: string }): Promise<{ name: string; uri: string }>;
  share(options: { uri: string; title: string }): Promise<void>;
}

const Downloads = registerPlugin<DownloadsPlugin>('Downloads');

export type SaveResult =
  /** Windows: saved where the person chose in the Save dialog. */
  | { kind: 'saved'; path: string }
  /** Android: saved to Downloads, as `name` (Android may add " (1)"); `uri` can be shared. */
  | { kind: 'downloads'; name: string; uri: string }
  /** Browser: handed to the browser as a download. */
  | { kind: 'browser'; name: string }
  | { kind: 'cancelled' };

function isTauri(): boolean {
  return '__TAURI_INTERNALS__' in window;
}

/** Saves a CSV file the way each platform expects (plan M5-16). */
export async function saveCsv(name: string, text: string): Promise<SaveResult> {
  if (isTauri()) {
    const [{ save }, { writeTextFile }] = await Promise.all([
      import('@tauri-apps/plugin-dialog'),
      import('@tauri-apps/plugin-fs'),
    ]);
    const path = await save({
      defaultPath: name,
      filters: [{ name: 'CSV file', extensions: ['csv'] }],
    });
    if (!path) return { kind: 'cancelled' };
    await writeTextFile(path, text);
    return { kind: 'saved', path };
  }

  if (Capacitor.getPlatform() === 'android') {
    const saved = await Downloads.saveText({ name, text });
    return { kind: 'downloads', ...saved };
  }

  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const link = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return { kind: 'browser', name };
}

/** Android: opens the share sheet for a file saved to Downloads. */
export async function shareSaved(uri: string, title: string): Promise<void> {
  await Downloads.share({ uri, title });
}
