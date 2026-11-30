import { NextRequest, NextResponse } from 'next/server';
import { randomBytes } from 'crypto';
import { isAuthed } from '@/lib/auth';

const STATE_COOKIE = 'ls_oauth_state';

/** Step 1 of LinkedIn login: send the user to LinkedIn to approve the app. */
export async function GET(req: NextRequest) {
  if (!isAuthed()) {
    return NextResponse.redirect(new URL('/', req.url));
  }

  const clientId = process.env.LINKEDIN_CLIENT_ID;
  const redirectUri = process.env.LINKEDIN_REDIRECT_URI;
  if (!clientId || !redirectUri) {
    return NextResponse.json(
      { error: 'LINKEDIN_CLIENT_ID or LINKEDIN_REDIRECT_URI is not set.' },
      { status: 500 }
    );
  }

  const state = randomBytes(16).toString('hex');

  const url = new URL('https://www.linkedin.com/oauth/v2/authorization');
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('scope', 'openid profile email w_member_social');
  url.searchParams.set('state', state);

  const res = NextResponse.redirect(url);
  res.cookies.set(STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 600, // 10 minutes
  });
  return res;
}
