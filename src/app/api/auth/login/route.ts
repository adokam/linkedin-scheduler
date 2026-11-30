import { NextRequest, NextResponse } from 'next/server';
import { SESSION_COOKIE, sessionCookieValue } from '@/lib/auth';

export async function POST(req: NextRequest) {
  const form = await req.formData();
  const password = String(form.get('password') ?? '');

  const expected = process.env.APP_PASSWORD;
  if (!expected || password !== expected) {
    return NextResponse.redirect(new URL('/?error=1', req.url));
  }

  const value = sessionCookieValue();
  const res = NextResponse.redirect(new URL('/', req.url));
  if (value) {
    res.cookies.set(SESSION_COOKIE, value, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 30, // 30 days
    });
  }
  return res;
}
