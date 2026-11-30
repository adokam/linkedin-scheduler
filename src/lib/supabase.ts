import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let client: SupabaseClient | null = null;

/**
 * Server-side Supabase client using the service role key.
 * The service role key bypasses row level security, so this must
 * only ever run on the server. Never import this file from a
 * client component.
 */
export function getSupabase(): SupabaseClient {
  if (client) return client;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    throw new Error(
      'Supabase env vars are missing. Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.'
    );
  }

  client = createClient(url, key, { auth: { persistSession: false } });
  return client;
}

export type ScheduledPost = {
  id: string;
  text: string;
  image_url: string | null;
  scheduled_for: string;
  status: 'scheduled' | 'published' | 'failed';
  linkedin_post_id: string | null;
  error: string | null;
  created_at: string;
};

export type LinkedInTokenRow = {
  id: string;
  access_token: string;
  refresh_token: string;
  expires_at: string;
  member_id: string;
  member_urn: string;
  member_name: string | null;
  created_at: string;
};
