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
const DEFAULT_WEB_PROXY_ORIGIN = 'https://talesh-taxi-system.pages.dev';

function getProxyOrigin(): string {
  const current = new URL(window.location.href);
  const isCapacitorOrigin =
    current.protocol === 'capacitor:' ||
    (current.hostname === 'localhost' && !current.port);
  return import.meta.env.VITE_API_PROXY_ORIGIN?.trim() ||
    (isCapacitorOrigin ? DEFAULT_WEB_PROXY_ORIGIN : current.origin);
}

/**
 * Route browser-side Supabase HTTP requests through same-origin Pages Functions.
 * Storage keeps its dedicated bucket-restricted proxy; Auth, REST and Functions
 * use the general endpoint allowlisted by the server-side proxy.
 */
export const supabaseFetch: typeof fetch = async (input, init) => {
  if (typeof window === 'undefined') return nativeFetch(input, init);

  let request: Request;
  try {
    request = new Request(input, init);
  } catch {
    return nativeFetch(input, init);
  }

  let target: URL;
  try {
    target = new URL(request.url);
  } catch {
    return nativeFetch(input, init);
  }

  const configuredOrigin = new URL(supabaseUrl).origin;
  if (target.origin !== configuredOrigin) return nativeFetch(input, init);

  const isStorageRequest = target.pathname.startsWith('/storage/v1/object/');
  const proxyUrl = new URL(
    isStorageRequest ? '/api/storage-proxy' : '/api/supabase-proxy',
    getProxyOrigin(),
  );
  proxyUrl.searchParams.set('url', target.toString());
  // Rebuild the request explicitly: auth sign-in is a POST with a streamed body.
  // Passing a Request as RequestInit can lose its body or fail on duplex handling.
  const proxyInit: RequestInit & { duplex?: 'half' } = {
    method: request.method,
    headers: request.headers,
    body: request.body,
    signal: request.signal,
    redirect: request.redirect,
    credentials: request.credentials,
    cache: 'no-store',
    ...(request.body ? { duplex: 'half' } : {}),
  };
  return nativeFetch(new Request(proxyUrl, proxyInit));
};

export const supabase = createClient(
  isSupabaseConfigured ? supabaseUrl : 'https://configuration-missing.supabase.co',
  isSupabaseConfigured ? supabasePublicKey : 'configuration-missing-anon-key',
  { global: { fetch: supabaseFetch } },
);
