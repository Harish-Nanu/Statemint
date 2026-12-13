import { Capacitor, registerPlugin } from '@capacitor/core';
import type { StatemintDB } from '../db/database';

/** Google said no to the saved sign-in (revoked, or expired): sign in again. */
export class SignInNeeded extends Error {
  constructor() {
    super('Sign in to Google again');
  }
}

/** The person closed Google's sign-in without finishing it. */
export class SignInCancelled extends Error {
  constructor() {
    super('Sign-in cancelled');
  }
}

/** Google sign-in for Drive (plan N1), one per platform. */
export interface GoogleAuth {
  /** Shows Google's sign-in; resolves once Statemint may use its Drive folder. */
  signIn(): Promise<void>;
  /** An access token for Drive; `fresh` after Drive refused the last one. */
  token(fresh: boolean): Promise<string>;
  /** Gives up Statemint's access to Drive. */
  signOut(): Promise<void>;
  /** Opens a web page in the browser (the Drive folder). */
  open(url: string): Promise<void>;
}

interface Cached {
  token: string;
  expires: number;
}

const randomText = (bytes: number) =>
  base64Url(crypto.getRandomValues(new Uint8Array(bytes)).buffer);

function base64Url(buffer: ArrayBuffer): string {
  let text = '';
  for (const b of new Uint8Array(buffer)) text += String.fromCharCode(b);
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

interface TokenReply {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
}

/**
 * Windows: the browser opens Google's page and returns to a one-off local
 * address; the code becomes tokens in the native side, which holds the client
 * secret (src-tauri/src/google.rs). The refresh token stays on this device.
 */
function desktopAuth(db: StatemintDB): GoogleAuth {
  let cached: Cached | null = null;
  const invoke = async <T>(cmd: string, args: Record<string, unknown>) =>
    (await import('@tauri-apps/api/core')).invoke<T>(cmd, args);
  const exchange = async (params: Record<string, string>) =>
    JSON.parse(await invoke<string>('google_token', { params })) as TokenReply;
  const keep = (reply: TokenReply) => {
    cached = { token: reply.access_token, expires: Date.now() + (reply.expires_in - 60) * 1000 };
    return reply.access_token;
  };
  return {
    async signIn() {
      const verifier = randomText(48);
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
      const { code, redirect_uri } = await invoke<{ code: string; redirect_uri: string }>(
        'google_authorize',
        { challenge: base64Url(digest), state: randomText(16) },
      ).catch((e: unknown) => {
        if (String(e).includes('access_denied') || String(e).includes('timeout')) {
          throw new SignInCancelled();
        }
        throw e;
      });
      const reply = await exchange({
        grant_type: 'authorization_code',
        code,
        code_verifier: verifier,
        redirect_uri,
      });
      if (reply.refresh_token) {
        await db.syncState.put({ key: 'refreshToken', value: reply.refresh_token });
      }
      keep(reply);
    },
    async token(fresh) {
      if (!fresh && cached && cached.expires > Date.now()) return cached.token;
      const refresh = (await db.syncState.get('refreshToken'))?.value;
      if (typeof refresh !== 'string') throw new SignInNeeded();
      try {
        return keep(await exchange({ grant_type: 'refresh_token', refresh_token: refresh }));
      } catch (e) {
        if (String(e).includes('invalid_grant')) throw new SignInNeeded();
        throw e;
      }
    },
    async signOut() {
      const refresh = (await db.syncState.get('refreshToken'))?.value;
      cached = null;
      await db.syncState.delete('refreshToken');
      if (typeof refresh === 'string') {
        await invoke('google_revoke', { token: refresh }).catch(() => undefined);
      }
    },
    async open(url) {
      const { openUrl } = await import('@tauri-apps/plugin-opener');
      await openUrl(url);
    },
  };
}

/** Native Android plugin (GoogleDrivePlugin.java): Google's own account picker. */
interface GoogleDrivePlugin {
  authorize(options: { interactive: boolean }): Promise<{ accessToken: string }>;
  clearToken(options: { token: string }): Promise<void>;
  signOut(options: { token: string }): Promise<void>;
  openUrl(options: { url: string }): Promise<void>;
}

/**
 * Android: Google Play services signs in and keeps the grant; the app is known
 * to Google by its package name and signing key, so no client id is needed here.
 */
function androidAuth(): GoogleAuth {
  const plugin = registerPlugin<GoogleDrivePlugin>('GoogleDrive');
  let cached: Cached | null = null;
  const code = (e: unknown) => (e as { code?: string }).code;
  const authorize = async (interactive: boolean) => {
    try {
      const { accessToken } = await plugin.authorize({ interactive });
      // Play services doesn't say when it expires; tokens last an hour.
      cached = { token: accessToken, expires: Date.now() + 45 * 60 * 1000 };
      return accessToken;
    } catch (e) {
      if (code(e) === 'NEEDS_SIGN_IN') throw new SignInNeeded();
      if (code(e) === 'CANCELLED') throw new SignInCancelled();
      throw e;
    }
  };
  return {
    async signIn() {
      await authorize(true);
    },
    async token(fresh) {
      if (fresh && cached) await plugin.clearToken({ token: cached.token });
      if (!fresh && cached && cached.expires > Date.now()) return cached.token;
      return authorize(false);
    },
    async signOut() {
      const token = cached?.token ?? (await authorize(false).catch(() => null));
      cached = null;
      if (token) await plugin.signOut({ token });
    },
    async open(url) {
      await plugin.openUrl({ url });
    },
  };
}

/** The sign-in for this platform; null in a plain browser, where sync isn't offered. */
export function googleAuth(db: StatemintDB): GoogleAuth | null {
  if ('__TAURI_INTERNALS__' in window) return desktopAuth(db);
  if (Capacitor.getPlatform() === 'android') return androidAuth();
  return null;
}
