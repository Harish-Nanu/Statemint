import type { Folder, StoredFile, SyncStore, WriteOptions } from './store';

const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER = 'application/vnd.google-apps.folder';
const ROOT_NAME = 'Statemint';
const FIELDS = 'id,name,modifiedTime,appProperties';

export class DriveError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Gives an access token; `fresh` asks for a new one after Drive refused the last. */
export type TokenSource = (fresh: boolean) => Promise<string>;

const quote = (s: string) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

/**
 * The Statemint folder in the user's own Google Drive (plan N1-6). With the
 * drive.file permission the app only sees files it created.
 */
export class DriveStore implements SyncStore {
  /** Folder ids, as promises: two requests at once share one lookup and never make two folders. */
  private folders = new Map<Folder, Promise<string>>();
  /** "folder/name" -> file id, from the last listing or write. */
  private known = new Map<string, string>();

  constructor(private readonly token: TokenSource) {}

  private async call(url: string, init: RequestInit = {}): Promise<Response> {
    for (let attempt = 0; ; attempt += 1) {
      const token = await this.token(attempt > 0);
      const response = await fetch(url, {
        ...init,
        headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${token}` },
      });
      if (response.status === 401 && attempt === 0) continue;
      if (!response.ok) {
        if (response.status === 404) this.forget();
        throw new DriveError(response.status, await response.text().catch(() => ''));
      }
      return response;
    }
  }

  /** The folder was moved to the bin, say: look everything up again next time. */
  private forget(): void {
    this.folders.clear();
    this.known.clear();
  }

  private async find(q: string): Promise<StoredFile[]> {
    const params = new URLSearchParams({
      q,
      fields: `files(${FIELDS})`,
      pageSize: '1000',
      orderBy: 'createdTime',
      spaces: 'drive',
    });
    const response = await this.call(`${API}/files?${params.toString()}`);
    const body = (await response.json()) as { files?: StoredFile[] };
    return body.files ?? [];
  }

  private async folderIn(name: string, parent: string): Promise<string> {
    const found = await this.find(
      `name=${quote(name)} and mimeType='${FOLDER}' and ${quote(parent)} in parents and trashed=false`,
    );
    if (found[0]) return found[0].id;
    const response = await this.call(`${API}/files?fields=id`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, mimeType: FOLDER, parents: [parent] }),
    });
    return ((await response.json()) as { id: string }).id;
  }

  folderId(folder: Folder): Promise<string> {
    const cached = this.folders.get(folder);
    if (cached) return cached;
    const id =
      folder === 'root'
        ? this.folderIn(ROOT_NAME, 'root')
        : this.folderId('root').then((root) => this.folderIn(folder, root));
    this.folders.set(folder, id);
    id.catch(() => this.folders.delete(folder));
    return id;
  }

  async list(folder: Folder): Promise<StoredFile[]> {
    const parent = await this.folderId(folder);
    const files = await this.find(
      `${quote(parent)} in parents and trashed=false and mimeType!='${FOLDER}'`,
    );
    for (const f of files) this.known.set(`${folder}/${f.name}`, f.id);
    return files;
  }

  async read(file: StoredFile): Promise<string> {
    const response = await this.call(`${API}/files/${encodeURIComponent(file.id)}?alt=media`);
    return response.text();
  }

  async write(folder: Folder, name: string, text: string, options: WriteOptions = {}) {
    const parent = await this.folderId(folder);
    const key = `${folder}/${name}`;
    let id = this.known.get(key);
    if (!id) {
      const found = await this.find(
        `name=${quote(name)} and ${quote(parent)} in parents and trashed=false`,
      );
      id = found[0]?.id;
    }
    const metadata: Record<string, unknown> = id ? {} : { name, parents: [parent] };
    if (options.appProperties) metadata.appProperties = options.appProperties;
    const boundary = `statemint${Math.random().toString(36).slice(2)}`;
    const body =
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
      `${JSON.stringify(metadata)}\r\n` +
      `--${boundary}\r\nContent-Type: ${options.mime ?? 'application/json'}; charset=UTF-8\r\n\r\n` +
      `${text}\r\n--${boundary}--`;
    const url = id
      ? `${UPLOAD}/files/${encodeURIComponent(id)}?uploadType=multipart&fields=id`
      : `${UPLOAD}/files?uploadType=multipart&fields=id`;
    const response = await this.call(url, {
      method: id ? 'PATCH' : 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body,
    });
    this.known.set(key, ((await response.json()) as { id: string }).id);
  }

  async remove(file: StoredFile): Promise<void> {
    await this.call(`${API}/files/${encodeURIComponent(file.id)}`, { method: 'DELETE' });
    for (const [key, id] of this.known) if (id === file.id) this.known.delete(key);
  }

  /** The signed-in Google account's email. */
  async email(): Promise<string> {
    const response = await this.call(`${API}/about?fields=user(emailAddress)`);
    return ((await response.json()) as { user: { emailAddress: string } }).user.emailAddress;
  }

  async folderLink(): Promise<string> {
    return `https://drive.google.com/drive/folders/${await this.folderId('root')}`;
  }
}
