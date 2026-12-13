import type { GoogleAuth } from './google';
import type { Folder, StoredFile, SyncStore, WriteOptions } from './store';

/**
 * Development only: a pretend Drive in localStorage, shared by every tab of the
 * dev server, so two "devices" (?device=b opens a second database) can sync.
 * Turned on with localStorage['statemint-dev-sync'] = '1'.
 */
const PREFIX = 'statemint-dev-drive:';

interface Stored extends StoredFile {
  folder: Folder;
  text: string;
}

/** Each file under its own key, as on Drive, so two tabs writing at once don't clash. */
function load(): Stored[] {
  const files: Stored[] = [];
  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i);
    if (key?.startsWith(PREFIX))
      files.push(JSON.parse(localStorage.getItem(key) ?? '{}') as Stored);
  }
  return files;
}

/** localStorage['statemint-dev-slow'] = '800' delays every call, like a slow network. */
function slow(): Promise<void> {
  const ms = Number(localStorage.getItem('statemint-dev-slow') ?? 0);
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class DevStore implements SyncStore {
  async list(folder: Folder): Promise<StoredFile[]> {
    await slow();
    if (localStorage.getItem('statemint-dev-offline') === '1') throw new TypeError('offline');
    return load()
      .filter((f) => f.folder === folder)
      .map(({ id, name, modifiedTime, appProperties }) => ({
        id,
        name,
        modifiedTime,
        appProperties,
      }));
  }

  async read(file: StoredFile): Promise<string> {
    await slow();
    const found = load().find((f) => f.id === file.id);
    if (!found) throw new Error(`No file ${file.name}`);
    return found.text;
  }

  async write(folder: Folder, name: string, text: string, options: WriteOptions = {}) {
    await slow();
    const key = `${PREFIX}${folder}/${name}`;
    const existing = JSON.parse(localStorage.getItem(key) ?? 'null') as Stored | null;
    const file: Stored = {
      id: key,
      folder,
      name,
      text,
      modifiedTime: new Date().toISOString(),
      appProperties: options.appProperties ?? existing?.appProperties,
    };
    localStorage.setItem(key, JSON.stringify(file));
  }

  async remove(file: StoredFile): Promise<void> {
    localStorage.removeItem(file.id);
  }

  async email(): Promise<string> {
    await slow();
    return 'your.name@gmail.com';
  }

  async folderLink(): Promise<string> {
    return 'https://drive.google.com/';
  }
}

export function devAuth(): GoogleAuth {
  return {
    async signIn() {},
    async token() {
      return 'dev';
    },
    async signOut() {},
    async open(url) {
      window.open(url, '_blank');
    },
  };
}

export function devSyncOn(): boolean {
  return import.meta.env.DEV && localStorage.getItem('statemint-dev-sync') === '1';
}
