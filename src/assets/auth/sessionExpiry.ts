import type { User } from 'firebase/auth';

export const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
export const SESSION_EXPIRED_MESSAGE = 'Your session expired, please sign in again.';

// authTime is when the user last actually signed in; hourly token refreshes don't change it.
export async function isSessionExpired(user: User): Promise<boolean> {
  const { authTime } = await user.getIdTokenResult();
  return Date.now() - new Date(authTime).getTime() > SESSION_MAX_AGE_MS;
}
