import type { SupabaseClient } from '@supabase/supabase-js';
import type { LinkedInTokenRow } from './supabase';

export const LINKEDIN_VERSION = '202611';

const LINKEDIN_API = 'https://api.linkedin.com';

function linkedInHeaders(accessToken: string): Record<string, string> {
  return {
    Authorization: `Bearer ${accessToken}`,
    'LinkedIn-Version': LINKEDIN_VERSION,
    'X-Restli-Protocol-Version': '2.0.0',
    'Content-Type': 'application/json',
  };
}

type TokenResponse = {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  refresh_token_expires_in?: number;
};

/** Exchange a refresh token for a new access token. */
export async function refreshAccessToken(
  refreshToken: string
): Promise<TokenResponse> {
  const res = await fetch('https://www.linkedin.com/oauth/v2/accessToken', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: process.env.LINKEDIN_CLIENT_ID ?? '',
      client_secret: process.env.LINKEDIN_CLIENT_SECRET ?? '',
    }),
  });

  if (!res.ok) {
    throw new Error(
      `LinkedIn token refresh failed (${res.status}): ${await res.text()}`
    );
  }

  return (await res.json()) as TokenResponse;
}

/**
 * Load the stored LinkedIn tokens and refresh the access token if it
 * is expired or about to expire (within 5 minutes). Access tokens
 * last 60 days; refresh tokens last 365 days. If the refresh token
 * is dead too, this throws and the user has to connect LinkedIn again.
 */
export async function getValidAccessToken(
  supabase: SupabaseClient
): Promise<LinkedInTokenRow> {
  const { data: row, error } = await supabase
    .from('linkedin_tokens')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(1)
    .single();

  if (error || !row) {
    throw new Error('LinkedIn is not connected. Connect LinkedIn first.');
  }

  const tokenRow = row as LinkedInTokenRow;
  const expiresAt = new Date(tokenRow.expires_at).getTime();

  if (expiresAt > Date.now() + 5 * 60 * 1000) {
    return tokenRow;
  }

  // LinkedIn does not always issue a refresh token, so a stored one
  // is not guaranteed. Without one an expired access token can only
  // be fixed by connecting LinkedIn again.
  if (!tokenRow.refresh_token) {
    throw new Error(
      'LinkedIn login expired and LinkedIn gave no refresh token. Connect LinkedIn again.'
    );
  }

  const fresh = await refreshAccessToken(tokenRow.refresh_token);

  const updates: Record<string, string> = {
    access_token: fresh.access_token,
    expires_at: new Date(Date.now() + fresh.expires_in * 1000).toISOString(),
  };
  if (fresh.refresh_token) {
    updates.refresh_token = fresh.refresh_token;
  }

  await supabase.from('linkedin_tokens').update(updates).eq('id', tokenRow.id);

  return { ...tokenRow, ...updates };
}

/** Step 1 of image upload: ask LinkedIn for an upload URL. */
export async function initializeImageUpload(
  accessToken: string,
  ownerUrn: string
): Promise<{ uploadUrl: string; imageUrn: string }> {
  const res = await fetch(`${LINKEDIN_API}/rest/images?action=initializeUpload`, {
    method: 'POST',
    headers: linkedInHeaders(accessToken),
    body: JSON.stringify({
      initializeUploadRequest: { owner: ownerUrn },
    }),
  });

  if (!res.ok) {
    throw new Error(
      `LinkedIn image upload init failed (${res.status}): ${await res.text()}`
    );
  }

  const data = (await res.json()) as {
    value: { uploadUrl: string; image: string };
  };

  return { uploadUrl: data.value.uploadUrl, imageUrn: data.value.image };
}

/** Step 2 of image upload: PUT the image bytes to the URL LinkedIn gave us. */
export async function uploadImageBytes(
  uploadUrl: string,
  bytes: ArrayBuffer,
  contentType: string
): Promise<void> {
  const res = await fetch(uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': contentType },
    body: bytes,
  });

  if (!res.ok) {
    throw new Error(
      `LinkedIn image upload failed (${res.status}): ${await res.text()}`
    );
  }
}

/** Upload an image to LinkedIn and return its URN for the post body. */
export async function uploadImageToLinkedIn(
  accessToken: string,
  ownerUrn: string,
  bytes: ArrayBuffer,
  contentType: string
): Promise<string> {
  const { uploadUrl, imageUrn } = await initializeImageUpload(
    accessToken,
    ownerUrn
  );
  await uploadImageBytes(uploadUrl, bytes, contentType);
  return imageUrn;
}

/**
 * Create a post on the member's own profile. Returns the LinkedIn
 * post id, e.g. "urn:li:share:1234567890".
 */
export async function createLinkedInPost(
  accessToken: string,
  authorUrn: string,
  text: string,
  imageUrn?: string
): Promise<string> {
  const body: Record<string, unknown> = {
    author: authorUrn,
    commentary: text,
    visibility: 'PUBLIC',
    distribution: {
      feedDistribution: 'MAIN_FEED',
      targetEntities: [],
      thirdPartyDistributionChannels: [],
    },
    lifecycleState: 'PUBLISHED',
    isReshareDisabledByAuthor: false,
  };

  if (imageUrn) {
    body.content = { media: { id: imageUrn } };
  }

  const res = await fetch(`${LINKEDIN_API}/rest/posts`, {
    method: 'POST',
    headers: linkedInHeaders(accessToken),
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    throw new Error(
      `LinkedIn post failed (${res.status}): ${await res.text()}`
    );
  }

  const data = (await res.json()) as { id: string };
  return data.id;
}
