import { NextRequest, NextResponse } from 'next/server';
import { getSupabase } from '@/lib/supabase';

const STATE_COOKIE = 'ls_oauth_state';
const TOKENS_ROW_ID = '00000000-0000-0000-0000-000000000001';

/**
 * Step 2 of LinkedIn login: LinkedIn sends the user back here with a
 * code. We exchange the code for an access token and a refresh token,
 * fetch the member's name and id, and store everything in Supabase.
 * Only one LinkedIn account is connected at a time, so the tokens
 * row is overwritten on every connect.
 */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const code = searchParams.get('code');
  const state = searchParams.get('state');
  const oauthError = searchParams.get('error');
  const savedState = req.cookies.get(STATE_COOKIE)?.value;

  if (oauthError || !code || !state || state !== savedState) {
    return NextResponse.redirect(new URL('/?error=linkedin-state', req.url));
  }

  const clientId = process.env.LINKEDIN_CLIENT_ID;
  const clientSecret = process.env.LINKEDIN_CLIENT_SECRET;
  const redirectUri = process.env.LINKEDIN_REDIRECT_URI;

  if (!clientId || !clientSecret || !redirectUri) {
    return NextResponse.redirect(new URL('/?error=linkedin-config', req.url));
  }

  // Exchange the code for tokens.
  const tokenRes = await fetch('https://www.linkedin.com/oauth/v2/accessToken', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      client_id: clientId,
      client_secret: clientSecret,
    }),
  });

  if (!tokenRes.ok) {
    return NextResponse.redirect(new URL('/?error=linkedin-token', req.url));
  }

  const tokens = (await tokenRes.json()) as {
    access_token: string;
    expires_in: number;
    refresh_token?: string;
  };

  // Who is this? The sub field is the LinkedIn member id.
  const meRes = await fetch('https://api.linkedin.com/v2/userinfo', {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  });

  if (!meRes.ok) {
    return NextResponse.redirect(new URL('/?error=linkedin-userinfo', req.url));
  }

  const me = (await meRes.json()) as { sub: string; name?: string };

  const supabase = getSupabase();

  // LinkedIn does not always return a refresh token on this exchange.
  // When it doesn't, keep the one already stored, if any. The column
  // is NOT NULL, so an empty string means "LinkedIn gave no refresh
  // token this time". The access token still works for 60 days.
  const { data: existing } = await supabase
    .from('linkedin_tokens')
    .select('refresh_token')
    .eq('id', TOKENS_ROW_ID)
    .maybeSingle();
  const refreshToken =
    tokens.refresh_token ?? existing?.refresh_token ?? '';

  const { error } = await supabase.from('linkedin_tokens').upsert(
    {
      id: TOKENS_ROW_ID,
      access_token: tokens.access_token,
      refresh_token: refreshToken,
      expires_at: new Date(
        Date.now() + tokens.expires_in * 1000
      ).toISOString(),
      member_id: me.sub,
      member_urn: `urn:li:person:${me.sub}`,
      member_name: me.name ?? null,
    },
    { onConflict: 'id' }
  );

  if (error) {
    const detail = encodeURIComponent(
      (error.message || 'unknown error').slice(0, 200)
    );
    return NextResponse.redirect(
      new URL(`/?error=linkedin-save&detail=${detail}`, req.url)
    );
  }

  const res = NextResponse.redirect(new URL('/', req.url));
  res.cookies.delete(STATE_COOKIE);
  return res;
}
