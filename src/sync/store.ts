/** A file sync keeps in the Statemint folder on Drive. */
export interface StoredFile {
  id: string;
  name: string;
  modifiedTime: string;
  appProperties?: Record<string, string> | undefined;
}

/** Statemint/ itself, Statemint/devices/ or Statemint/snapshots/. */
export type Folder = 'root' | 'devices' | 'snapshots';

export interface WriteOptions {
  mime?: string;
  /** Small labels Drive keeps with the file, read without downloading it. */
  appProperties?: Record<string, string>;
}

/** Where sync keeps its files: Google Drive, or memory in tests. */
export interface SyncStore {
  list(folder: Folder): Promise<StoredFile[]>;
  read(file: StoredFile): Promise<string>;
  /** Creates the file, or replaces the one with the same name. */
  write(folder: Folder, name: string, text: string, options?: WriteOptions): Promise<void>;
  remove(file: StoredFile): Promise<void>;
}

/** A store kept in memory, shared by the devices of a test. */
export class MemoryStore implements SyncStore {
  private files = new Map<string, StoredFile & { folder: Folder; text: string }>();
  private clock = 0;
  private nextId = 0;

  async list(folder: Folder): Promise<StoredFile[]> {
    return [...this.files.values()]
      .filter((f) => f.folder === folder)
      .map(({ id, name, modifiedTime, appProperties }) => ({
        id,
        name,
        modifiedTime,
        appProperties,
      }));
  }

  async read(file: StoredFile): Promise<string> {
    const found = this.files.get(file.id);
    if (!found) throw new Error(`No file ${file.name}`);
    return found.text;
  }

  async write(folder: Folder, name: string, text: string, options: WriteOptions = {}) {
    const existing = [...this.files.values()].find((f) => f.folder === folder && f.name === name);
    const id = existing?.id ?? `f${(this.nextId += 1)}`;
    this.clock += 1;
    this.files.set(id, {
      id,
      folder,
      name,
      text,
      modifiedTime: new Date(Date.UTC(2026, 0, 1, 0, 0, this.clock)).toISOString(),
      appProperties: options.appProperties ?? existing?.appProperties,
    });
  }

  async remove(file: StoredFile): Promise<void> {
    this.files.delete(file.id);
  }
}
