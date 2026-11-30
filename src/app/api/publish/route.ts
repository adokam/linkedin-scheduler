import { NextRequest, NextResponse } from 'next/server';
import { getSupabase } from '@/lib/supabase';
import {
  createLinkedInPost,
  getValidAccessToken,
  uploadImageToLinkedIn,
} from '@/lib/linkedin';

export const dynamic = 'force-dynamic';

/**
 * Publish every scheduled post whose time has come.
 *
 * Called by an outside cron job (e.g. cron-job.org) every 10 minutes:
 *   GET https://your-app.vercel.app/api/publish?secret=CRON_SECRET
 *
 * Protected by CRON_SECRET, passed as the ?secret= query param or
 * the x-cron-secret header. Without it, the endpoint returns 401.
 * Vercel Hobby cron only runs once a day, which is why an outside
 * cron job is used instead.
 */
export async function GET(req: NextRequest) {
  return handlePublish(req);
}

export async function POST(req: NextRequest) {
  return handlePublish(req);
}

async function handlePublish(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const provided =
    req.nextUrl.searchParams.get('secret') ??
    req.headers.get('x-cron-secret') ??
    '';

  if (!secret || provided !== secret) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const supabase = getSupabase();

  // Load due posts first so a missing LinkedIn connection fails the
  // whole run without marking posts as failed.
  const { data: due, error: listError } = await supabase
    .from('scheduled_posts')
    .select('*')
    .eq('status', 'scheduled')
    .lte('scheduled_for', new Date().toISOString())
    .order('scheduled_for', { ascending: true })
    .limit(10);

  if (listError) {
    return NextResponse.json({ error: listError.message }, { status: 500 });
  }

  const results: Array<Record<string, unknown>> = [];

  if (!due || due.length === 0) {
    return NextResponse.json({ ok: true, checked: 0, results });
  }

  let tokenRow;
  try {
    tokenRow = await getValidAccessToken(supabase);
  } catch (e) {
    const message =
      e instanceof Error ? e.message : 'Could not get a LinkedIn token.';
    return NextResponse.json({ error: message }, { status: 400 });
  }

  for (const post of due) {
    try {
      let imageUrn: string | undefined;

      if (post.image_url) {
        const imgRes = await fetch(post.image_url);
        if (!imgRes.ok) {
          throw new Error(
            `Could not download the post image (${imgRes.status}).`
          );
        }
        const contentType =
          imgRes.headers.get('content-type') || 'image/jpeg';
        imageUrn = await uploadImageToLinkedIn(
          tokenRow.access_token,
          tokenRow.member_urn,
          await imgRes.arrayBuffer(),
          contentType
        );
      }

      const linkedinPostId = await createLinkedInPost(
        tokenRow.access_token,
        tokenRow.member_urn,
        post.text,
        imageUrn
      );

      await supabase
        .from('scheduled_posts')
        .update({
          status: 'published',
          linkedin_post_id: linkedinPostId,
          error: null,
        })
        .eq('id', post.id);

      results.push({
        id: post.id,
        status: 'published',
        linkedin_post_id: linkedinPostId,
      });
    } catch (e) {
      const message =
        e instanceof Error ? e.message : 'Publishing failed.';
      await supabase
        .from('scheduled_posts')
        .update({ status: 'failed', error: message.slice(0, 500) })
        .eq('id', post.id);
      results.push({ id: post.id, status: 'failed', error: message });
    }
  }

  return NextResponse.json({ ok: true, checked: due.length, results });
}
