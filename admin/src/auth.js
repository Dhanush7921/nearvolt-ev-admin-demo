// Sign-in with Firebase Authentication: email and password or Google, then always a code from an authenticator app.
// The server checks all of it again on every request. This file only drives the screens.
import { initializeApp } from 'firebase/app';
import {
  browserPopupRedirectResolver, browserSessionPersistence, EmailAuthProvider, getMultiFactorResolver, GoogleAuthProvider, initializeAuth, multiFactor, onAuthStateChanged,
  reauthenticateWithCredential, reauthenticateWithPopup, sendEmailVerification, sendPasswordResetEmail, signInWithEmailAndPassword, signInWithPopup, signOut, TotpMultiFactorGenerator,
} from 'firebase/auth';

let auth = null, appCheck = null;
export async function init(c) {
  const app = initializeApp({ apiKey: c.apiKey, authDomain: c.authDomain, projectId: c.projectId, appId: c.appId });
  if (c.appCheckKey) {
    const m = await import('firebase/app-check');
    const check = m.initializeAppCheck(app, { provider: new m.ReCaptchaEnterpriseProvider(c.appCheckKey), isTokenAutoRefreshEnabled: true });
    appCheck = async () => (await m.getToken(check)).token;
  }
  // Kept for this browser tab only, so closing it ends the session on this computer.
  auth = initializeAuth(app, { persistence: browserSessionPersistence, popupRedirectResolver: browserPopupRedirectResolver });
  return new Promise((ready) => { const off = onAuthStateChanged(auth, (u) => { off(); ready(u); }); });
}
export const user = () => auth.currentUser;
export const token = async (force) => (auth.currentUser ? auth.currentUser.getIdToken(force) : null);
/** A failed App Check is left to the server, which refuses the request where it is enforced. */
export const appCheckToken = async () => { try { return appCheck ? await appCheck() : null; } catch { return null; } };

const TEXT = {
  'auth/invalid-credential': 'The email address or password is not correct.', 'auth/wrong-password': 'The email address or password is not correct.', 'auth/user-not-found': 'The email address or password is not correct.',
  'auth/invalid-email': 'Enter a valid email address.', 'auth/user-disabled': 'This account is disabled.', 'auth/too-many-requests': 'Too many tries. Wait a few minutes and try again.',
  'auth/network-request-failed': 'The sign-in service did not answer. Check your connection.', 'auth/invalid-verification-code': 'That code is not correct. Enter the newest one.',
  'auth/code-expired': 'That code has run out. Enter the newest one.', 'auth/totp-challenge-timeout': 'That took too long. Sign in again.', 'auth/popup-blocked': 'The browser blocked the Google window. Allow pop-ups for this site.',
  'auth/unauthorized-domain': 'This address is not on the list of allowed domains in Firebase Authentication.', 'auth/operation-not-allowed': 'This way of signing in, or the authenticator app step, is not switched on in Firebase Authentication.',
  'auth/requires-recent-login': 'Sign in again first.', 'auth/user-mismatch': 'That is a different account. Use the one you are signed in with.', 'auth/unverified-email': 'Verify your email address first.',
  'auth/account-exists-with-different-credential': 'This address uses another way of signing in.', 'auth/user-token-expired': 'Your session has ended. Sign in again.',
};
const CANCELLED = ['auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'auth/user-cancelled'];
export function explain(e) {
  if (CANCELLED.includes(e?.code)) return '';
  // The server's own word for a project without authenticator codes.
  if (/OPERATION_NOT_ALLOWED|TOTP based MFA not enabled/i.test(e?.message ?? '')) return TEXT['auth/operation-not-allowed'];
  return TEXT[e?.code] ?? `Sign-in failed (${e?.code ?? 'unknown'}).`;
}

/** Runs one way of proving who you are. Gives { resolver } when a code is still needed. */
async function step(run) {
  try { await run(); return { done: true }; }
  catch (e) { if (e.code === 'auth/multi-factor-auth-required') return { resolver: getMultiFactorResolver(auth, e) }; throw e; }
}
export const withPassword = (email, password) => step(() => signInWithEmailAndPassword(auth, email, password));
const google = () => { const p = new GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' }); return p; };
export const withGoogle = () => step(() => signInWithPopup(auth, google()));
export const againWithPassword = (password) => step(() => reauthenticateWithCredential(auth.currentUser, EmailAuthProvider.credential(auth.currentUser.email, password)));
export const againWithGoogle = () => step(() => reauthenticateWithPopup(auth.currentUser, google()));
export const usesPassword = () => auth.currentUser.providerData.some((p) => p.providerId === 'password');
export const usesGoogle = () => auth.currentUser.providerData.some((p) => p.providerId === 'google.com');

/** Finishes a sign-in with the 6 digits. A phone message is not accepted as a second step. */
export async function withCode(resolver, code) {
  const hint = resolver.hints.find((x) => x.factorId === TotpMultiFactorGenerator.FACTOR_ID);
  if (!hint) throw Object.assign(new Error(), { code: 'auth/operation-not-allowed' });
  await resolver.resolveSignIn(TotpMultiFactorGenerator.assertionForSignIn(hint.uid, code));
  await auth.currentUser.getIdToken(true);
}

export const hasCode = () => multiFactor(auth.currentUser).enrolledFactors.some((f) => f.factorId === TotpMultiFactorGenerator.FACTOR_ID);
export async function newSecret() {
  const secret = await TotpMultiFactorGenerator.generateSecret(await multiFactor(auth.currentUser).getSession());
  return { secret, key: secret.secretKey, link: secret.generateQrCodeUrl(auth.currentUser.email, 'NEARVOLT EV Admin') };
}
export const enrol = (secret, code) => multiFactor(auth.currentUser).enroll(TotpMultiFactorGenerator.assertionForEnrollment(secret, code), 'Authenticator app');
export const verifyEmail = () => sendEmailVerification(auth.currentUser);
export const resetPassword = (email) => sendPasswordResetEmail(auth, email);
export const leave = () => signOut(auth);
