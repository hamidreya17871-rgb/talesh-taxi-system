import { createClient } from '@supabase/supabase-js';

// Supabase publishable keys are designed for browser clients. RLS and server-side
// authorization remain the security boundary; never place a service-role key here.
const DEFAULT_SUPABASE_URL = 'https://xrhzsafezpwdztjytkob.supabase.co';
const DEFAULT_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_FNHTbG5T_N3EA3tYDpM3DA_QlONmgXW';

export const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim() || DEFAULT_SUPABASE_URL;
export const supabasePublicKey =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ||
  import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() ||
  DEFAULT_SUPABASE_PUBLISHABLE_KEY;

function isValidSupabaseUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname.endsWith('.supabase.co');
  } catch {
    return false;
  }
}

export const isSupabaseConfigured =
  isValidSupabaseUrl(supabaseUrl) && Boolean(supabasePublicKey);

const nativeFetch = globalThis.fetch.bind(globalThis);

const storageAwareFetch: typeof fetch = async (input, init) => {
  if (typeof window === 'undefined') return nativeFetch(input, init);

  let request: Request;
  try {
    request = new Request(input, init);
  } catch {
    return nativeFetch(input, init);
  }

  const target = new URL(request.url);
  const configuredOrigin = new URL(supabaseUrl).origin;
  if (target.origin !== configuredOrigin || !target.pathname.startsWith('/storage/v1/object/')) {
    return nativeFetch(input, init);
  }

  const proxyUrl = new URL('/api/storage-proxy', window.location.origin);
  proxyUrl.searchParams.set('url', target.toString());
  return nativeFetch(new Request(proxyUrl, request));
};

export const supabase = createClient(
  isSupabaseConfigured ? supabaseUrl : 'https://configuration-missing.supabase.co',
  isSupabaseConfigured ? supabasePublicKey : 'configuration-missing-anon-key',
  { global: { fetch: storageAwareFetch } },
);
