import { NextRequest, NextResponse } from 'next/server';
import { randomBytes } from 'crypto';
import { isAuthed } from '@/lib/auth';
import { getSupabase } from '@/lib/supabase';

const MAX_CHARS = 3000;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB

/** Upload image bytes to the post-images bucket, return the public URL. */
export async function storeImage(
  bytes: ArrayBuffer,
  contentType: string,
  extension: string
): Promise<string> {
  const supabase = getSupabase();
  const path = `${Date.now()}-${randomBytes(6).toString('hex')}.${extension}`;
  const { error } = await supabase.storage
    .from('post-images')
    .upload(path, bytes, { contentType, upsert: false });

  if (error) {
    throw new Error(`Image upload failed: ${error.message}`);
  }

  const { data } = supabase.storage.from('post-images').getPublicUrl(path);
  return data.publicUrl;
}

export async function POST(req: NextRequest) {
  if (!isAuthed()) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const form = await req.formData();
  const text = String(form.get('text') ?? '').trim();
  const scheduledForRaw = String(form.get('scheduled_for') ?? '');

  if (!text) {
    return NextResponse.json({ error: 'Post text is empty.' }, { status: 400 });
  }
  if (text.length > MAX_CHARS) {
    return NextResponse.json(
      { error: `Post text is too long (max ${MAX_CHARS} characters).` },
      { status: 400 }
    );
  }

  const scheduledFor = new Date(scheduledForRaw);
  if (Number.isNaN(scheduledFor.getTime())) {
    return NextResponse.json(
      { error: 'Scheduled time is not valid.' },
      { status: 400 }
    );
  }
  if (scheduledFor.getTime() <= Date.now()) {
    return NextResponse.json(
      { error: 'Pick a time in the future.' },
      { status: 400 }
    );
  }

  let imageUrl: string | null = null;
  const file = form.get('image');
  if (file && file instanceof File && file.size > 0) {
    if (file.size > MAX_IMAGE_BYTES) {
      return NextResponse.json(
        { error: 'Image is too big (max 10 MB).' },
        { status: 400 }
      );
    }
    if (!file.type.startsWith('image/')) {
      return NextResponse.json(
        { error: 'That file is not an image.' },
        { status: 400 }
      );
    }
    try {
      const extension = file.name.split('.').pop() || 'jpg';
      imageUrl = await storeImage(await file.arrayBuffer(), file.type, extension);
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Image upload failed.';
      return NextResponse.json({ error: message }, { status: 500 });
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

  return NextResponse.json({ ok: true, post: data });
}
