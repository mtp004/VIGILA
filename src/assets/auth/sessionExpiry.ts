import type { User } from 'firebase/auth';

export const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
export const SESSION_EXPIRED_MESSAGE = 'Your session expired, please sign in again.';
export const EMAIL_UNVERIFIED_MESSAGE =
  'Please verify your email before signing in (Note: email might be sent to your SPAM folder)';

// authTime is when the user last actually signed in; hourly token refreshes don't change it.
export async function isSessionExpired(user: User): Promise<boolean> {
  const { authTime } = await user.getIdTokenResult();
  return Date.now() - new Date(authTime).getTime() > SESSION_MAX_AGE_MS;
}

// Why this login can't be used, or null if it can. The route guards sign the user out
// and show this on the login page. Firestore rules enforce verification on their own;
// this keeps an unverified login (made by skipping the login page) off the dashboard.
export async function sessionProblem(user: User): Promise<string | null> {
  if (!user.emailVerified) return EMAIL_UNVERIFIED_MESSAGE;
  if (await isSessionExpired(user)) return SESSION_EXPIRED_MESSAGE;
  return null;
}
