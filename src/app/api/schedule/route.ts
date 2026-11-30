import { NextRequest, NextResponse } from 'next/server';
import { getSupabase } from '@/lib/supabase';
import { storeImage } from '@/app/api/posts/route';

export const dynamic = 'force-dynamic';

const MAX_CHARS = 3000;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB

/**
 * Schedule a post from outside the web app (for example from Muse).
 *
 *   POST /api/schedule
 *   Header: x-api-key: API_KEY   (or ?key=API_KEY)
 *   Body (JSON):
 *     {
 *       "text": "Post text...",
 *       "scheduled_for": "2026-12-01T09:00:00.000Z",
 *       "image_url": "https://example.com/picture.jpg"   // optional
 *     }
 *
 * scheduled_for is an ISO datetime. image_url, when given, is
 * downloaded server-side and stored in the post-images Supabase
 * bucket, exactly like an image uploaded through the web form.
 *
 * The post goes into the same scheduled_posts table as the web form,
 * so it shows up in the app's list and is published by /api/publish
 * when its time comes.
 *
 * Protected by API_KEY. Keep the key in the secure vault and never
 * paste it in chat.
 */
export async function POST(req: NextRequest) {
  const apiKey = process.env.API_KEY;
  const provided =
    req.headers.get('x-api-key') ??
    req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ??
    req.nextUrl.searchParams.get('key') ??
    '';

  if (!apiKey || provided !== apiKey) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: {
    text?: unknown;
    scheduled_for?: unknown;
    image_url?: unknown;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Body is not valid JSON.' }, { status: 400 });
  }

  const text = typeof body.text === 'string' ? body.text.trim() : '';
  if (!text) {
    return NextResponse.json({ error: 'text is empty.' }, { status: 400 });
  }
  if (text.length > MAX_CHARS) {
    return NextResponse.json(
      { error: `text is too long (max ${MAX_CHARS} characters).` },
      { status: 400 }
    );
  }

  const scheduledFor =
    typeof body.scheduled_for === 'string'
      ? new Date(body.scheduled_for)
      : new Date(NaN);
  if (Number.isNaN(scheduledFor.getTime())) {
    return NextResponse.json(
      { error: 'scheduled_for is not a valid ISO datetime.' },
      { status: 400 }
    );
  }
  if (scheduledFor.getTime() <= Date.now()) {
    return NextResponse.json(
      { error: 'scheduled_for must be in the future.' },
      { status: 400 }
    );
  }

  let imageUrl: string | null = null;
  if (typeof body.image_url === 'string' && body.image_url.trim() !== '') {
    try {
      const imgRes = await fetch(body.image_url.trim());
      if (!imgRes.ok) {
        return NextResponse.json(
          { error: `Could not download image_url (${imgRes.status}).` },
          { status: 400 }
        );
      }
      const contentType =
        imgRes.headers.get('content-type') ?? '';
      if (!contentType.startsWith('image/')) {
        return NextResponse.json(
          { error: 'image_url does not point to an image.' },
          { status: 400 }
        );
      }
      const bytes = await imgRes.arrayBuffer();
      if (bytes.byteLength > MAX_IMAGE_BYTES) {
        return NextResponse.json(
          { error: 'Image is too big (max 10 MB).' },
          { status: 400 }
        );
      }
      const extension =
        contentType.split('/')[1]?.split(';')[0] ?? 'jpg';
      imageUrl = await storeImage(bytes, contentType, extension);
    } catch (e) {
      const message =
        e instanceof Error ? e.message : 'Could not download image_url.';
      return NextResponse.json({ error: message }, { status: 400 });
    }
  }

  const supabase = getSupabase();
  const { data, error } = await supabase
    .from('scheduled_posts')
    .insert({
      text,
      image_url: imageUrl,
      scheduled_for: scheduledFor.toISOString(),
      status: 'scheduled',
    })
    .select()
    .single();

  if (error || !data) {
    return NextResponse.json(
      { error: `Could not save the post: ${error?.message ?? 'unknown error'}` },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    id: data.id,
    scheduled_for: data.scheduled_for,
    status: data.status,
  });
}
