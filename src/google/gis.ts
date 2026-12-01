/**
 * @fileoverview Google Identity Services (sign-in), loaded on demand, and
 * the Drive scope, for any app in this repository.
 */

const GIS_SRC = 'https://accounts.google.com/gsi/client';
/** Built in by the deploy (a repository variable); one set in Settings wins. */
export const BUILT_IN_CLIENT_ID: string =
  import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '';

/** Minimal typings for Google Identity Services' token model. */
export interface TokenResponse {
  access_token?: string;
  expires_in?: number;
  scope?: string;
  error?: string;
  error_description?: string;
}
interface TokenClient {
  requestAccessToken(opts?: {prompt?: '' | 'consent' | 'select_account'}): void;
}
export interface Gis {
  accounts: {
    oauth2: {
      initTokenClient(cfg: {
        client_id: string;
        scope: string;
        include_granted_scopes?: boolean;
        callback(r: TokenResponse): void;
        error_callback?(e: {type: string; message?: string}): void;
      }): TokenClient;
      hasGrantedAllScopes(r: TokenResponse, ...scopes: string[]): boolean;
      revoke(token: string, done?: () => void): void;
    };
  };
}
declare global {
  interface Window {
    google?: Gis;
  }
}

let gisPromise: Promise<Gis> | null = null;

export function loadGis(): Promise<Gis> {
  if (window.google?.accounts?.oauth2) return Promise.resolve(window.google);
  gisPromise ??= new Promise<Gis>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = GIS_SRC;
    s.async = true;
    s.onload = () =>
      window.google?.accounts?.oauth2
        ? resolve(window.google)
        : reject(new Error('Google sign-in failed to initialise'));
    s.onerror = () => {
      gisPromise = null;
      reject(new Error('Could not load Google sign-in (offline or blocked?)'));
    };
    document.head.appendChild(s);
  });
  return gisPromise;
}

/**
 * The only Drive permission, requested only while Drive sync is on (and so
 * never by the Calendar sign-in alone): access to the files this app creates,
 * and nothing else in your Drive.
 */
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';

/** Where the dashboard keeps its Google preferences, the Client ID among them. */
export const GOOGLE_PREFS_KEY = 'personal-dashboard/google';

/**
 * The OAuth Client ID set in the dashboard's Settings, else the built-in
 * one: the climbing log has no Settings of its own for it.
 */
export function sharedClientId(): string {
  try {
    const p = JSON.parse(localStorage.getItem(GOOGLE_PREFS_KEY) ?? '{}');
    if (typeof p.clientId === 'string' && p.clientId) return p.clientId;
  } catch {
    // Unreadable: the built-in one.
  }
  return BUILT_IN_CLIENT_ID;
}
