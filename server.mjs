import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { readFile, stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('./dist/', import.meta.url)));
const rootPrefix = root + sep;
const port = Number.parseInt(process.env.PORT ?? '3000', 10);
const UPSTREAM_ORIGIN = 'https://xrhzsafezpwdztjytkob.supabase.co';
const ALLOWED_SUPABASE_PREFIXES = [
  '/auth/v1/',
  '/rest/v1/',
  '/functions/v1/',
  '/graphql/v1/',
];
const ALLOWED_BUCKETS = new Set([
  'archive-documents',
  'disciplinary-case-documents',
  'driver-avatars',
  'driver-licenses',
  'driver-renewal-documents',
  'driver-request-files',
  'line-report-evidence',
  'organization-circulars',
]);
const ALLOWED_PROXY_METHODS = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']);
const FORBIDDEN_HEADERS = new Set([
  'host', 'content-length', 'connection', 'origin', 'referer', 'cookie',
  'accept-encoding', 'transfer-encoding',
]);

const contentTypes = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function isAllowedSupabasePath(pathname) {
  if (pathname.includes('\\') || pathname.includes('//')) return false;
  return ALLOWED_SUPABASE_PREFIXES.some(prefix => pathname.startsWith(prefix));
}

function isAllowedStoragePath(pathname) {
  const prefix = '/storage/v1/object/';
  if (!pathname.startsWith(prefix)) return false;
  const segments = pathname.slice(prefix.length).split('/');
  try {
    const first = decodeURIComponent(segments[0] ?? '');
    const bucket = ['sign', 'list', 'authenticated', 'public'].includes(first)
      ? decodeURIComponent(segments[1] ?? '')
      : first;
    return ALLOWED_BUCKETS.has(bucket);
  } catch {
    return false;
  }
}

function getAllowedTarget(rawTarget, isStorage) {
  if (!rawTarget) return null;
  let target;
  try {
    target = new URL(rawTarget);
  } catch {
    return null;
  }
  if (
    target.protocol !== 'https:' ||
    target.origin !== UPSTREAM_ORIGIN ||
    target.username ||
    target.password
  ) return null;
  if (isStorage ? !isAllowedStoragePath(target.pathname) : !isAllowedSupabasePath(target.pathname)) {
    return null;
  }
  return target;
}

function copyRequestHeaders(request) {
  const headers = new Headers();
  for (const [name, rawValue] of Object.entries(request.headers)) {
    const lower = name.toLowerCase();
    if (
      FORBIDDEN_HEADERS.has(lower) ||
      lower.startsWith('cf-') ||
      lower.startsWith('x-forwarded-') ||
      rawValue === undefined
    ) continue;
    headers.set(name, Array.isArray(rawValue) ? rawValue.join(', ') : String(rawValue));
  }
  return headers;
}

function copyResponseHeaders(upstream, names) {
  const headers = {};
  for (const name of names) {
    const value = upstream.headers.get(name);
    if (value) headers[name] = value;
  }
  headers['x-content-type-options'] = 'nosniff';
  return headers;
}

async function sendProxyResponse(request, response, isStorage) {
  const method = (request.method ?? 'GET').toUpperCase();
  if (!ALLOWED_PROXY_METHODS.has(method)) {
    response.writeHead(405, { Allow: [...ALLOWED_PROXY_METHODS].join(', ') }).end('Method not allowed');
    return;
  }

  const incoming = new URL(request.url ?? '/', 'http://localhost');
  const target = getAllowedTarget(incoming.searchParams.get('url'), isStorage);
  if (!target) {
    response.writeHead(incoming.searchParams.has('url') ? 403 : 400, {
      'Cache-Control': 'no-store',
      'Content-Type': 'text/plain; charset=utf-8',
    }).end(incoming.searchParams.has('url') ? 'Upstream URL is not allowed' : 'Missing upstream URL');
    return;
  }

  const headers = copyRequestHeaders(request);
  if (isStorage) {
    if (method === 'GET' || method === 'HEAD') {
      const signedRead = target.pathname.includes('/object/sign/') && target.searchParams.has('token');
      if (!signedRead && !headers.has('authorization')) {
        response.writeHead(401, { 'Cache-Control': 'no-store' }).end('Authentication required');
        return;
      }
    } else if (!headers.has('authorization') || !headers.has('apikey')) {
      response.writeHead(401, { 'Cache-Control': 'no-store' }).end('Authentication required');
      return;
    }
  }

  try {
    const hasBody = !['GET', 'HEAD', 'OPTIONS'].includes(method) && request.readable;
    const upstream = await fetch(target, {
      method,
      headers,
      body: hasBody ? request : undefined,
      ...(hasBody ? { duplex: 'half' } : {}),
      // Storage redirects must be followed server-side to avoid leaking the
      // browser back to a potentially unreachable Supabase Storage hostname.
      redirect: isStorage ? 'follow' : 'manual',
    });

    const responseHeaders = isStorage
      ? copyResponseHeaders(upstream, [
          'content-type', 'content-disposition', 'content-range',
          'accept-ranges', 'etag', 'last-modified',
        ])
      : copyResponseHeaders(upstream, [
          'content-type', 'content-range', 'accept-ranges',
          'content-disposition', 'etag', 'last-modified',
          'cache-control', 'vary', 'retry-after',
        ]);
    responseHeaders['cache-control'] = isStorage ? 'private, no-store' : 'no-store';

    if (!isStorage) {
      const location = upstream.headers.get('location');
      if (location) {
        try {
          const redirectUrl = new URL(location, target);
          if (redirectUrl.origin === UPSTREAM_ORIGIN && isAllowedSupabasePath(redirectUrl.pathname)) {
            const proxiedLocation = new URL('/api/supabase-proxy', incoming.origin);
            proxiedLocation.searchParams.set('url', redirectUrl.toString());
            responseHeaders.location = proxiedLocation.toString();
          } else {
            responseHeaders.location = location;
          }
        } catch {
          responseHeaders.location = location;
        }
      }
    }

    response.writeHead(upstream.status, responseHeaders);
    if (method === 'HEAD' || !upstream.body) {
      response.end();
      return;
    }
    Readable.fromWeb(upstream.body).on('error', () => response.destroy()).pipe(response);
  } catch {
    response.writeHead(502, {
      'Cache-Control': 'no-store',
      'Content-Type': 'text/plain; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
    }).end(isStorage ? 'Storage service is temporarily unavailable' : 'Supabase service is temporarily unavailable');
  }
}

async function sendFile(response, filePath, method) {
  const file = await stat(filePath);
  if (!file.isFile()) throw new Error('Not a file');
  const extension = extname(filePath).toLowerCase();
  const relativePath = filePath.slice(root.length).split(sep).join('/');
  const mustRevalidate = ['index.html', 'sw.js', 'manifest.webmanifest'].includes(relativePath);
  response.writeHead(200, {
    'Content-Type': contentTypes[extension] ?? 'application/octet-stream',
    'Content-Length': file.size,
    'Cache-Control': mustRevalidate ? 'no-cache, no-store, must-revalidate' : 'public, max-age=31536000, immutable',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
  });
  if (method === 'HEAD') response.end();
  else response.end(await readFile(filePath));
}

const server = createServer(async (request, response) => {
  const method = (request.method ?? 'GET').toUpperCase();
  const pathname = new URL(request.url ?? '/', 'http://localhost').pathname;

  if (pathname === '/api/supabase-proxy') {
    await sendProxyResponse(request, response, false);
    return;
  }
  if (pathname === '/api/storage-proxy') {
    await sendProxyResponse(request, response, true);
    return;
  }

  if (pathname === '/healthz') {
    if (method !== 'GET' && method !== 'HEAD') {
      response.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }
    response.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    response.end(method === 'HEAD' ? undefined : JSON.stringify({ status: 'ok' }));
    return;
  }

  if (method !== 'GET' && method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }

  try {
    const decodedPath = decodeURIComponent(pathname);
    const candidate = resolve(root, '.' + decodedPath);
    if (candidate !== root && !candidate.startsWith(rootPrefix)) {
      response.writeHead(403).end('Forbidden');
      return;
    }

    try {
      await sendFile(response, candidate, method);
    } catch {
      await sendFile(response, resolve(root, 'index.html'), method);
    }
  } catch {
    response.writeHead(400).end('Bad Request');
  }
});

server.listen(port, '0.0.0.0', () => {
  console.log(`Talesh Taxi web server listening on port ${port}`);
});
