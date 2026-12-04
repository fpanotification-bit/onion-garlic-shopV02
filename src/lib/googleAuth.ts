import { initializeApp, getApps } from 'firebase/app';
import {
  browserSessionPersistence,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const SCOPES = ['https://www.googleapis.com/auth/spreadsheets'];

export type GoogleSessionUser = Pick<User, 'email' | 'displayName'>;

const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
const auth = getAuth(app);

// Keep login active for the entire open session; automatically ends when browser/program closes.
const persistenceReady = setPersistence(auth, browserSessionPersistence).catch(
  () => {}
);

let isSigningIn = false;
let cachedAccessToken: string | null = null;

function createProvider(
  loginHint?: string,
  forceSelectAccount = false
): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  SCOPES.forEach((scope) => provider.addScope(scope));
  const params: Record<string, string> = {};
  if (loginHint && !forceSelectAccount) params.login_hint = loginHint;
  if (forceSelectAccount) params.prompt = 'select_account';
  if (Object.keys(params).length) {
    provider.setCustomParameters(params);
  }
  return provider;
}

function buildUnauthorizedDomainMessage(): string {
  const host =
    typeof window !== 'undefined' ? window.location.hostname : '(ไม่ทราบโดเมน)';
  const projectId = firebaseConfig.projectId || 'gen-lang-client-0992462895';
  return (
    `โดเมนของหน้านี้ยังไม่ได้รับอนุญาตใน Firebase Authentication (auth/unauthorized-domain)\n\n` +
    `โดเมนที่เปิดอยู่ตอนนี้คือ:\n${host}\n\n` +
    `กรุณาเพิ่มโดเมนนี้ใน Firebase Console:\n` +
    `1. เปิดโปรเจกต์ "${projectId}" → Authentication → แถบ Settings (ใต้คำว่า Authentication) → Authorized domains\n` +
    `2. กด Add domain แล้ววางชื่อนี้ (ไม่ต้องใส่ https://):\n${host}\n` +
    `3. กดรีเฟรชหน้าเว็บแล้วลองเข้าสู่ระบบอีกครั้ง`
  );
}

export function initAuth(
  onSessionActive?: (user: GoogleSessionUser, token: string | null) => void,
  onSessionEnded?: () => void
) {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      onSessionActive?.(user, cachedAccessToken);
    } else if (!isSigningIn) {
      cachedAccessToken = null;
      onSessionEnded?.();
    }
  });
}

export async function googleSignIn(
  loginHint?: string,
  forceSelectAccount = false
): Promise<{ user: GoogleSessionUser; accessToken: string }> {
  try {
    isSigningIn = true;
    await persistenceReady;
    const provider = createProvider(loginHint, forceSelectAccount);
    try {
      const result = await signInWithPopup(auth, provider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (!credential?.accessToken) {
        throw new Error(
          'ไม่สามารถรับสิทธิ์เข้าถึง Google Sheets ได้ กรุณาลองใหม่อีกครั้ง'
        );
      }
      cachedAccessToken = credential.accessToken;
      return { user: result.user, accessToken: cachedAccessToken };
    } catch (err: unknown) {
      const e = err as { code?: string; message?: string };
      const isUnauthorizedDomain =
        e?.code === 'auth/unauthorized-domain' ||
        String(e?.message || '').includes('auth/unauthorized-domain');
      if (isUnauthorizedDomain) {
        throw new Error(buildUnauthorizedDomainMessage());
      }
      throw err;
    }
  } finally {
    isSigningIn = false;
  }
}

export async function switchGoogleAccount(): Promise<{
  user: GoogleSessionUser;
  accessToken: string;
}> {
  return googleSignIn(undefined, true);
}

export function getAccessToken(): string | null {
  return cachedAccessToken;
}

export function clearCachedToken(): void {
  cachedAccessToken = null;
}

export async function ensureValidToken(): Promise<string> {
  if (cachedAccessToken) return cachedAccessToken;
  const hint = auth.currentUser?.email || undefined;
  const res = await googleSignIn(hint);
  return res.accessToken;
}
