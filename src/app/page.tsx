import { isAuthed } from '@/lib/auth';
import { getSupabase, type ScheduledPost } from '@/lib/supabase';
import ComposeForm from '@/components/ComposeForm';
import PostList from '@/components/PostList';

export const dynamic = 'force-dynamic';

const LAGOS = 'Africa/Lagos';

function formatLagos(iso: string): string {
  return new Date(iso).toLocaleString('en-GB', {
    timeZone: LAGOS,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default async function Home({
  searchParams,
}: {
  searchParams: { error?: string; detail?: string };
}) {
  if (!isAuthed()) {
    return (
      <main>
        <h1>LinkedIn Scheduler</h1>
        <p className="muted">Enter the password to open the app.</p>
        <div className="card">
          {searchParams.error === '1' && (
            <div className="error">Wrong password. Try again.</div>
          )}
          {searchParams.error === 'linkedin' && (
            <div className="error">
              LinkedIn login failed. Please try connecting again.
            </div>
          )}
          <form method="post" action="/api/auth/login">
            <label htmlFor="password">Password</label>
            <input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
            />
            <button type="submit">Open app</button>
          </form>
        </div>
      </main>
    );
  }

  const supabase = getSupabase();

  const { data: posts } = await supabase
    .from('scheduled_posts')
    .select('*')
    .order('scheduled_for', { ascending: false })
    .limit(50);

  const { data: tokens } = await supabase
    .from('linkedin_tokens')
    .select('member_name, expires_at')
    .order('created_at', { ascending: false })
    .limit(1);

  const token = tokens?.[0] as
    | { member_name: string | null; expires_at: string }
    | undefined;
  const connected = Boolean(token);

  return (
    <main>
      <div className="header-row">
        <div>
          <h1>LinkedIn Scheduler</h1>
          <p className="muted">One post a day, posted for you.</p>
        </div>
        <form method="post" action="/api/auth/logout">
          <button className="logout" type="submit">
            Log out
          </button>
        </form>
      </div>

      <div className="card">
        {searchParams.error === 'linkedin-state' && (
          <div className="error">
            The login check did not match. Try connecting again.
          </div>
        )}
        {searchParams.error === 'linkedin-config' && (
          <div className="error">
            A LinkedIn setting is missing in the app. Check the LinkedIn keys
            in Vercel.
          </div>
        )}
        {searchParams.error === 'linkedin-token' && (
          <div className="error">
            LinkedIn would not swap the login for a token. Check the Client
            Secret in Vercel.
          </div>
        )}
        {searchParams.error === 'linkedin-userinfo' && (
          <div className="error">
            LinkedIn would not share the profile. Try connecting again.
          </div>
        )}
        {searchParams.error === 'linkedin-save' && (
          <div className="error">
            The app could not save the LinkedIn login. Check the Supabase key
            in Vercel.
            {searchParams.detail && (
              <div>Supabase said: {searchParams.detail}</div>
            )}
          </div>
        )}
        {searchParams.error === 'linkedin' && (
          <div className="error">
            LinkedIn login failed. Please try connecting again.
          </div>
        )}
        {connected ? (
          <>
            <p>
              <strong>LinkedIn connected</strong>
              {token?.member_name ? ` as ${token.member_name}` : ''}
            </p>
            <p className="muted">
              Token expires{' '}
              {token
                ? formatLagos(token.expires_at)
                : 'unknown'}{' '}
              (Lagos time). It refreshes itself when a post is due.
            </p>
            <a className="button secondary" href="/api/linkedin/auth">
              Reconnect LinkedIn
            </a>
          </>
        ) : (
          <>
            <p>
              <strong>LinkedIn is not connected yet.</strong>
            </p>
            <p className="muted">
              Connect your LinkedIn account so scheduled posts can go out.
            </p>
            <a className="button" href="/api/linkedin/auth">
              Connect LinkedIn
            </a>
          </>
        )}
      </div>

      <ComposeForm connected={connected} />

      <div className="card">
        <h2>Your posts</h2>
        <PostList posts={(posts ?? []) as ScheduledPost[]} />
      </div>
    </main>
  );
}
