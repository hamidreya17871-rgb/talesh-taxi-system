const UPSTREAM_ORIGIN = 'https://xrhzsafezpwdztjytkob.supabase.co';
const ALLOWED_PREFIXES = [
  '/auth/v1/',
  '/rest/v1/',
  '/functions/v1/',
  '/graphql/v1/',
];
const ALLOWED_METHODS = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']);
const FORBIDDEN_HEADERS = new Set([
  'host', 'content-length', 'connection', 'origin', 'referer', 'cookie',
  'accept-encoding', 'transfer-encoding',
]);

function isAllowedPath(pathname: string): boolean {
  if (pathname.includes('\\') || pathname.includes('//')) return false;
  return ALLOWED_PREFIXES.some(prefix => pathname.startsWith(prefix));
}

export async function onRequest({ request }: { request: Request }): Promise<Response> {
  const method = request.method.toUpperCase();
  if (!ALLOWED_METHODS.has(method)) return new Response('Method not allowed', { status: 405 });

  const incoming = new URL(request.url);
  const rawTarget = incoming.searchParams.get('url');
  if (!rawTarget) return new Response('Missing Supabase URL', { status: 400 });

  let target: URL;
  try {
    target = new URL(rawTarget);
  } catch {
    return new Response('Invalid Supabase URL', { status: 400 });
  }

  if (
    target.protocol !== 'https:' ||
    target.origin !== UPSTREAM_ORIGIN ||
    target.username ||
    target.password ||
    !isAllowedPath(target.pathname)
  ) {
    return new Response('Supabase endpoint is not allowed', { status: 403 });
  }

  const headers = new Headers();
  request.headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (!FORBIDDEN_HEADERS.has(lower) && !lower.startsWith('cf-') && !lower.startsWith('x-forwarded-')) {
      headers.set(key, value);
    }
  });

  try {
    const upstreamInit: RequestInit & { duplex?: 'half' } = {
      method,
      headers,
      body: method === 'GET' || method === 'HEAD' || method === 'OPTIONS' ? undefined : request.body,
      redirect: 'manual',
      ...(method === 'GET' || method === 'HEAD' || method === 'OPTIONS' || !request.body
        ? {}
        : { duplex: 'half' }),
    };
    const upstream = await fetch(new Request(target.toString(), upstreamInit));

    const responseHeaders = new Headers();
    for (const name of [
      'content-type', 'content-range', 'accept-ranges', 'content-disposition',
      'etag', 'last-modified', 'cache-control', 'vary', 'retry-after',
    ]) {
      const value = upstream.headers.get(name);
      if (value) responseHeaders.set(name, value);
    }
    responseHeaders.set('Cache-Control', 'no-store');
    responseHeaders.set('X-Content-Type-Options', 'nosniff');

    const location = upstream.headers.get('location');
    if (location) {
      try {
        const redirectUrl = new URL(location, target);
        if (redirectUrl.origin === UPSTREAM_ORIGIN && isAllowedPath(redirectUrl.pathname)) {
          const proxiedLocation = new URL('/api/supabase-proxy', incoming.origin);
          proxiedLocation.searchParams.set('url', redirectUrl.toString());
          responseHeaders.set('Location', proxiedLocation.toString());
        } else {
          responseHeaders.set('Location', location);
        }
      } catch {
        responseHeaders.set('Location', location);
      }
    }

    return new Response(method === 'HEAD' ? null : upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: responseHeaders,
    });
  } catch {
    return new Response('Supabase service is temporarily unavailable', {
      status: 502,
      headers: { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
}
