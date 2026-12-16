import { supabaseUrl } from '@/lib/supabase';

const ALLOWED_BUCKETS = new Set(['archive-documents', 'disciplinary-case-documents', 'driver-avatars', 'driver-licenses', 'driver-renewal-documents', 'driver-request-files', 'line-report-evidence', 'organization-circulars']);

function bucketFromStoragePath(pathname: string): string | null {
  const prefix = '/storage/v1/object/';
  if (!pathname.startsWith(prefix)) return null;
  const segments = pathname.slice(prefix.length).split('/');
  try {
    const first = decodeURIComponent(segments[0] ?? '');
    const bucket = first === 'sign' || first === 'list' ? decodeURIComponent(segments[1] ?? '') : first;
    return ALLOWED_BUCKETS.has(bucket) ? bucket : null;
  } catch {
    return null;
  }
}

export function toStorageProxyUrl(signedUrl: string | null | undefined): string | null {
  if (!signedUrl) return null;
  try {
    const target = new URL(signedUrl);
    if (target.origin !== new URL(supabaseUrl).origin || !bucketFromStoragePath(target.pathname)) return null;
    return `/api/storage-proxy?url=${encodeURIComponent(target.toString())}`;
  } catch {
    return null;
  }
}
