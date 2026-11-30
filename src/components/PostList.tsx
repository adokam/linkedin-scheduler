'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { ScheduledPost } from '@/lib/supabase';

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

export default function PostList({ posts }: { posts: ScheduledPost[] }) {
  const router = useRouter();
  const [deletingId, setDeletingId] = useState<string | null>(null);

  async function handleDelete(id: string) {
    if (!confirm('Delete this scheduled post?')) return;
    setDeletingId(id);
    await fetch(`/api/posts/${id}`, { method: 'DELETE' });
    setDeletingId(null);
    router.refresh();
  }

  if (posts.length === 0) {
    return <p className="muted">No posts yet. Schedule your first one above.</p>;
  }

  return (
    <div>
      {posts.map((post) => (
        <div className="post" key={post.id}>
          <div className="meta">
            {formatLagos(post.scheduled_for)} (Lagos)
            <span className={`status ${post.status}`}>{post.status}</span>
          </div>
          <div style={{ whiteSpace: 'pre-wrap' }}>{post.text}</div>
          {post.image_url && (
            <img src={post.image_url} alt="Post image" />
          )}
          {post.error && <div className="error">{post.error}</div>}
          <div className="actions">
            {post.linkedin_post_id && (
              <a
                href={`https://www.linkedin.com/feed/update/${post.linkedin_post_id}`}
                target="_blank"
                rel="noreferrer"
              >
                View on LinkedIn
              </a>
            )}
            {post.status === 'scheduled' && (
              <button
                type="button"
                onClick={() => handleDelete(post.id)}
                disabled={deletingId === post.id}
              >
                {deletingId === post.id ? 'Deleting...' : 'Delete'}
              </button>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
