const UPSTREAM_ORIGIN = 'https://xrhzsafezpwdztjytkob.supabase.co';
const ALLOWED_BUCKETS = new Set(['archive-documents', 'disciplinary-case-documents', 'driver-avatars', 'driver-licenses', 'driver-renewal-documents', 'driver-request-files', 'line-report-evidence', 'organization-circulars']);
const ALLOWED_METHODS = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE']);
const FORBIDDEN_HEADERS = new Set([
  'host', 'content-length', 'connection', 'origin', 'referer', 'cookie',
  'accept-encoding', 'transfer-encoding',
]);

function allowedBucket(pathname: string): boolean {
  const prefix = '/storage/v1/object/';
  if (!pathname.startsWith(prefix)) return false;
  const segments = pathname.slice(prefix.length).split('/');
  try {
    const first = decodeURIComponent(segments[0] ?? '');
    const bucket = ['sign', 'list', 'authenticated', 'public'].includes(first) ? decodeURIComponent(segments[1] ?? '') : first;
    return ALLOWED_BUCKETS.has(bucket);
  } catch {
    return false;
  }
}

export async function onRequest({ request }: { request: Request }): Promise<Response> {
  const method = request.method.toUpperCase();
  if (!ALLOWED_METHODS.has(method)) return new Response('Method not allowed', { status: 405 });

  const incoming = new URL(request.url);
  const rawTarget = incoming.searchParams.get('url');
  if (!rawTarget) return new Response('Missing storage URL', { status: 400 });

  let target: URL;
  try {
    target = new URL(rawTarget);
  } catch {
    return new Response('Invalid storage URL', { status: 400 });
  }

  if (
    target.protocol !== 'https:' ||
    target.origin !== UPSTREAM_ORIGIN ||
    target.username ||
    target.password ||
    !allowedBucket(target.pathname)
  ) {
    return new Response('Storage URL is not allowed', { status: 403 });
  }

  if (method === 'GET' || method === 'HEAD') {
    const isSignedRead = target.pathname.includes('/object/sign/') && target.searchParams.has('token');
    if (!isSignedRead && !request.headers.has('authorization')) {
      return new Response('Authentication required', { status: 401 });
    }
  } else if (!request.headers.has('authorization') || !request.headers.has('apikey')) {
    return new Response('Authentication required', { status: 401 });
  }

  const headers = new Headers();
  request.headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (!FORBIDDEN_HEADERS.has(lower) && !lower.startsWith('cf-') && !lower.startsWith('x-forwarded-')) {
      headers.set(key, value);
    }
  });

  try {
    const upstream = await fetch(new Request(target.toString(), {
      method,
      headers,
      body: method === 'GET' || method === 'HEAD' ? undefined : request.body,
      // Follow Supabase Storage's upstream redirects on the server. Returning a manual
      // redirect to the browser sends it back to the blocked Storage host (VPN-only).
      redirect: 'follow',
    }));

    const responseHeaders = new Headers();
    for (const name of ['content-type', 'content-disposition', 'content-range', 'accept-ranges', 'etag', 'last-modified']) {
      const value = upstream.headers.get(name);
      if (value) responseHeaders.set(name, value);
    }
    responseHeaders.set('Cache-Control', 'private, no-store');
    responseHeaders.set('X-Content-Type-Options', 'nosniff');

    return new Response(method === 'HEAD' ? null : upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: responseHeaders,
    });
  } catch {
    return new Response('Storage service is temporarily unavailable', {
      status: 502,
      headers: { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
}
