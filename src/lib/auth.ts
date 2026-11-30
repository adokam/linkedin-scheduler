import { createHash } from 'crypto';
import { cookies } from 'next/headers';

export const SESSION_COOKIE = 'ls_session';

/**
 * The session cookie holds a hash of APP_PASSWORD. Anyone who knows
 * the password can open the app, so pick a strong one. If
 * APP_PASSWORD is not set, nobody can log in.
 */
export function sessionCookieValue(): string | null {
  const password = process.env.APP_PASSWORD;
  if (!password) return null;
  return createHash('sha256').update(password).digest('hex');
}

export function isAuthed(): boolean {
  const expected = sessionCookieValue();
  if (!expected) return false;
  return cookies().get(SESSION_COOKIE)?.value === expected;
}
