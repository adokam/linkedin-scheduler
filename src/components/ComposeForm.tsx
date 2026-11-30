'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

const MAX_CHARS = 3000;

/**
 * Compose form. The date and time the user picks is treated as
 * Africa/Lagos time (UTC+1 all year) and converted to UTC before
 * it is sent to the server.
 */
export default function ComposeForm({ connected }: { connected: boolean }) {
  const router = useRouter();
  const [text, setText] = useState('');
  const [dateTime, setDateTime] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{
    kind: 'ok' | 'error';
    text: string;
  } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setMessage(null);

    if (!text.trim()) {
      setMessage({ kind: 'error', text: 'Write something first.' });
      return;
    }
    if (!dateTime) {
      setMessage({ kind: 'error', text: 'Pick a date and time.' });
      return;
    }

    // datetime-local gives "2026-12-01T09:30". Lagos is UTC+1 all year.
    const scheduledFor = new Date(`${dateTime}:00+01:00`);
    if (Number.isNaN(scheduledFor.getTime())) {
      setMessage({ kind: 'error', text: 'That date and time is not valid.' });
      return;
    }
    if (scheduledFor.getTime() <= Date.now()) {
      setMessage({
        kind: 'error',
        text: 'Pick a time in the future.',
      });
      return;
    }

    const formData = new FormData();
    formData.append('text', text.trim());
    formData.append('scheduled_for', scheduledFor.toISOString());
    const file = fileRef.current?.files?.[0];
    if (file) {
      formData.append('image', file);
    }

    setSaving(true);
    try {
      const res = await fetch('/api/posts', {
        method: 'POST',
        body: formData,
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setMessage({
          kind: 'error',
          text: data.error ?? 'Could not save the post.',
        });
        return;
      }
      setText('');
      setDateTime('');
      if (fileRef.current) fileRef.current.value = '';
      setMessage({ kind: 'ok', text: 'Post scheduled.' });
      router.refresh();
    } catch {
      setMessage({ kind: 'error', text: 'Could not save the post.' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="card">
      <h2>Schedule a post</h2>
      {!connected && (
        <div className="error">
          LinkedIn is not connected yet. You can still schedule a post, but
          it will not go out until you connect LinkedIn above.
        </div>
      )}
      {message && (
        <div className={message.kind === 'ok' ? 'ok' : 'error'}>
          {message.text}
        </div>
      )}
      <form onSubmit={handleSubmit}>
        <label htmlFor="post-text">Post text</label>
        <textarea
          id="post-text"
          value={text}
          onChange={(e) => setText(e.target.value.slice(0, MAX_CHARS))}
          placeholder="Write your LinkedIn post here..."
        />
        <div className="count">
          {text.length} / {MAX_CHARS}
        </div>

        <label htmlFor="post-image">Picture (optional)</label>
        <input
          id="post-image"
          ref={fileRef}
          type="file"
          accept="image/*"
        />

        <label htmlFor="post-time">Date and time (Lagos time)</label>
        <input
          id="post-time"
          type="datetime-local"
          value={dateTime}
          onChange={(e) => setDateTime(e.target.value)}
        />

        <button type="submit" disabled={saving}>
          {saving ? 'Saving...' : 'Save scheduled post'}
        </button>
      </form>
    </div>
  );
}
